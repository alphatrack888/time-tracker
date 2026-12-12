/**
 * Employee access requests: a person without an account asks a company
 * (identified by the email the company signs in with) to create an
 * employee account for them. The company approves (account is created
 * through the same path as "Add Employee"), rejects, or rejects and blocks
 * the email so it can't request that company again.
 *
 * Lifecycle:
 *   unverified ──(OTP ok)──> pending ──(approve)──> processing ──> approved
 *        │                     │  └──(reject)──> rejected
 *        │                     ├──(account created elsewhere)──> cancelled
 *        │                     └──(30 days)──> expired
 *        └──(re-submitted / 24h)──> deleted
 */
export const ACCESS_REQUEST_STATUS = {
  UNVERIFIED: 'unverified',
  PENDING: 'pending',
  PROCESSING: 'processing',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
} as const

export type AccessRequestStatus =
  (typeof ACCESS_REQUEST_STATUS)[keyof typeof ACCESS_REQUEST_STATUS]

export const ACCESS_REQUEST_STATUSES = Object.values(ACCESS_REQUEST_STATUS)

/**
 * Statuses during which a request "holds" its email: while one exists, the
 * same email can't open another request with any company. Mirrors which
 * documents carry `activeEmail` (unique sparse index).
 */
export const ACTIVE_STATUSES: AccessRequestStatus[] = [
  ACCESS_REQUEST_STATUS.UNVERIFIED,
  ACCESS_REQUEST_STATUS.PENDING,
  ACCESS_REQUEST_STATUS.PROCESSING,
]

/** What the company dashboard sees under its "Pending" tab. */
export const OPEN_STATUSES: AccessRequestStatus[] = [
  ACCESS_REQUEST_STATUS.PENDING,
  ACCESS_REQUEST_STATUS.PROCESSING,
]

/** What the company dashboard sees under its "History" tab. */
export const CLOSED_STATUSES: AccessRequestStatus[] = [
  ACCESS_REQUEST_STATUS.APPROVED,
  ACCESS_REQUEST_STATUS.REJECTED,
  ACCESS_REQUEST_STATUS.CANCELLED,
  ACCESS_REQUEST_STATUS.EXPIRED,
]

export const ACCESS_REQUEST_CLOSED_REASON = {
  /** An account with this email was created another way (e.g. "Add Employee"). */
  ACCOUNT_CREATED: 'accountCreated',
  /** At approval time an account with this email already existed. */
  ACCOUNT_EXISTS: 'accountExists',
  /** The company the request was sent to no longer exists. */
  COMPANY_DELETED: 'companyDeleted',
  /** Rejected because the company blocked the email. */
  BLOCKED: 'blocked',
} as const

export const ACCESS_REQUEST_LIMITS = {
  OTP_TTL_MS: 10 * 60 * 1000,
  OTP_MAX_ATTEMPTS: 5,
  OTP_RESEND_COOLDOWN_MS: 60 * 1000,
  /** Pending requests nobody acted on stop holding the email after this. */
  PENDING_TTL_MS: 30 * 24 * 60 * 60 * 1000,
  /** Drafts whose OTP was never entered are deleted after this. */
  UNVERIFIED_TTL_MS: 24 * 60 * 60 * 1000,
  /** An approval interrupted mid-way (crash) goes back to pending after this. */
  PROCESSING_STALE_MS: 10 * 60 * 1000,
  /** Per requester email, per hour. */
  MAX_SUBMISSIONS_PER_EMAIL: 5,
  MAX_OTP_RESENDS_PER_EMAIL: 5,
  RATE_WINDOW_SECONDS: 60 * 60,
} as const

/**
 * Machine-readable codes returned as `errorCode` so clients (mobile app,
 * dashboard) can show a translated message instead of parsing English.
 */
export const ACCESS_REQUEST_ERROR = {
  COMPANY_NOT_FOUND: 'ACCESS_REQUEST_COMPANY_NOT_FOUND',
  ACCOUNT_EXISTS: 'ACCESS_REQUEST_ACCOUNT_EXISTS',
  BLOCKED: 'ACCESS_REQUEST_BLOCKED',
  ALREADY_PENDING: 'ACCESS_REQUEST_ALREADY_PENDING',
  IN_PROGRESS: 'ACCESS_REQUEST_IN_PROGRESS',
  NOT_AWAITING_VERIFICATION: 'ACCESS_REQUEST_NOT_AWAITING_VERIFICATION',
  OTP_INVALID: 'ACCESS_REQUEST_OTP_INVALID',
  OTP_EXPIRED: 'ACCESS_REQUEST_OTP_EXPIRED',
  OTP_TOO_MANY_ATTEMPTS: 'ACCESS_REQUEST_OTP_TOO_MANY_ATTEMPTS',
  RESEND_COOLDOWN: 'ACCESS_REQUEST_RESEND_COOLDOWN',
  TOO_MANY_REQUESTS: 'ACCESS_REQUEST_TOO_MANY_REQUESTS',
  NOT_FOUND: 'ACCESS_REQUEST_NOT_FOUND',
  NOT_PENDING: 'ACCESS_REQUEST_NOT_PENDING',
  BLOCK_NOT_FOUND: 'ACCESS_REQUEST_BLOCK_NOT_FOUND',
} as const
