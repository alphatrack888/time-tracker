import { StatusCodes } from 'http-status-codes'
import { JwtPayload } from 'jsonwebtoken'
import { Types } from 'mongoose'
import ApiError from '../../../errors/ApiError'
import { USER_ROLES, USER_STATUS } from '../../../enum/user'
import { User } from '../user/user.model'
import { IUser } from '../user/user.interface'
import { UserServices } from '../user/user.service'
import { CustomAuthServices } from '../auth/custom.auth/custom.auth.service'
import { emailTemplate } from '../../../shared/emailTemplate'
import { dispatchEmail, dispatchNotification } from '../../../helpers/appEvents'
import { compareOtp, generateOtp, hashOtp } from '../../../utils/crypto'
import CacheService from '../../../helpers/cacheServices'
import { logger } from '../../../shared/logger'
import { AccessRequest, AccessRequestBlock } from './accessrequest.model'
import {
  ACCESS_REQUEST_CLOSED_REASON,
  ACCESS_REQUEST_ERROR,
  ACCESS_REQUEST_LIMITS,
  ACCESS_REQUEST_STATUS,
  ACCESS_REQUEST_STATUSES,
  AccessRequestStatus,
  CLOSED_STATUSES,
  OPEN_STATUSES,
} from './accessrequest.constants'
import {
  IAccessRequest,
  IApproveAccessRequest,
  IRejectAccessRequest,
  ISubmitAccessRequest,
} from './accessrequest.interface'

const cache = new CacheService()

const isDuplicateKeyError = (err: unknown) =>
  (err as { code?: number } | undefined)?.code === 11000

const notDeleted = { $ne: USER_STATUS.DELETED }

const findActiveCompanyByEmail = (email: string) =>
  User.findOne({ email, role: USER_ROLES.COMPANY, status: notDeleted })
    .select('_id name')
    .lean()

const findActiveCompanyById = (id: Types.ObjectId | string) =>
  User.findOne({ _id: id, role: USER_ROLES.COMPANY, status: notDeleted })
    .select('_id name')
    .lean()

const accountExists = async (email: string) =>
  Boolean(await User.exists({ email, status: notDeleted }))

const isBlocked = async (company: Types.ObjectId | string, email: string) =>
  Boolean(await AccessRequestBlock.exists({ company, email }))

const enforceLimit = async (key: string, max: number) => {
  const count = await cache.increment(key, 1, {
    ttl: ACCESS_REQUEST_LIMITS.RATE_WINDOW_SECONDS,
  })
  if (count > max) {
    throw new ApiError(
      StatusCodes.TOO_MANY_REQUESTS,
      'Too many attempts for this email. Please try again later.',
      ACCESS_REQUEST_ERROR.TOO_MANY_REQUESTS,
    )
  }
}

/**
 * Lazy maintenance instead of a cron job: run at the start of operations
 * that read or create requests, so stale rows never block anyone.
 *  - pending requests nobody acted on for 30 days expire (freeing the email)
 *  - unverified drafts older than 24h are deleted
 *  - an approval interrupted mid-way (process crash) goes back to pending
 */
const runHousekeeping = async () => {
  const now = Date.now()
  try {
    await Promise.all([
      AccessRequest.updateMany(
        {
          status: ACCESS_REQUEST_STATUS.PENDING,
          submittedAt: { $lt: new Date(now - ACCESS_REQUEST_LIMITS.PENDING_TTL_MS) },
        },
        { $set: { status: ACCESS_REQUEST_STATUS.EXPIRED }, $unset: { activeEmail: 1 } },
      ),
      AccessRequest.deleteMany({
        status: ACCESS_REQUEST_STATUS.UNVERIFIED,
        createdAt: { $lt: new Date(now - ACCESS_REQUEST_LIMITS.UNVERIFIED_TTL_MS) },
      }),
      AccessRequest.updateMany(
        {
          status: ACCESS_REQUEST_STATUS.PROCESSING,
          updatedAt: { $lt: new Date(now - ACCESS_REQUEST_LIMITS.PROCESSING_STALE_MS) },
        },
        { $set: { status: ACCESS_REQUEST_STATUS.PENDING } },
      ),
    ])
  } catch (err) {
    // Never fail the user's action because maintenance failed.
    logger.error('accessRequest:housekeeping-failed', err)
  }
}

const closeRequest = (
  id: Types.ObjectId,
  status: AccessRequestStatus,
  closedReason: string,
  decidedBy?: string,
) =>
  AccessRequest.updateOne(
    { _id: id },
    {
      $set: {
        status,
        closedReason,
        ...(decidedBy && { decidedBy, decidedAt: new Date() }),
      },
      $unset: { activeEmail: 1 },
    },
  )

