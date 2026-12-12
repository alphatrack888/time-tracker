import request from 'supertest'
import app from '../../../app'
import { User } from '../user/user.model'
import { AccessRequest, AccessRequestBlock } from './accessrequest.model'
import { ACCESS_REQUEST_ERROR, ACCESS_REQUEST_LIMITS, ACCESS_REQUEST_STATUS } from './accessrequest.constants'
import { signTestToken } from '../../../test/testAuth'
import { USER_ROLES, USER_STATUS } from '../../../enum/user'
import { appEvents } from '../../../helpers/appEvents'
import CacheService from '../../../helpers/cacheServices'

// Every OTP is 123456 so tests can verify without reading emails.
jest.mock('../../../utils/crypto', () => {
  const actual = jest.requireActual('../../../utils/crypto')
  return { __esModule: true, ...actual, generateOtp: () => '123456' }
})

const BASE = '/api/v1/access-requests'
let seq = 0
const uniqueEmail = (label: string) => `${label}-${Date.now()}-${++seq}@example.com`

const createCompany = async (label = 'acme') => {
  const company = await User.create({
    name: `${label} Company`,
    email: uniqueEmail(`co-${label}`),
    password: 'Password123!',
    role: USER_ROLES.COMPANY,
    status: USER_STATUS.ACTIVE,
    verified: true,
  })
  const { token } = signTestToken({
    authId: company._id.toString(),
    role: USER_ROLES.COMPANY,
    name: company.name,
    email: company.email,
  })
  return { company, token }
}

const submit = (companyEmail: string, email: string, extra: Record<string, unknown> = {}) =>
  request(app)
    .post(BASE)
    .send({ companyEmail, email, name: 'Jane Doe', phone: '+49 151 1234567', ...extra })

const verify = (email: string, otp = '123456') =>
  request(app).post(`${BASE}/verify`).send({ email, otp })

/** Submits and verifies: leaves a pending request. */
const createPending = async (companyEmail: string, email: string) => {
  const s = await submit(companyEmail, email)
  expect(s.status).toBe(201)
  const v = await verify(email)
  expect(v.status).toBe(200)
  return AccessRequest.findOne({ email, status: ACCESS_REQUEST_STATUS.PENDING })
}

let emitSpy: jest.SpyInstance

beforeEach(() => {
  // Capture emails/notifications instead of sending them.
  emitSpy = jest.spyOn(appEvents, 'emit').mockImplementation(() => true)
})

afterEach(async () => {
  emitSpy.mockRestore()
  // Rate-limit counters live in the in-process cache, not Mongo.
  await new CacheService().clearPattern('*')
})

const emitted = (event: string) =>
  emitSpy.mock.calls.filter(([name]) => name === event).map(([, payload]) => payload)

describe('Access requests: submitting (public)', () => {
  it('creates an unverified request and emails a code', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('jane')

    const res = await submit(company.email!.toUpperCase(), email)

    expect(res.status).toBe(201)
    expect(res.body.data.companyName).toBe(company.name)
    const saved = await AccessRequest.findOne({ email })
    expect(saved?.status).toBe(ACCESS_REQUEST_STATUS.UNVERIFIED)
    expect(saved?.company.toString()).toBe(company._id.toString())
    expect(emitted('email:send').map((e: { to: string }) => e.to)).toContain(email)
    // The company hears nothing until the email is verified.
    expect(emitted('notification:send')).toHaveLength(0)
  })

  it('rejects an email that is not a company', async () => {
    const { company } = await createCompany()
    const employee = await User.create({
      name: 'Existing',
      email: uniqueEmail('emp'),
      password: 'Password123!',
      role: USER_ROLES.EMPLOYEES,
      company: company._id,
      verified: true,
    })

    const unknown = await submit(uniqueEmail('nobody'), uniqueEmail('jane'))
    const notACompany = await submit(employee.email!, uniqueEmail('jane'))

    for (const res of [unknown, notACompany]) {
      expect(res.status).toBe(404)
      expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.COMPANY_NOT_FOUND)
    }
  })

  it('rejects a deleted company', async () => {
    const { company } = await createCompany()
    await User.updateOne({ _id: company._id }, { status: USER_STATUS.DELETED })

    const res = await submit(company.email!, uniqueEmail('jane'))

    expect(res.status).toBe(404)
  })

  it('tells people who already have an account to log in (including the company itself)', async () => {
    const { company } = await createCompany()

    const res = await submit(company.email!, company.email!)

    expect(res.status).toBe(409)
    expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.ACCOUNT_EXISTS)
  })

  it('allows a request from the email of a deleted account', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('former')
    await User.create({
      name: 'Former',
      email,
      password: 'Password123!',
      role: USER_ROLES.EMPLOYEES,
      company: company._id,
      status: USER_STATUS.DELETED,
    })

    const res = await submit(company.email!, email)

    expect(res.status).toBe(201)
  })

  it('validates the body', async () => {
    const res = await request(app).post(BASE).send({ companyEmail: 'not-an-email', email: 'x' })
    expect(res.status).toBe(400)
  })

  it('replaces an unverified draft when the same email submits again', async () => {
    const a = await createCompany('a')
    const b = await createCompany('b')
    const email = uniqueEmail('jane')

    await submit(a.company.email!, email)
    const res = await submit(b.company.email!, email)

    expect(res.status).toBe(201)
    const rows = await AccessRequest.find({ email })
    expect(rows).toHaveLength(1)
    expect(rows[0].company.toString()).toBe(b.company._id.toString())
  })

  it('limits submissions per email', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('spammer')

    for (let i = 0; i < ACCESS_REQUEST_LIMITS.MAX_SUBMISSIONS_PER_EMAIL; i++) {
      expect((await submit(company.email!, email)).status).toBe(201)
    }
    const res = await submit(company.email!, email)

    expect(res.status).toBe(429)
    expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.TOO_MANY_REQUESTS)
  })
})

