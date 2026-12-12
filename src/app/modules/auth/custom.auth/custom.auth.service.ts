import { StatusCodes } from 'http-status-codes'
import { User } from '../../user/user.model'
import { AuthHelper } from '../auth.helper'
import ApiError from '../../../../errors/ApiError'
import { USER_ROLES, USER_STATUS } from '../../../../enum/user'
import config from '../../../../config'
import { Token } from '../../token/token.model'
import { IAuthResponse, IResetPassword } from '../auth.interface'
import { emailTemplate } from '../../../../shared/emailTemplate'
import cryptoToken, { generateOtp } from '../../../../utils/crypto'
import bcrypt from 'bcrypt'
import { ILoginData } from '../../../../interfaces/auth'
import {
  AuthCommonServices,
  authResponse,
  EMPLOYEE_LOGIN_CONTEXT,
  COMPANY_LOGIN_CONTEXT,
  LoginContext,
} from '../common'
import { jwtHelper } from '../../../../helpers/jwtHelper'
import { JwtPayload } from 'jsonwebtoken'
import { IUser } from '../../user/user.interface'
import { dispatchEmail, dispatchNotification } from '../../../../helpers/appEvents'
import { DeviceTokenServices } from '../../devicetoken/devicetoken.service'
import { DeviceToken } from '../../devicetoken/devicetoken.model'
import { logger } from '../../../../shared/logger'
import { closeRequestsForCreatedAccount } from '../../accessrequest/accessrequest.hooks'



const createUser = async (user:JwtPayload,payload: IUser) => {
  payload.email = payload.email?.toLowerCase().trim()
  const isUserExist = await User.findOne({
    email: payload.email,
    status: { $nin: [USER_STATUS.DELETED] },
  })

  if (isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      `An account with this email already exist, please login or try with another email.`,
    )
  }



  if(payload.role === USER_ROLES.COMPANY && user.role !== USER_ROLES.SUPER_ADMIN){
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Only super admin can create company account.')
  }else if(payload.role === USER_ROLES.EMPLOYEES && user.role !== USER_ROLES.COMPANY){
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Only company admin can create employee account.')  
  }else if(payload.role === USER_ROLES.ADMIN && user.role !== USER_ROLES.SUPER_ADMIN){
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Only super admin can create admin account.')
  }


  if(payload.role === USER_ROLES.EMPLOYEES) payload.company = user.authId

  // const otp = generateOtp()
  // const otpExpiresIn = new Date(Date.now() + 5 * 60 * 1000)

  const authentication = {
    email: payload.email,
    oneTimeCode: null,
    expiresAt: null,
    latestRequestAt: new Date(),
    authType: '',
  }

  //send email or sms with otp
  const createAccount = emailTemplate.sendUserCredentials({
    name: payload.name!,
    email: payload.email!.toLowerCase().trim(),
    password: payload.password,
  })


  const result = await User.create({
    ...payload,
    password: payload.password,
    authentication,
  })

  if(!result){
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Failed to create user.')
  }


  dispatchEmail(createAccount)

  // A pending access request for this email can no longer be approved.
  await closeRequestsForCreatedAccount(payload.email!)

  if (payload.role === USER_ROLES.EMPLOYEES) {
    const newEmployeeId = result._id.toString()
    dispatchNotification({
      from: user.authId,
      to: newEmployeeId,
      kind: 'employeeWelcome',
      data: { companyName: user.name },
      idempotencyKey: `userOnboarded:${newEmployeeId}:welcomeToEmployee`,
    })
    dispatchNotification({
      from: newEmployeeId,
      to: user.authId,
      kind: 'newEmployeeAddedConfirmation',
      data: { employeeName: payload.name || payload.email },
      idempotencyKey: `userOnboarded:${newEmployeeId}:confirmationToCompany`,
    })
  }

  return "Account created successfully."
}