const sendOtpEmail = (request: Pick<IAccessRequest, 'email' | 'name'>, otp: string, companyName?: string) => {
  dispatchEmail(
    emailTemplate.accessRequestOtp({
      email: request.email,
      name: request.name,
      otp,
      companyName: companyName || 'the company',
    }),
  )
}

/** Fields a company may see. OTP fields are `select: false` on the model. */
const COMPANY_VIEW_POPULATE = [
  { path: 'decidedBy', select: 'name email' },
  { path: 'createdUser', select: 'name email status' },
]

// ─── Public (no account) ──────────────────────────────────────────────────

const submitRequest = async (payload: ISubmitAccessRequest) => {
  await runHousekeeping()

  const email = payload.email.trim().toLowerCase()
  const companyEmail = payload.companyEmail.trim().toLowerCase()

  await enforceLimit(
    `accessreq:submit:${email}`,
    ACCESS_REQUEST_LIMITS.MAX_SUBMISSIONS_PER_EMAIL,
  )

  const company = await findActiveCompanyByEmail(companyEmail)
  if (!company) {
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      'No company found with this email. Please check the email your company uses to sign in.',
      ACCESS_REQUEST_ERROR.COMPANY_NOT_FOUND,
    )
  }

  // Also covers "requester typed the company's own email" and any other
  // role: whoever already has a live account should log in instead.
  if (await accountExists(email)) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      'An account with this email already exists. Please log in instead.',
      ACCESS_REQUEST_ERROR.ACCOUNT_EXISTS,
    )
  }

  if (await isBlocked(company._id, email)) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'This company is not accepting access requests from this email.',
      ACCESS_REQUEST_ERROR.BLOCKED,
    )
  }

  const active = await AccessRequest.findOne({ activeEmail: email })
  if (active) {
    if (active.status === ACCESS_REQUEST_STATUS.UNVERIFIED) {
      // An unconfirmed draft (e.g. they mistyped the company email) is
      // simply replaced by the new submission.
      await AccessRequest.deleteOne({ _id: active._id, status: ACCESS_REQUEST_STATUS.UNVERIFIED })
    } else if (!(await findActiveCompanyById(active.company))) {
      // The company it was sent to has been deleted: it can never be
      // answered, so it must not keep holding the email.
      await closeRequest(
        active._id,
        ACCESS_REQUEST_STATUS.CANCELLED,
        ACCESS_REQUEST_CLOSED_REASON.COMPANY_DELETED,
      )
    } else {
      throw new ApiError(
        StatusCodes.CONFLICT,
        'You already have a pending access request. Please wait for the company to respond.',
        ACCESS_REQUEST_ERROR.ALREADY_PENDING,
      )
    }
  }

  const otp = generateOtp()
  try {
    await AccessRequest.create({
      company: company._id,
      email,
      activeEmail: email,
      name: payload.name,
      phone: payload.phone,
      designation: payload.designation,
      message: payload.message,
      status: ACCESS_REQUEST_STATUS.UNVERIFIED,
      otpHash: hashOtp(otp),
      otpExpiresAt: new Date(Date.now() + ACCESS_REQUEST_LIMITS.OTP_TTL_MS),
      otpAttempts: 0,
      otpSentAt: new Date(),
    })
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // Two submissions for the same email raced (e.g. a double tap); the
      // other one won.
      throw new ApiError(
        StatusCodes.CONFLICT,
        'A request for this email is already being submitted. Please try again in a moment.',
        ACCESS_REQUEST_ERROR.IN_PROGRESS,
      )
    }
    throw err
  }

  sendOtpEmail({ email, name: payload.name }, otp, company.name)

  return {
    email,
    companyName: company.name,
    otpExpiresInSeconds: ACCESS_REQUEST_LIMITS.OTP_TTL_MS / 1000,
  }
}

