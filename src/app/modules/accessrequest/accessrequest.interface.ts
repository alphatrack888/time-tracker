import { Model, Types } from 'mongoose'
import { AccessRequestStatus } from './accessrequest.constants'

export type IAccessRequest = {
  _id: Types.ObjectId
  company: Types.ObjectId
  /** Requester's email, lowercased + trimmed. Becomes the login on approval. */
  email: string
  /**
   * Copy of `email` while the request is unverified/pending/processing,
   * unset once it closes. A unique sparse index on it guarantees at most one
   * open request per email across all companies, even under concurrent
   * submissions.
   */
  activeEmail?: string
  name: string
  phone: string
  designation?: string
  message?: string
  status: AccessRequestStatus
  otpHash?: string
  otpExpiresAt?: Date
  otpAttempts: number
  otpSentAt?: Date
  /** When the requester verified their email (the request reached the company). */
  submittedAt?: Date
  decidedBy?: Types.ObjectId
  decidedAt?: Date
  rejectionReason?: string
  closedReason?: string
  createdUser?: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

export type AccessRequestModel = Model<IAccessRequest>

export type IAccessRequestBlock = {
  _id: Types.ObjectId
  company: Types.ObjectId
  email: string
  reason?: string
  blockedBy: Types.ObjectId
  sourceRequest?: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

export type AccessRequestBlockModel = Model<IAccessRequestBlock>

export type ISubmitAccessRequest = {
  companyEmail: string
  name: string
  email: string
  phone: string
  designation?: string
  message?: string
}

export type IApproveAccessRequest = {
  name?: string
  phone?: string
  designation?: string
  address?: string
  password: string
}

export type IRejectAccessRequest = {
  reason?: string
  block?: boolean
}
