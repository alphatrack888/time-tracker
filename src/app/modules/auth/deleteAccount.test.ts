import request from 'supertest'
import app from '../../../app'
import { User } from '../user/user.model'
import { DeviceToken } from '../devicetoken/devicetoken.model'
import { signTestToken } from '../../../test/testAuth'
import { USER_ROLES, USER_STATUS } from '../../../enum/user'

describe('DELETE /auth/delete-account (App Store 5.1.1(v))', () => {
  const setup = async () => {
    const user = await User.create({
      name: 'Del Employee',
      phone: '+49 151 0000000',
      email: `del-${Date.now()}-${Math.random()}@example.com`,
      password: 'Password123!',
      role: USER_ROLES.EMPLOYEES,
      verified: true,
    })
    await DeviceToken.create({ user: user._id, token: `tok-${user._id}-aaaaaaaa`, platform: 'ios' })
    const { token } = signTestToken({ authId: user._id.toString(), role: USER_ROLES.EMPLOYEES })
    return { user, token }
  }

  it('deletes the account, removes its push devices and blocks login', async () => {
    const { user, token } = await setup()

    const res = await request(app)
      .delete('/api/v1/auth/delete-account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'Password123!' })

    expect(res.status).toBe(200)
    const deleted = await User.findById(user._id).lean()
    expect(deleted?.status).toBe(USER_STATUS.DELETED)
    // Personal data is erased, not just hidden.
    expect(deleted?.email).not.toBe(user.email)
    expect(deleted?.name).toBe('Deleted user')
    expect(deleted?.phone).toBeUndefined()
    expect(JSON.stringify(res.body)).not.toContain(user.email!)
    expect(await DeviceToken.countDocuments({ user: user._id })).toBe(0)

    const login = await request(app)
      .post('/api/v1/auth/employee-login')
      .send({ email: user.email, password: 'Password123!' })
    expect(login.status).toBe(400)
  })

  it('refuses a wrong password and keeps the account', async () => {
    const { user, token } = await setup()

    const res = await request(app)
      .delete('/api/v1/auth/delete-account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'wrong-password' })

    expect(res.status).toBe(400)
    expect((await User.findById(user._id))?.status).toBe(USER_STATUS.ACTIVE)
    expect(await DeviceToken.countDocuments({ user: user._id })).toBe(1)
  })
})

describe('POST /auth/delete-account/public (web page for store listings)', () => {
  const makeUser = async (role: string) =>
    User.create({
      name: 'Web Delete',
      email: `webdel-${Date.now()}-${Math.random()}@example.com`,
      password: 'Password123!',
      role,
      verified: false, // never logged in: must still be deletable
    })

  it('deletes an employee account with the right credentials', async () => {
    const user = await makeUser(USER_ROLES.EMPLOYEES)

    const res = await request(app)
      .post('/api/v1/auth/delete-account/public')
      .send({ email: user.email!.toUpperCase(), password: 'Password123!' })

    expect(res.status).toBe(200)
    const deleted = await User.findById(user._id).lean()
    expect(deleted?.status).toBe(USER_STATUS.DELETED)
    expect(deleted?.email).not.toBe(user.email)
  })

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const user = await makeUser(USER_ROLES.EMPLOYEES)

    const wrong = await request(app)
      .post('/api/v1/auth/delete-account/public')
      .send({ email: user.email, password: 'nope' })
    const unknown = await request(app)
      .post('/api/v1/auth/delete-account/public')
      .send({ email: 'nobody-here@example.com', password: 'nope' })

    expect(wrong.status).toBe(400)
    expect(unknown.status).toBe(400)
    expect(wrong.body.message).toBe(unknown.body.message)
    expect((await User.findById(user._id))?.status).toBe(USER_STATUS.ACTIVE)
  })

  it('refuses company accounts', async () => {
    const company = await makeUser(USER_ROLES.COMPANY)

    const res = await request(app)
      .post('/api/v1/auth/delete-account/public')
      .send({ email: company.email, password: 'Password123!' })

    expect(res.status).toBe(403)
    expect((await User.findById(company._id))?.status).toBe(USER_STATUS.ACTIVE)
  })
})
