import { Schema, model } from 'mongoose'
import {
  AccessRequestBlockModel,
  AccessRequestModel,
  IAccessRequest,
  IAccessRequestBlock,
} from './accessrequest.interface'
import { ACCESS_REQUEST_STATUS, ACCESS_REQUEST_STATUSES } from './accessrequest.constants'

const accessRequestSchema = new Schema<IAccessRequest, AccessRequestModel>(
  {
    company: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    // See IAccessRequest.activeEmail: one open request per email, enforced
    // by the database rather than a check-then-insert.
    activeEmail: { type: String, unique: true, sparse: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    designation: { type: String, trim: true },
    message: { type: String, trim: true },
    status: {
      type: String,
      enum: ACCESS_REQUEST_STATUSES,
      default: ACCESS_REQUEST_STATUS.UNVERIFIED,
    },
    otpHash: { type: String, select: false },
    otpExpiresAt: { type: Date, select: false },
    otpAttempts: { type: Number, default: 0, select: false },
    otpSentAt: { type: Date, select: false },
    submittedAt: { type: Date },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
    closedReason: { type: String },
    createdUser: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

accessRequestSchema.index({ company: 1, status: 1, submittedAt: -1 })
accessRequestSchema.index({ status: 1, submittedAt: 1 })
accessRequestSchema.index({ email: 1, status: 1 })

export const AccessRequest = model<IAccessRequest, AccessRequestModel>(
  'AccessRequest',
  accessRequestSchema,
)

const accessRequestBlockSchema = new Schema<IAccessRequestBlock, AccessRequestBlockModel>(
  {
    company: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    reason: { type: String, trim: true },
    blockedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sourceRequest: { type: Schema.Types.ObjectId, ref: 'AccessRequest' },
  },
  { timestamps: true },
)

// A block applies to one company only; the same email may still request
// access to other companies.
accessRequestBlockSchema.index({ company: 1, email: 1 }, { unique: true })

export const AccessRequestBlock = model<IAccessRequestBlock, AccessRequestBlockModel>(
  'AccessRequestBlock',
  accessRequestBlockSchema,
)