describe('Access requests: verifying the email (public)', () => {
  it('moves the request to pending and notifies the company', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('jane')
    await submit(company.email!, email)

    const res = await verify(email)

    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe(ACCESS_REQUEST_STATUS.PENDING)
    const saved = await AccessRequest.findOne({ email }).select('+otpHash')
    expect(saved?.status).toBe(ACCESS_REQUEST_STATUS.PENDING)
    expect(saved?.submittedAt).toBeDefined()
    expect(saved?.otpHash).toBeUndefined()

    const notifications = emitted('notification:send')
    expect(notifications).toHaveLength(1)
    expect(notifications[0]).toMatchObject({
      to: company._id.toString(),
      kind: 'accessRequestReceived',
    })
  })

  it('rejects a wrong code and locks after too many attempts', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('jane')
    await submit(company.email!, email)

    for (let i = 0; i < ACCESS_REQUEST_LIMITS.OTP_MAX_ATTEMPTS; i++) {
      const res = await verify(email, '000000')
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.OTP_INVALID)
    }
    // Even the right code is refused now, until a new one is requested.
    const locked = await verify(email)
    expect(locked.status).toBe(429)
    expect(locked.body.errorCode).toBe(ACCESS_REQUEST_ERROR.OTP_TOO_MANY_ATTEMPTS)
  })

  it('rejects an expired code', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('jane')
    await submit(company.email!, email)
    await AccessRequest.updateOne({ email }, { otpExpiresAt: new Date(Date.now() - 1000) })

    const res = await verify(email)

    expect(res.status).toBe(400)
    expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.OTP_EXPIRED)
  })

  it('returns 404 when nothing is waiting for verification', async () => {
    const res = await verify(uniqueEmail('ghost'))
    expect(res.status).toBe(404)
    expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.NOT_AWAITING_VERIFICATION)
  })

  it('resends a code after the cooldown and resets attempts', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('jane')
    await submit(company.email!, email)

    const tooSoon = await request(app).post(`${BASE}/resend-otp`).send({ email })
    expect(tooSoon.status).toBe(429)
    expect(tooSoon.body.errorCode).toBe(ACCESS_REQUEST_ERROR.RESEND_COOLDOWN)

    await AccessRequest.updateOne(
      { email },
      { otpSentAt: new Date(Date.now() - 2 * 60 * 1000), otpAttempts: 5 },
    )
    const res = await request(app).post(`${BASE}/resend-otp`).send({ email })
    expect(res.status).toBe(200)
    expect((await verify(email)).status).toBe(200)
  })
})

