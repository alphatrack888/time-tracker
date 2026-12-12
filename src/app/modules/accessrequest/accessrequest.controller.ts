import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import catchAsync from '../../../shared/catchAsync'
import sendResponse from '../../../shared/sendResponse'
import { AccessRequestServices } from './accessrequest.service'

const submitRequest = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.submitRequest(req.body)
  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: 'We sent a verification code to your email.',
    data: result,
  })
})

const verifyRequest = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.verifyRequest(req.body)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Your request has been sent to the company.',
    data: result,
  })
})

const resendOtp = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.resendOtp(req.body)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'We sent a new verification code to your email.',
    data: result,
  })
})

const listRequests = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.listRequests(req.user!, req.query as Record<string, string>)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Access requests retrieved successfully',
    meta: result.meta,
    data: result.data,
  })
})

const getPendingCount = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.getPendingCount(req.user!)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Pending access request count retrieved successfully',
    data: result,
  })
})

const approveRequest = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.approveRequest(req.user!, req.params.id, req.body)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Request approved. The employee account has been created.',
    data: result,
  })
})

const rejectRequest = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.rejectRequest(req.user!, req.params.id, req.body)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: result.blocked ? 'Request rejected and email blocked.' : 'Request rejected.',
    data: result,
  })
})

const blockEmail = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.blockEmail(req.user!, req.body)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Email blocked.',
    data: result,
  })
})

const listBlocks = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.listBlocks(req.user!, req.query as Record<string, string>)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Blocked emails retrieved successfully',
    meta: result.meta,
    data: result.data,
  })
})

const unblock = catchAsync(async (req: Request, res: Response) => {
  const result = await AccessRequestServices.unblock(req.user!, req.params.id)
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Email unblocked.',
    data: result,
  })
})

export const AccessRequestController = {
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
