import { Schema, model } from "mongoose";
import {
  IParcel,
  IStatusLog,
  ParcelStatus,
  ParcelType,
  ShippingType,
} from "./parcel.interface";

const statusLogSchema = new Schema<IStatusLog>(
  {
    status: {
      type: String,
      enum: Object.values(ParcelStatus),
      required: true,
    },
    location: {
      type: String,
      max: 200,
    },
    note: {
      type: String,
      max: 500,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
  },
  {
    _id: false,
    timestamps: true,
    versionKey: false,
  }
);

const parcelSchema = new Schema<IParcel>(
  {
    trackingId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    type: {
      type: String,
      enum: Object.values(ParcelType),
      default: ParcelType.PACKAGE,
    },
    shippingType: {
      type: String,
      enum: Object.values(ShippingType),
      default: ShippingType.STANDARD,
    },
    weight: {
      type: Number,
      min: 0.1,
      max: 50,
    },
    weightUnit: {
      type: String,
      default: "kg",
    },
    dimensions: {
      length: { type: Number, min: 1 },
      width: { type: Number, min: 1 },
      height: { type: Number, min: 1 },
    },
    quantity: {
      type: Number,
      min: 1,
      max: 100,
      default: 1,
    },
    handleWithCare: {
      type: Boolean,
      default: false,
    },
    pickupInstructions: {
      type: String,
      maxlength: 300,
    },
    deliveryInstructions: {
      type: String,
      maxlength: 300,
    },
    zone: {
      type: String,
      default: "Dhaka Metro",
    },
    fee: {
      type: Number,
      min: 50,
      default: 120,
      required: true,
    },
    couponCode: {
      type: String,
      max: 20,
      default: null,
    },
    estimatedDelivery: {
      type: Date,
      default: null,
    },
    currentStatus: {
      type: String,
      enum: Object.values(ParcelStatus),
      default: ParcelStatus.REQUESTED,
      required: true,
      index: true,
    },
    currentLocation: {
      type: String,
      max: 200,
      default: null,
    },
    isPaid: {
      type: Boolean,
      default: false,
    },
    isBlocked: {
      type: Boolean,
      default: false,
    },
    sender: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    receiver: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: false,
      default: null,
      index: true,
    },
    receiverInfo: {
      name: { type: String, trim: true },
      phone: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
    },
    pickupAddress: {
      type: String,
      required: true,
      minlength: 5,
      max: 500,
    },
    deliveryAddress: {
      type: String,
      required: true,
      minlength: 5,
      max: 500,
    },
    pickupSlot: {
      slotId: { type: Schema.Types.ObjectId, ref: "PickupSlot" },
      date: { type: String },
      window: { type: String },
    },
    pickupPersonnel: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    deliveryPersonnel: {
      type: [Schema.Types.ObjectId],
      ref: "User",
      default: [],
      index: true,
    },
    deliveryOtpHash: {
      type: String,
      select: false,
      default: null,
    },
    deliveryOtpExpiresAt: {
      type: Date,
      default: null,
    },
    deliveryOtpAttempts: {
      type: Number,
      default: 0,
    },
    deliveryOtpSentAt: {
      type: Date,
      default: null,
    },
    pod: {
      method: { type: String, enum: ["otp", "pod", "otp_and_pod"] },
      photoUrl: { type: String },
      photoPublicId: { type: String },
      signatureText: { type: String },
      note: { type: String },
      verifiedBy: { type: Schema.Types.ObjectId, ref: "User" },
      verifiedAt: { type: Date },
    },
    failureReason: {
      type: String,
      default: null,
    },
    attemptCount: {
      type: Number,
      default: 0,
    },
    returnReason: {
      type: String,
      default: null,
    },
    returnedAt: {
      type: Date,
      default: null,
    },
    statusLog: {
      type: [statusLogSchema],
      default: [],
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const Parcel = model<IParcel>("Parcel", parcelSchema);