const loginWithAllowedRoles = async (
  payload: ILoginData,
  loginContext: LoginContext,
): Promise<IAuthResponse> => {
  const { email, phone } = payload
  const query = email ? { email: email.toLowerCase().trim() } : { phone: phone }

  const isUserExist = await User.findOne({
    ...query,
    status: { $in: [USER_STATUS.ACTIVE, USER_STATUS.RESTRICTED] },
  })
    .select('+password +authentication')
    .lean()
  if (!isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      `No account found with this ${email ? 'email' : 'phone'}`,
    )
  }

  return AuthCommonServices.handleLoginLogic(payload, isUserExist, loginContext)
}

const employeeLogin = async (payload: ILoginData): Promise<IAuthResponse> =>
  loginWithAllowedRoles(payload, EMPLOYEE_LOGIN_CONTEXT)

const companyLogin = async (payload: ILoginData): Promise<IAuthResponse> =>
  loginWithAllowedRoles(payload, COMPANY_LOGIN_CONTEXT)

/** @deprecated Use employeeLogin; kept for phone-login clients. */
const customLogin = async (payload: ILoginData): Promise<IAuthResponse> =>
  employeeLogin(payload)


const adminLogin = async (payload: ILoginData):Promise<IAuthResponse> => {
  const { email, phone } = payload
  const query = email ? { email: email.trim().toLowerCase() } : { phone: phone }

  const isUserExist = await User.findOne({
    ...query
  })
    .select('+password +authentication')
    .lean()
  if (!isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      `No account found with this ${email ? 'email' : 'phone'}`,
    )
  }

  if (isUserExist.role !== USER_ROLES.SUPER_ADMIN) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'You are not authorized to login as admin',
    )
  }

  const isPasswordMatch = await AuthHelper.isPasswordMatched(
    payload.password,
    isUserExist.password as string,
  )
  if (!isPasswordMatch) {
    throw new ApiError(
      StatusCodes.UNAUTHORIZED,
      'Please try again with correct credentials.',
    )
  }
  
  //tokens 
  const tokens = AuthHelper.createToken(isUserExist._id, isUserExist.role, isUserExist.name!, isUserExist.email!)

  return authResponse(StatusCodes.OK, `Welcome back ${isUserExist.name}`, isUserExist.role, tokens.accessToken, tokens.refreshToken)
}


const forgetPassword = async (email?: string, phone?: string) => {
  const query = email ? { email: email.toLocaleLowerCase().trim() } : { phone: phone }
  const isUserExist = await User.findOne({
    ...query,
    status: { $in: [USER_STATUS.ACTIVE, USER_STATUS.RESTRICTED] },
  })

  if (!isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'No account found with this email or phone',
    )
  }

  const otp = generateOtp()



  if (phone) {
    // TODO: send OTP via SMS once a provider is chosen
  }

  const authentication ={
    email: isUserExist.email,
    resetPassword: true,
    oneTimeCode: otp,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    latestRequestAt: new Date(),
    requestCount: 1,
    authType: 'resetPassword',
  }
  
  await User.findByIdAndUpdate(
    isUserExist._id,
    {
      $set: { 'authentication': authentication },
    },
    { new: true },
  )
  

    // //send otp to user
  if (email) {
    const forgetPasswordEmailTemplate = emailTemplate.resetPassword({
      name: isUserExist.name as string,
      email: isUserExist.email as string,
      otp,
    })
    dispatchEmail(forgetPasswordEmailTemplate)


  }

  return "OTP sent successfully."
}

const resetPassword = async (resetToken: string, payload: IResetPassword) => {
  const { newPassword, confirmPassword } = payload
  if (newPassword !== confirmPassword) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Passwords do not match')
  }

  const isTokenExist = await Token.findOne({ token: resetToken }).lean()
  
  if (!isTokenExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "You don't have authorization to reset your password, please verify your account first.",
    )
  }

  const isUserExist = await User.findById(isTokenExist.user)
    .select('+authentication')
    .lean()


  if (!isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Something went wrong, please try again. or contact support.',
    )
  }

  const { authentication } = isUserExist
  if (!authentication?.resetPassword) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'You don\'t have permission to change the password. Please click again to "Forgot Password"',
    )
  }

  const isTokenValid = isTokenExist?.expireAt > new Date()
  if (!isTokenValid) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Your reset token has expired, please try again.',
    )
  }

  const hashPassword = await bcrypt.hash(
    newPassword,
    Number(config.bcrypt_salt_rounds),
  )
  const updatedUserData = {
    password: hashPassword,
    authentication: {
      resetPassword: false,
      otp: '',
      expiresAt: null,
      latestRequestAt: null,
      requestCount: 0,
      authType: '',
    },
  }

  await User.findByIdAndUpdate(
    isUserExist._id,
    { $set: updatedUserData },
    { new: true },
  )

  return { message: 'Password reset successfully' }
}