describe('Access requests: one open request per email', () => {
  it('refuses a second request while one is pending, with any company', async () => {
    const a = await createCompany('a')
    const b = await createCompany('b')
    const email = uniqueEmail('jane')
    await createPending(a.company.email!, email)

    for (const companyEmail of [a.company.email!, b.company.email!]) {
      const res = await submit(companyEmail, email)
      expect(res.status).toBe(409)
      expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.ALREADY_PENDING)
    }
  })

  it('frees the email when the pending request expires', async () => {
    const { company } = await createCompany()
    const email = uniqueEmail('jane')
    const pending = await createPending(company.email!, email)
    await AccessRequest.updateOne(
      { _id: pending!._id },
      { submittedAt: new Date(Date.now() - ACCESS_REQUEST_LIMITS.PENDING_TTL_MS - 1000) },
    )

    const res = await submit(company.email!, email)

    expect(res.status).toBe(201)
    expect((await AccessRequest.findById(pending!._id))?.status).toBe(ACCESS_REQUEST_STATUS.EXPIRED)
  })

  it('frees the email when the company it was sent to is deleted', async () => {
    const a = await createCompany('a')
    const b = await createCompany('b')
    const email = uniqueEmail('jane')
    const pending = await createPending(a.company.email!, email)
    await User.updateOne({ _id: a.company._id }, { status: USER_STATUS.DELETED })

    const res = await submit(b.company.email!, email)

    expect(res.status).toBe(201)
    expect((await AccessRequest.findById(pending!._id))?.status).toBe(ACCESS_REQUEST_STATUS.CANCELLED)
  })
})

