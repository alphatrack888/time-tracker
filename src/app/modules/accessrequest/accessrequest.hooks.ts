import { logger } from '../../../shared/logger'
import { AccessRequest } from './accessrequest.model'
import { ACCESS_REQUEST_CLOSED_REASON, ACCESS_REQUEST_STATUS } from './accessrequest.constants'

/**
 * Called whenever an account is created another way (POST /auth/signup,
 * i.e. "Add Employee" / admin creating a company): any request still holding
 * that email can never be approved, so close it. Requests mid-approval
 * (`processing`) are left to the approval itself, which also goes through
 * createUser.
 *
 * Kept apart from accessrequest.service.ts because that service imports the
 * auth service (to create the account on approval); importing it back from
 * the auth service would be circular.
 */
export const closeRequestsForCreatedAccount = async (email: string) => {
  const normalized = email.trim().toLowerCase()
  try {
    await Promise.all([
      AccessRequest.deleteMany({ email: normalized, status: ACCESS_REQUEST_STATUS.UNVERIFIED }),
      AccessRequest.updateMany(
        { email: normalized, status: ACCESS_REQUEST_STATUS.PENDING },
        {
          $set: {
            status: ACCESS_REQUEST_STATUS.CANCELLED,
            closedReason: ACCESS_REQUEST_CLOSED_REASON.ACCOUNT_CREATED,
          },
          $unset: { activeEmail: 1 },
        },
      ),
    ])
  } catch (err) {
    // The account already exists at this point; never fail that because of this.
    logger.error(`accessRequest:close-on-account-created-failed email=${normalized}`, err)
  }
}
