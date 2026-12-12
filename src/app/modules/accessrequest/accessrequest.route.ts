import express from 'express'
import auth from '../../middleware/auth'
import rateLimitMiddleware from '../../middleware/rateLimitter'
import validateRequest from '../../middleware/validateRequest'
import { USER_ROLES } from '../../../enum/user'
import { AccessRequestController } from './accessrequest.controller'
import { AccessRequestValidations } from './accessrequest.validation'

const router = express.Router()

// ─── Public: people without an account (mobile app) ──────────────────────
// Per-IP limits here; the service also limits per requester email. These
// are only meaningful per real client if the app knows the client IP behind
// the reverse proxy (TRUST_PROXY, see app.ts).
router.post(
  '/',
  rateLimitMiddleware(20, 60 * 60 * 1000, 'access-request:submit'),
  validateRequest(AccessRequestValidations.submit),
  AccessRequestController.submitRequest,
)
router.post(
  '/verify',
  rateLimitMiddleware(30, 15 * 60 * 1000, 'access-request:verify'),
  validateRequest(AccessRequestValidations.verify),
  AccessRequestController.verifyRequest,
)
router.post(
  '/resend-otp',
  rateLimitMiddleware(10, 60 * 60 * 1000, 'access-request:resend'),
  validateRequest(AccessRequestValidations.resendOtp),
  AccessRequestController.resendOtp,
)

// ─── Company dashboard ────────────────────────────────────────────────────
router.get('/', auth(USER_ROLES.COMPANY), AccessRequestController.listRequests)
router.get('/pending-count', auth(USER_ROLES.COMPANY), AccessRequestController.getPendingCount)

// /blocks routes are registered before /:id so "blocks" is never read as an id.
router.get('/blocks', auth(USER_ROLES.COMPANY), AccessRequestController.listBlocks)
router.post(
  '/blocks',
  auth(USER_ROLES.COMPANY),
  validateRequest(AccessRequestValidations.block),
  AccessRequestController.blockEmail,
)
router.delete('/blocks/:id', auth(USER_ROLES.COMPANY), AccessRequestController.unblock)

router.post(
  '/:id/approve',
  auth(USER_ROLES.COMPANY),
  validateRequest(AccessRequestValidations.approve),
  AccessRequestController.approveRequest,
)
router.post(
  '/:id/reject',
  auth(USER_ROLES.COMPANY),
  validateRequest(AccessRequestValidations.reject),
  AccessRequestController.rejectRequest,
)

export const AccessRequestRoutes = router