const verifyAccount = async (email:string, onetimeCode: string):Promise<IAuthResponse> => {
  //verify fo new user
  if (!onetimeCode) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'OTP is required.')
  }
  const isUserExist = await User.findOne({
    email: email.toLowerCase().trim(),
    status: { $nin: [USER_STATUS.DELETED] },
  }).select('+password +authentication')
  .lean()

  if(!isUserExist){
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      `No account found with this ${email}, please register first.`,
    )
  }

  const { authentication } = isUserExist

  //check the otp
  if (authentication?.oneTimeCode !== onetimeCode) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid OTP, please try again.')
  }

  const currentDate = new Date()
  if (authentication.expiresAt! < currentDate) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'OTP has expired, please try again.',
    )
  }


  //either newly created user or existing user
  if (!isUserExist.verified) {
    await User.findByIdAndUpdate(
      isUserExist._id,
      { $set: { verified: true } },
      { new: true },
    )

    const tokens = AuthHelper.createToken(isUserExist._id, isUserExist.role, isUserExist.name, isUserExist.email,undefined,isUserExist?.company?.toString())
   return authResponse(StatusCodes.OK, `Welcome ${isUserExist.name} to our platform.`, isUserExist.role, tokens.accessToken, tokens.refreshToken)
  }else{

    await User.findByIdAndUpdate(
      isUserExist._id,
      { $set: { authentication: { oneTimeCode: '', expiresAt: null, latestRequestAt: null, requestCount: 0, authType: '', resetPassword: true } } },
      { new: true },
    )

    const token = await Token.create({
      token: cryptoToken(),
      user: isUserExist._id,
      expireAt: new Date(Date.now() + 5 * 60 * 1000), // 15 minutes
    })

    if(!token){
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Something went wrong, please try again. or contact support.')
    }
    

    return authResponse(StatusCodes.OK, 'OTP verified successfully, please reset your password.', undefined,undefined,undefined, token.token)
  }

}

const getRefreshToken = async (token: string) => {
  try {
    const decodedToken = jwtHelper.verifyToken(
      token,
      config.jwt.jwt_refresh_secret as string,
    )

    const { authId, role } = decodedToken

    const tokens = AuthHelper.createToken(authId, role, decodedToken.name, decodedToken.email,undefined,decodedToken.company)

    return {
      accessToken: tokens.accessToken,
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'TokenExpiredError') {
      throw new ApiError(StatusCodes.UNAUTHORIZED, 'Refresh Token has expired')
    }
    throw new ApiError(StatusCodes.FORBIDDEN, 'Invalid Refresh Token')
  }
}

const socialLogin = async (appId: string, deviceToken: string):Promise<IAuthResponse> => {
  const isUserExist = await User.findOne({
    appId,
    status: { $in: [USER_STATUS.ACTIVE, USER_STATUS.RESTRICTED] },
  })
  if (isUserExist && isUserExist.role !== USER_ROLES.EMPLOYEES) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      EMPLOYEE_LOGIN_CONTEXT.wrongPortalMessage,
    )
  }
  if (!isUserExist) {
    const createdUser = await User.create({
      appId,
      status: USER_STATUS.ACTIVE,
    })
    if (!createdUser)
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Failed to create user.')

    await registerDeviceTokenSafely(createdUser._id.toString(), deviceToken)

    const tokens = AuthHelper.createToken(createdUser._id, createdUser.role, createdUser.name, createdUser.email)
    return authResponse(StatusCodes.OK, `Welcome ${createdUser.name} to our platform.`, createdUser.role, tokens.accessToken, tokens.refreshToken)
  } else {
    await registerDeviceTokenSafely(isUserExist._id.toString(), deviceToken)

    const tokens = AuthHelper.createToken(isUserExist._id, isUserExist.role, isUserExist.name, isUserExist.email)
    //send token to client
    return authResponse(StatusCodes.OK, `Welcome back ${isUserExist.name}`, isUserExist.role, tokens.accessToken, tokens.refreshToken)
  }
}