const verifyRequest = async (payload: { email: string; otp: string }) => {
  const email = payload.email.trim().toLowerCase()
  const now = new Date()

  const draft = await AccessRequest.findOne({
    activeEmail: email,
    status: ACCESS_REQUEST_STATUS.UNVERIFIED,
  }).select('+otpHash +otpExpiresAt +otpAttempts')

  if (!draft) {
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      'No request is waiting for verification. Please submit your request again.',
      ACCESS_REQUEST_ERROR.NOT_AWAITING_VERIFICATION,
    )
  }

  // Count the attempt atomically before comparing, so parallel guesses
  // can't exceed the limit.
  const counted = await AccessRequest.findOneAndUpdate(
    {
      _id: draft._id,
      status: ACCESS_REQUEST_STATUS.UNVERIFIED,
      otpAttempts: { $lt: ACCESS_REQUEST_LIMITS.OTP_MAX_ATTEMPTS },
    },
    { $inc: { otpAttempts: 1 } },
  )
  if (!counted) {
    throw new ApiError(
      StatusCodes.TOO_MANY_REQUESTS,
      'Too many incorrect codes. Please request a new code.',
      ACCESS_REQUEST_ERROR.OTP_TOO_MANY_ATTEMPTS,
    )
  }

  if (!draft.otpExpiresAt || draft.otpExpiresAt < now) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'This code has expired. Please request a new code.',
      ACCESS_REQUEST_ERROR.OTP_EXPIRED,
    )
  }

  if (!draft.otpHash || !compareOtp(payload.otp, draft.otpHash)) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Incorrect code. Please try again.',
      ACCESS_REQUEST_ERROR.OTP_INVALID,
    )
  }

  // Things may have changed between submitting and entering the code.
  const company = await findActiveCompanyById(draft.company)
  if (!company) {
    await AccessRequest.deleteOne({ _id: draft._id })
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      'No company found with this email. Please check the email your company uses to sign in.',
      ACCESS_REQUEST_ERROR.COMPANY_NOT_FOUND,
    )
  }
  if (await accountExists(email)) {
    await AccessRequest.deleteOne({ _id: draft._id })
    throw new ApiError(
      StatusCodes.CONFLICT,
      'An account with this email already exists. Please log in instead.',
      ACCESS_REQUEST_ERROR.ACCOUNT_EXISTS,
    )
  }
  if (await isBlocked(company._id, email)) {
    await AccessRequest.deleteOne({ _id: draft._id })
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'This company is not accepting access requests from this email.',
      ACCESS_REQUEST_ERROR.BLOCKED,
    )
  }

  const submitted = await AccessRequest.findOneAndUpdate(
    { _id: draft._id, status: ACCESS_REQUEST_STATUS.UNVERIFIED },
    {
      $set: { status: ACCESS_REQUEST_STATUS.PENDING, submittedAt: now },
      $unset: { otpHash: 1, otpExpiresAt: 1 },
    },
    { new: true },
  )
  if (!submitted) {
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      'No request is waiting for verification. Please submit your request again.',
      ACCESS_REQUEST_ERROR.NOT_AWAITING_VERIFICATION,
    )
  }

  const companyId = company._id.toString()
  const from = (await UserServices.getSystemSenderId()) ?? companyId
  dispatchNotification({
    from,
    to: companyId,
    kind: 'accessRequestReceived',
    data: { requesterName: submitted.name, requesterEmail: submitted.email },
    idempotencyKey: `accessRequest:${submitted._id.toString()}:received`,
  })

  return { status: submitted.status, companyName: company.name }
}

const resendOtp = async (payload: { email: string }) => {
  const email = payload.email.trim().toLowerCase()

  const draft = await AccessRequest.findOne({
    activeEmail: email,
    status: ACCESS_REQUEST_STATUS.UNVERIFIED,
  }).select('+otpSentAt')

  if (!draft) {
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      'No request is waiting for verification. Please submit your request again.',
      ACCESS_REQUEST_ERROR.NOT_AWAITING_VERIFICATION,
    )
  }

  const sinceLast = draft.otpSentAt ? Date.now() - draft.otpSentAt.getTime() : Infinity
  if (sinceLast < ACCESS_REQUEST_LIMITS.OTP_RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((ACCESS_REQUEST_LIMITS.OTP_RESEND_COOLDOWN_MS - sinceLast) / 1000)
    throw new ApiError(
      StatusCodes.TOO_MANY_REQUESTS,
      `Please wait ${wait} seconds before requesting a new code.`,
      ACCESS_REQUEST_ERROR.RESEND_COOLDOWN,
    )
  }

  await enforceLimit(`accessreq:otp:${email}`, ACCESS_REQUEST_LIMITS.MAX_OTP_RESENDS_PER_EMAIL)

  const otp = generateOtp()
  const updated = await AccessRequest.findOneAndUpdate(
    { _id: draft._id, status: ACCESS_REQUEST_STATUS.UNVERIFIED },
    {
      $set: {
        otpHash: hashOtp(otp),
        otpExpiresAt: new Date(Date.now() + ACCESS_REQUEST_LIMITS.OTP_TTL_MS),
        otpAttempts: 0,
        otpSentAt: new Date(),
      },
    },
    { new: true },
  )
  if (!updated) {
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      'No request is waiting for verification. Please submit your request again.',
      ACCESS_REQUEST_ERROR.NOT_AWAITING_VERIFICATION,
    )
  }

  const company = await findActiveCompanyById(updated.company)
  sendOtpEmail(updated, otp, company?.name)

  return {
    email,
    otpExpiresInSeconds: ACCESS_REQUEST_LIMITS.OTP_TTL_MS / 1000,
  }
}

