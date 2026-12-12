import { Request, Response } from 'express'
import catchAsync from '../../../../shared/catchAsync'
import { CustomAuthServices } from './custom.auth.service'
import sendResponse from '../../../../shared/sendResponse'
import { StatusCodes } from 'http-status-codes'

const sendLoginResponse = (
  res: Response,
  result: Awaited<ReturnType<typeof CustomAuthServices.employeeLogin>>,
) => {
  const { status, message, accessToken, refreshToken, role } = result
  sendResponse(res, {
    statusCode: status,
    success: true,
    message: message,
    data: { accessToken, refreshToken, role },
  })
}

const employeeLogin = catchAsync(async (req: Request, res: Response) => {
  const { ...loginData } = req.body
  const result = await CustomAuthServices.employeeLogin(loginData)
  sendLoginResponse(res, result)
})

const companyLogin = catchAsync(async (req: Request, res: Response) => {
  const { ...loginData } = req.body
  const result = await CustomAuthServices.companyLogin(loginData)
  sendLoginResponse(res, result)
})

const customLogin = catchAsync(async (req: Request, res: Response) => {
  const { ...loginData } = req.body
  const result = await CustomAuthServices.customLogin(loginData)
  sendLoginResponse(res, result)
})

const adminLogin = catchAsync(async (req: Request, res: Response) => {
  const { ...loginData } = req.body

  const result = await CustomAuthServices.adminLogin(loginData)
  const {status, message, accessToken, refreshToken, role} = result

  sendResponse(res, {
    statusCode: status,
    success: true,
    message: message,
    data: {accessToken, refreshToken, role},
  })
})

const forgetPassword = catchAsync(async (req: Request, res: Response) => {
  const { email, phone } = req.body
  const result = await CustomAuthServices.forgetPassword(email.toLowerCase().trim(), phone)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: `An OTP has been sent to your ${email || phone}. Please verify your email.`,
    data: result,
  })
})

const resetPassword = catchAsync(async (req: Request, res: Response) => {
  const token = req.headers.authorization
  const { ...resetData } = req.body
  const result = await CustomAuthServices.resetPassword(token!, resetData)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Password reset successfully, please login now.',
    data: result,
  })
})

const verifyAccount = catchAsync(async (req: Request, res: Response) => {
  const { oneTimeCode, email } = req.body

  const result = await CustomAuthServices.verifyAccount(email, oneTimeCode)
  const {status, message, accessToken, refreshToken, role, token} = result
  sendResponse(res, {
    statusCode: status,
    success: true,
    message: message,
    data: {accessToken, refreshToken, role, token},
  })
})

const getRefreshToken = catchAsync(async (req: Request, res: Response) => {
  const { refreshToken } = req.body
  const result = await CustomAuthServices.getRefreshToken(refreshToken)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Token refreshed successfully',
    data: result,
  })
})

const resendOtp = catchAsync(async (req: Request, res: Response) => {
  const { email, phone, authType } = req.body
  await CustomAuthServices.resendOtp(email, authType)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: `An OTP has been sent to your ${email || phone}. Please verify your email.`,
  })
})

const changePassword = catchAsync(async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body
  const result = await CustomAuthServices.changePassword(
    req.user!,
    currentPassword,
    newPassword,
  )
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Password changed successfully',
    data: result,
  })
})

const createUser = catchAsync(async (req: Request, res: Response) => {
  
  const {images, ...rest} = req.body
  if(images && images.length > 0){
    rest.profile = images[0]
  }
  const result = await CustomAuthServices.createUser(req.user!,rest)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'User created successfully',
    data: result,
  })
})
const deleteAccount = catchAsync(async (req: Request, res: Response) => {
  const user = req.user
  const {password} = req.body
  const result = await CustomAuthServices.deleteAccount(user!, password)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Account deleted successfully',
    data: result,
  })
})

const deleteAccountWithCredentials = catchAsync(async (req: Request, res: Response) => {
  const { email, password } = req.body
  const result = await CustomAuthServices.deleteAccountWithCredentials(email, password)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Account deleted successfully',
    data: result,
  })
})

const socialLogin = catchAsync(async (req: Request, res: Response) => {
  const { appId, deviceToken } = req.body
  const result = await CustomAuthServices.socialLogin(appId, deviceToken)
  const {status, message, accessToken, refreshToken, role} = result
  sendResponse(res, {
    statusCode: status,
    success: true,
    message: message,
    data: {accessToken, refreshToken, role},
  })
})
export const CustomAuthController = {
  forgetPassword,
  resetPassword,
  verifyAccount,
  customLogin,
  employeeLogin,
  companyLogin,
  getRefreshToken,
  resendOtp,
  changePassword,
  createUser,
  deleteAccount,
  deleteAccountWithCredentials,
  adminLogin,
  socialLogin
}
