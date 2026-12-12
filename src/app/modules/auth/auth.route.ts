import express from 'express'
import passport from 'passport'
import { PassportAuthController } from './passport.auth/passport.auth.controller'
import { CustomAuthController } from './custom.auth/custom.auth.controller'
import validateRequest from '../../middleware/validateRequest'
import { AuthValidations } from './auth.validation'
import { USER_ROLES } from '../../../enum/user'
import auth from '../../middleware/auth'
import { fileAndBodyProcessorUsingDiskStorage } from '../../middleware/processReqBody'
import rateLimitMiddleware from '../../middleware/rateLimitter'

const router = express.Router()

router.post(
  '/signup',
  auth(USER_ROLES.SUPER_ADMIN,USER_ROLES.COMPANY),
  fileAndBodyProcessorUsingDiskStorage(),
  validateRequest(AuthValidations.createUserZodSchema),
  CustomAuthController.createUser,
)
router.post(
  '/admin-login',
  validateRequest(AuthValidations.loginZodSchema),
  CustomAuthController.adminLogin,
)
router.post(
  '/login',
  validateRequest(AuthValidations.loginZodSchema),
  passport.authenticate('local', { session: false }),
  PassportAuthController.login,
)

router.get(
  '/google',
  passport.authenticate('google', { scope: ['profile', 'email'] }),
)

router.get(
  '/google/callback',
  passport.authenticate('google', { session: false }),
  PassportAuthController.googleAuthCallback,
)

router.post(
  '/verify-account',
  validateRequest(AuthValidations.verifyAccountZodSchema),
  CustomAuthController.verifyAccount,
)

router.post(
  '/employee-login',
  validateRequest(AuthValidations.loginZodSchema),
  CustomAuthController.employeeLogin,
)

router.post(
  '/company-login',
  validateRequest(AuthValidations.loginZodSchema),
  CustomAuthController.companyLogin,
)

// Deprecated: alias for employee-login (phone-login clients).
router.post(
  '/custom-login',
  validateRequest(AuthValidations.loginZodSchema),
  CustomAuthController.customLogin,
)

router.post(
  '/forget-password',
  validateRequest(AuthValidations.forgetPasswordZodSchema),
  CustomAuthController.forgetPassword,
)
router.post(
  '/reset-password',
  validateRequest(AuthValidations.resetPasswordZodSchema),
  CustomAuthController.resetPassword,
)

router.post(
  '/resend-otp',
  validateRequest(AuthValidations.resendOtpZodSchema),
  CustomAuthController.resendOtp,
)

router.post(
  '/change-password',
  auth(USER_ROLES.ADMIN, USER_ROLES.EMPLOYEES, USER_ROLES.COMPANY, USER_ROLES.SUPER_ADMIN),
  validateRequest(AuthValidations.changePasswordZodSchema),
  CustomAuthController.changePassword,
)

router.delete(
  '/delete-account',
  auth(USER_ROLES.ADMIN, USER_ROLES.EMPLOYEES, USER_ROLES.COMPANY, USER_ROLES.SUPER_ADMIN),
  validateRequest(AuthValidations.deleteAccount),
  CustomAuthController.deleteAccount,
)
// Public account deletion for the web page stores link to (Google Play
// requires one). Rate limited: it checks passwords.
router.post(
  '/delete-account/public',
  rateLimitMiddleware(10, 15 * 60 * 1000, 'delete-account:public'),
  validateRequest(AuthValidations.deleteAccountPublicZodSchema),
  CustomAuthController.deleteAccountWithCredentials,
)
router.post('/refresh-token', validateRequest(AuthValidations.refreshTokenZodSchema), CustomAuthController.getRefreshToken)

router.post('/social-login', validateRequest(AuthValidations.socialLoginZodSchema), CustomAuthController.socialLogin)

export const AuthRoutes = router