describe('Access requests: company review', () => {
  it('lists only this company’s requests, and counts pending ones', async () => {
    const a = await createCompany('a')
    const b = await createCompany('b')
    await createPending(a.company.email!, uniqueEmail('one'))
    await createPending(a.company.email!, uniqueEmail('two'))
    await createPending(b.company.email!, uniqueEmail('three'))
    await submit(a.company.email!, uniqueEmail('unverified'))

    const list = await request(app).get(BASE).set('Authorization', `Bearer ${a.token}`)
    const count = await request(app).get(`${BASE}/pending-count`).set('Authorization', `Bearer ${a.token}`)

    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(2)
    expect(list.body.meta.total).toBe(2)
    expect(list.body.data[0].otpHash).toBeUndefined()
    expect(count.body.data.count).toBe(2)
  })

  it('is company-only', async () => {
    const { token } = signTestToken({ role: USER_ROLES.EMPLOYEES })
    const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
  })

  it('approving creates an employee linked to the company and closes the request', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('jane')
    const pending = await createPending(company.email!, email)

    const res = await request(app)
      .post(`${BASE}/${pending!._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'Secret123', designation: 'Driver' })

    expect(res.status).toBe(200)
    const employee = await User.findOne({ email })
    expect(employee?.role).toBe(USER_ROLES.EMPLOYEES)
    expect(employee?.company?.toString()).toBe(company._id.toString())
    expect(employee?.designation).toBe('Driver')
    expect(employee?.phone).toBe('+49 151 1234567')
    expect(employee?.verified).toBe(false) // verifies by OTP on first login

    const saved = await AccessRequest.findById(pending!._id)
    expect(saved?.status).toBe(ACCESS_REQUEST_STATUS.APPROVED)
    expect(saved?.createdUser?.toString()).toBe(employee?._id.toString())
    expect(saved?.activeEmail).toBeUndefined()
    // Login details are emailed, same as "Add Employee".
    expect(emitted('email:send').map((e: { to: string }) => e.to)).toContain(email)

    const again = await request(app)
      .post(`${BASE}/${pending!._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'Secret123' })
    expect(again.status).toBe(409)
    expect(again.body.errorCode).toBe(ACCESS_REQUEST_ERROR.NOT_PENDING)
  })

  it('creates exactly one account when two admins approve at the same time', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('jane')
    const pending = await createPending(company.email!, email)

    const [r1, r2] = await Promise.all(
      [1, 2].map(() =>
        request(app)
          .post(`${BASE}/${pending!._id}/approve`)
          .set('Authorization', `Bearer ${token}`)
          .send({ password: 'Secret123' }),
      ),
    )

    expect([r1.status, r2.status].sort()).toEqual([200, 409])
    expect(await User.countDocuments({ email })).toBe(1)
  })

  it('another company cannot act on the request', async () => {
    const a = await createCompany('a')
    const b = await createCompany('b')
    const pending = await createPending(a.company.email!, uniqueEmail('jane'))

    const approve = await request(app)
      .post(`${BASE}/${pending!._id}/approve`)
      .set('Authorization', `Bearer ${b.token}`)
      .send({ password: 'Secret123' })
    const reject = await request(app)
      .post(`${BASE}/${pending!._id}/reject`)
      .set('Authorization', `Bearer ${b.token}`)
      .send({})

    expect(approve.status).toBe(404)
    expect(reject.status).toBe(404)
  })

  it('closes the request if the email got an account in the meantime', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('jane')
    const pending = await createPending(company.email!, email)
    // Created behind the request's back (not via /auth/signup).
    await User.create({ name: 'Jane', email, password: 'Password123!', role: USER_ROLES.EMPLOYEES })

    const res = await request(app)
      .post(`${BASE}/${pending!._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'Secret123' })

    expect(res.status).toBe(409)
    expect(res.body.errorCode).toBe(ACCESS_REQUEST_ERROR.ACCOUNT_EXISTS)
    expect((await AccessRequest.findById(pending!._id))?.status).toBe(ACCESS_REQUEST_STATUS.CANCELLED)
  })

  it('"Add Employee" with the same email closes the pending request', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('jane')
    const pending = await createPending(company.email!, email)

    const res = await request(app)
      .post('/api/v1/auth/signup')
      .set('Authorization', `Bearer ${token}`)
      .field('data', JSON.stringify({ name: 'Jane', email, phone: '123456', password: 'Secret123', role: 'employee' }))

    expect(res.status).toBe(200)
    const saved = await AccessRequest.findById(pending!._id)
    expect(saved?.status).toBe(ACCESS_REQUEST_STATUS.CANCELLED)
    expect(saved?.closedReason).toBe('accountCreated')
  })

  it('after a rejection the person may request again', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('jane')
    const pending = await createPending(company.email!, email)

    const res = await request(app)
      .post(`${BASE}/${pending!._id}/reject`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'We are not hiring <now>' })

    expect(res.status).toBe(200)
    expect(res.body.data.blocked).toBe(false)
    const rejection = emitted('email:send').find(
      (e: { to: string; subject: string }) => e.to === email && e.subject.includes('Update on your'),
    ) as { html: string }
    expect(rejection.html).toContain('We are not hiring &lt;now&gt;')

    expect((await submit(company.email!, email)).status).toBe(201)
  })
})

describe('Access requests: blocking', () => {
  it('reject & block stops that email requesting this company, but not others', async () => {
    const a = await createCompany('a')
    const b = await createCompany('b')
    const email = uniqueEmail('spammer')
    const pending = await createPending(a.company.email!, email)

    const res = await request(app)
      .post(`${BASE}/${pending!._id}/reject`)
      .set('Authorization', `Bearer ${a.token}`)
      .send({ block: true })

    expect(res.status).toBe(200)
    expect(res.body.data.blocked).toBe(true)
    expect(await AccessRequestBlock.countDocuments({ company: a.company._id, email })).toBe(1)

    const again = await submit(a.company.email!, email)
    expect(again.status).toBe(403)
    expect(again.body.errorCode).toBe(ACCESS_REQUEST_ERROR.BLOCKED)

    expect((await submit(b.company.email!, email)).status).toBe(201)
  })

  it('blocking an email directly rejects its pending request; unblocking allows requests again', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('spammer')
    const pending = await createPending(company.email!, email)

    const block = await request(app)
      .post(`${BASE}/blocks`)
      .set('Authorization', `Bearer ${token}`)
      .send({ email: email.toUpperCase() })
    expect(block.status).toBe(200)
    expect((await AccessRequest.findById(pending!._id))?.status).toBe(ACCESS_REQUEST_STATUS.REJECTED)

    // Blocking twice is harmless.
    const twice = await request(app)
      .post(`${BASE}/blocks`)
      .set('Authorization', `Bearer ${token}`)
      .send({ email })
    expect(twice.status).toBe(200)

    const list = await request(app).get(`${BASE}/blocks`).set('Authorization', `Bearer ${token}`)
    expect(list.body.data).toHaveLength(1)

    const unblock = await request(app)
      .delete(`${BASE}/blocks/${list.body.data[0]._id}`)
      .set('Authorization', `Bearer ${token}`)
    expect(unblock.status).toBe(200)

    expect((await submit(company.email!, email)).status).toBe(201)
  })

  it('a block placed while the requester is entering the code still applies', async () => {
    const { company, token } = await createCompany()
    const email = uniqueEmail('spammer')
    await submit(company.email!, email)
    await request(app).post(`${BASE}/blocks`).set('Authorization', `Bearer ${token}`).send({ email })

    const res = await verify(email)

    expect(res.status).toBe(404) // the draft was removed by the block
    expect(await AccessRequest.countDocuments({ email })).toBe(0)
  })
})