// Device push tokens now live in the DeviceToken collection (multi-device),
// not the deprecated single-token User.deviceToken field. Social login
// still requires a deviceToken in its payload (see auth.validation.ts), but
// registration failure must never fail the login itself.
const registerDeviceTokenSafely = async (userId: string, deviceToken?: string) => {
  if (!deviceToken) return
  try {
    await DeviceTokenServices.registerDeviceToken({ authId: userId }, { token: deviceToken })
  } catch (error) {
    logger.error('Failed to register device token at social login:', error)
  }
}

const resendOtpToPhoneOrEmail = async (
  authType: 'resetPassword' | 'createAccount',
  email?: string,
  phone?: string,
) => {
  const query = email ? { email: email } : { phone: phone }
  const isUserExist = await User.findOne({
    ...query,
    status: { $in: [USER_STATUS.ACTIVE, USER_STATUS.RESTRICTED] },
  }).select('+authentication')
  if (!isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      `No account found with this ${email ? 'email' : 'phone'}`,
    )
  }

  //check the request count
  const { authentication } = isUserExist
  if (authentication.requestCount! >= 5) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'You have exceeded the maximum number of requests. Please try again later.',
    )
  }
  const otp = generateOtp()
  const updatedAuthentication = {
    oneTimeCode: otp,
    latestRequestAt: new Date(),
    requestCount: authentication.requestCount! + 1,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000), // 5 minutes
  }

  //send otp to user
  if (email) {
    const forgetPasswordEmailTemplate = emailTemplate.resendOtp({
      email: isUserExist.email as string,
      name: isUserExist.name as string,
      otp,
      type:authType,
    })
  
    dispatchEmail(forgetPasswordEmailTemplate)



    await User.findByIdAndUpdate(
      isUserExist._id,
      {
        $set: { authentication: updatedAuthentication },
      },
      { new: true },
    )
  }

  if (phone) {
    // TODO: send OTP via SMS once a provider is chosen

    await User.findByIdAndUpdate(
      isUserExist._id,
      {
        $set: { authentication: updatedAuthentication },
      },
      { new: true },
    )
  }
}

/**
 * Real deletion, not deactivation (App Store 5.1.1(v), Google Play account
 * deletion policy). Shared by in-app deletion and the public web page.
 */
const eraseAccount = async (authId: string) => {
  // Personal data is
  // erased and the login can never work again. The row itself is kept,
  // anonymized, because the employer's records (time sessions, leave,
  // payroll) reference it and the company must keep those.
  const unusablePassword = await bcrypt.hash(cryptoToken(), Number(config.bcrypt_salt_rounds) || 10)
  await User.updateOne(
    { _id: authId },
    {
      $set: {
        status: USER_STATUS.DELETED,
        name: 'Deleted user',
        email: `deleted-${authId}@deleted.alphatrack.invalid`,
        password: unusablePassword,
        verified: false,
        authentication: {
          restrictionLeftAt: null,
          resetPassword: false,
          wrongLoginAttempts: 0,
          oneTimeCode: null,
          latestRequestAt: null,
          expiresAt: null,
          requestCount: 0,
          authType: null,
        },
      },
      $unset: {
        phone: 1,
        profile: 1,
        address: 1,
        designation: 1,
        location: 1,
        appId: 1,
        deviceToken: 1,
      },
    },
  )

  // A deleted account must stop receiving push on every device it signed in on.
  try {
    await DeviceToken.deleteMany({ user: authId })
  } catch (error) {
    logger.error('Failed to remove device tokens on account deletion:', error)
  }

}