// ─── Company ──────────────────────────────────────────────────────────────

const resolveStatusFilter = (status?: string): AccessRequestStatus[] => {
  if (!status || status === 'pending') return OPEN_STATUSES
  if (status === 'history') return CLOSED_STATUSES
  const requested = status.split(',').map(s => s.trim()) as AccessRequestStatus[]
  const valid = requested.filter(
    s => ACCESS_REQUEST_STATUSES.includes(s) && s !== ACCESS_REQUEST_STATUS.UNVERIFIED,
  )
  if (!valid.length) {
    throw new ApiError(StatusCodes.BAD_REQUEST, `Invalid status filter: ${status}`)
  }
  return valid
}

const listRequests = async (
  user: JwtPayload,
  query: { status?: string; page?: string | number; limit?: string | number },
) => {
  await runHousekeeping()

  const statuses = resolveStatusFilter(query.status)
  const page = Math.max(1, Number(query.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20))
  const filter = { company: user.authId, status: { $in: statuses } }

  const [data, total] = await Promise.all([
    AccessRequest.find(filter)
      .sort({ submittedAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(COMPANY_VIEW_POPULATE)
      .lean(),
    AccessRequest.countDocuments(filter),
  ])

  return { meta: { page, limit, total }, data }
}

const getPendingCount = async (user: JwtPayload) => {
  await runHousekeeping()
  const count = await AccessRequest.countDocuments({
    company: user.authId,
    status: { $in: OPEN_STATUSES },
  })
  return { count }
}

/** Distinguishes "not yours / doesn't exist" (404) from "already decided" (409). */
const throwNotPending = async (user: JwtPayload, id: string): Promise<never> => {
  const existing = await AccessRequest.findOne({ _id: id, company: user.authId })
    .select('status')
    .lean()
  if (!existing) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Access request not found.', ACCESS_REQUEST_ERROR.NOT_FOUND)
  }
  const message =
    existing.status === ACCESS_REQUEST_STATUS.PROCESSING
      ? 'This request is already being approved.'
      : `This request is already ${existing.status}.`
  throw new ApiError(StatusCodes.CONFLICT, message, ACCESS_REQUEST_ERROR.NOT_PENDING)
}

const approveRequest = async (user: JwtPayload, id: string, payload: IApproveAccessRequest) => {
  await runHousekeeping()

  // Claim the request atomically: of two admins clicking Approve at once,
  // exactly one gets past this line.
  const claimed = await AccessRequest.findOneAndUpdate(
    { _id: id, company: user.authId, status: ACCESS_REQUEST_STATUS.PENDING },
    { $set: { status: ACCESS_REQUEST_STATUS.PROCESSING } },
    { new: true },
  )
  if (!claimed) {
    return throwNotPending(user, id)
  }

  if (await accountExists(claimed.email)) {
    await closeRequest(
      claimed._id,
      ACCESS_REQUEST_STATUS.CANCELLED,
      ACCESS_REQUEST_CLOSED_REASON.ACCOUNT_EXISTS,
      user.authId,
    )
    throw new ApiError(
      StatusCodes.CONFLICT,
      'An account with this email already exists, so this request has been closed.',
      ACCESS_REQUEST_ERROR.ACCOUNT_EXISTS,
    )
  }

  try {
    // Same path as "Add Employee": links the employee to this company,
    // emails the login details, sends the welcome notifications. The new
    // employee verifies their email with an OTP on first login.
    await CustomAuthServices.createUser(user, {
      name: payload.name ?? claimed.name,
      email: claimed.email,
      phone: payload.phone ?? claimed.phone,
      designation: payload.designation ?? claimed.designation,
      address: payload.address,
      password: payload.password,
      role: USER_ROLES.EMPLOYEES,
    } as IUser)
  } catch (err) {
    await AccessRequest.updateOne(
      { _id: claimed._id, status: ACCESS_REQUEST_STATUS.PROCESSING },
      { $set: { status: ACCESS_REQUEST_STATUS.PENDING } },
    )
    throw err
  }

  const createdUser = await User.findOne({
    email: claimed.email,
    company: user.authId,
    status: notDeleted,
  })
    .select('_id')
    .lean()

  await AccessRequest.updateOne(
    { _id: claimed._id },
    {
      $set: {
        status: ACCESS_REQUEST_STATUS.APPROVED,
        decidedBy: user.authId,
        decidedAt: new Date(),
        ...(createdUser && { createdUser: createdUser._id }),
      },
      $unset: { activeEmail: 1 },
    },
  )

  return { requestId: claimed._id, employeeId: createdUser?._id ?? null }
}

const upsertBlock = async (
  user: JwtPayload,
  email: string,
  reason?: string,
  sourceRequest?: Types.ObjectId,
) => {
  try {
    return await AccessRequestBlock.findOneAndUpdate(
      { company: user.authId, email },
      {
        $setOnInsert: {
          company: user.authId,
          email,
          reason,
          blockedBy: user.authId,
          ...(sourceRequest && { sourceRequest }),
        },
      },
      { upsert: true, new: true },
    ).lean()
  } catch (err) {
    // Two concurrent blocks of the same email: the other insert won.
    if (isDuplicateKeyError(err)) {
      return AccessRequestBlock.findOne({ company: user.authId, email }).lean()
    }
    throw err
  }
}

const rejectRequest = async (user: JwtPayload, id: string, payload: IRejectAccessRequest) => {
  const rejected = await AccessRequest.findOneAndUpdate(
    { _id: id, company: user.authId, status: ACCESS_REQUEST_STATUS.PENDING },
    {
      $set: {
        status: ACCESS_REQUEST_STATUS.REJECTED,
        decidedBy: user.authId,
        decidedAt: new Date(),
        ...(payload.reason && { rejectionReason: payload.reason }),
        ...(payload.block && { closedReason: ACCESS_REQUEST_CLOSED_REASON.BLOCKED }),
      },
      $unset: { activeEmail: 1 },
    },
    { new: true },
  )
  if (!rejected) {
    return throwNotPending(user, id)
  }

  if (payload.block) {
    await upsertBlock(user, rejected.email, payload.reason, rejected._id)
  }

  // The email never mentions a block.
  dispatchEmail(
    emailTemplate.accessRequestRejected({
      email: rejected.email,
      name: rejected.name,
      companyName: user.name || 'The company',
      reason: payload.reason,
    }),
  )

  return { request: rejected, blocked: Boolean(payload.block) }
}

/** Block an email directly (e.g. from History). Rejects any pending request from it to this company. */
const blockEmail = async (user: JwtPayload, payload: { email: string; reason?: string }) => {
  const email = payload.email.trim().toLowerCase()

  const pending = await AccessRequest.findOne({
    company: user.authId,
    email,
    status: ACCESS_REQUEST_STATUS.PENDING,
  })
    .select('_id')
    .lean()

  if (pending) {
    try {
      await rejectRequest(user, pending._id.toString(), { reason: payload.reason, block: true })
    } catch (err) {
      // It was decided concurrently; still place the block below.
      if (!(err instanceof ApiError) || err.statusCode !== StatusCodes.CONFLICT) throw err
    }
  }

  // Unconfirmed drafts to this company die quietly.
  await AccessRequest.deleteMany({
    company: user.authId,
    email,
    status: ACCESS_REQUEST_STATUS.UNVERIFIED,
  })

  return upsertBlock(user, email, payload.reason)
}

const listBlocks = async (
  user: JwtPayload,
  query: { page?: string | number; limit?: string | number },
) => {
  const page = Math.max(1, Number(query.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20))
  const filter = { company: user.authId }

  const [data, total] = await Promise.all([
    AccessRequestBlock.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'blockedBy', select: 'name email' })
      .lean(),
    AccessRequestBlock.countDocuments(filter),
  ])

  return { meta: { page, limit, total }, data }
}

const unblock = async (user: JwtPayload, blockId: string) => {
  const removed = await AccessRequestBlock.findOneAndDelete({ _id: blockId, company: user.authId })
  if (!removed) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Block not found.', ACCESS_REQUEST_ERROR.BLOCK_NOT_FOUND)
  }
  return { email: removed.email }
}

export const AccessRequestServices = {
  submitRequest,
  verifyRequest,
  resendOtp,
  listRequests,
  getPendingCount,
  approveRequest,
  rejectRequest,
  blockEmail,
  listBlocks,
  unblock,
}