const deleteAccount = async (user: JwtPayload, password:string) => {
  const { authId } = user
  const isUserExist = await User.findById(authId).select('+password')
  if (!isUserExist) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Failed to delete account. Please try again.')
  }



  if (isUserExist.status === USER_STATUS.DELETED) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Requested user is already deleted.',
    )
  }

  const isPasswordMatched = await bcrypt.compare(
    password,
    isUserExist.password,
  )

  if (!isPasswordMatched) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Please provide a valid password to delete your account.')
  }

  await eraseAccount(authId)

  return {
    status: StatusCodes.OK,
    message: 'Account deleted successfully.',
  }
}

/**
 * Public account deletion (web page linked from Google Play / App Store):
 * the person proves ownership with email + password instead of a session.
 * Only employee accounts; companies are deleted through support because
 * their employees and records depend on them.
 * Same message for unknown email and wrong password, so the page can't be
 * used to find out which emails have accounts.
 */
const deleteAccountWithCredentials = async (email: string, password: string) => {
  const invalid = new ApiError(
    StatusCodes.BAD_REQUEST,
    'Email or password is incorrect.',
    'DELETE_ACCOUNT_INVALID_CREDENTIALS',
  )
  const user = await User.findOne({
    email: email.toLowerCase().trim(),
    status: { $in: [USER_STATUS.ACTIVE, USER_STATUS.RESTRICTED] },
  }).select('+password')
  if (!user || !user.password) throw invalid

  const isPasswordMatched = await bcrypt.compare(password, user.password)
  if (!isPasswordMatched) throw invalid

  if (user.role !== USER_ROLES.EMPLOYEES) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'Company and admin accounts cannot be deleted here. Please contact AlphaTrack support.',
      'DELETE_ACCOUNT_NOT_EMPLOYEE',
    )
  }

  await eraseAccount(user._id.toString())
  return { message: 'Account deleted successfully.' }
}

const resendOtp = async (email:string, authType:'createAccount' | 'resetPassword') => {

  const isUserExist = await User.findOne({
    email: email.toLowerCase().trim(),
    status: { $in: [USER_STATUS.ACTIVE, USER_STATUS.RESTRICTED] },
  }).select('+authentication')
  if (!isUserExist) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      `No account found with this ${email}, please try again.`,
    )
  }

  const { authentication } = isUserExist

  const otp = generateOtp()
  const authenticationPayload = {
    oneTimeCode: otp,
    latestRequestAt: new Date(),
    requestCount: authentication.requestCount! + 1,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000), // 5 minutes
  }

  await User.findByIdAndUpdate(
    isUserExist._id,
    {
      $set: { authentication: authenticationPayload },
    },
    { new: true },
  )

  if (authenticationPayload.requestCount! >= 5) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'You have exceeded the maximum number of requests. Please try again later.',
    )
  }

  //send otp to user
  if (email) {
    const resendOtpTemplate = emailTemplate.resendOtp({
      email: email as string,
      name: isUserExist.name as string,
      otp,
      type: authType,
    })
    dispatchEmail(resendOtpTemplate)

  }

  

  return 'OTP sent successfully.'
}

const changePassword = async (
  user: JwtPayload,
  currentPassword: string,
  newPassword: string,
) => {
  // Find the user with password field
  const isUserExist = await User.findById(user.authId)
    .select('+password')
    .lean()

  if (!isUserExist) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'User not found')
  }

  // Check if current password matches
  const isPasswordMatch = await AuthHelper.isPasswordMatched(
    currentPassword,
    isUserExist.password as string,
  )

  if (!isPasswordMatch) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Current password is incorrect',
    )
  }

  // Hash the new password
  const hashedPassword = await bcrypt.hash(
    newPassword,
    Number(config.bcrypt_salt_rounds),
  )

  // Update the password
  await User.findByIdAndUpdate(
    user.authId,
    { password: hashedPassword },
    { new: true },
  )

  return { message: 'Password changed successfully' }
}

export const CustomAuthServices = {
  adminLogin,
  forgetPassword,
  resetPassword,
  verifyAccount,
  customLogin,
  employeeLogin,
  companyLogin,
  getRefreshToken,
  socialLogin,
  resendOtpToPhoneOrEmail,
  deleteAccount,
  deleteAccountWithCredentials,
  resendOtp,
  changePassword,
  createUser,
}
