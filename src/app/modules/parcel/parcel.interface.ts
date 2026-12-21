import { Types } from "mongoose";

export enum ParcelStatus {
  REQUESTED = "requested",
  APPROVED = "approved",
  PICKUP_ASSIGNED = "pickup_assigned",
  PICKED = "picked",
  AT_HUB = "at_hub",
  DISPATCHED = "dispatched",
  IN_TRANSIT = "in-transit",
  OUT_FOR_DELIVERY = "out_for_delivery",
  RESCHEDULED = "rescheduled",
  DELIVERY_FAILED = "delivery_failed",
  DELIVERED = "delivered",
  RETURN_REQUESTED = "return_requested",
  RETURNED = "returned",
  CANCELLED = "cancelled",
  BLOCKED = "blocked",
  FLAGGED = "flagged",
  ON_Hold = "on-hold",
}

export enum FailureReason {
  RECIPIENT_UNAVAILABLE = "recipient_unavailable",
  RECIPIENT_REFUSED = "recipient_refused",
  INCORRECT_ADDRESS = "incorrect_address",
  RECIPIENT_UNREACHABLE = "recipient_unreachable",
  PARCEL_DAMAGED = "parcel_damaged",
  PICKUP_FAILED = "pickup_failed",
}

export enum ParcelType {
  DOCUMENT = "document",
  PACKAGE = "package",
  FRAGILE = "fragile",
  ELECTRONICS = "electronics",
}

export enum ShippingType {
  STANDARD = "standard",
  EXPRESS = "express",
  SAME_DAY = "same_day",
  OVERNIGHT = "overnight",
}

export interface IStatusLog {
  status: ParcelStatus;
  location?: string;
  note?: string;
  updatedBy?: Types.ObjectId;
  updatedAt?: Date;
}

export interface IReceiverInfo {
  name: string;
  phone: string;
  email?: string;
}

export interface IDimensions {
  length: number;
  width: number;
  height: number;
}

export interface IPickupSlotRef {
  slotId?: Types.ObjectId;
  date?: string;
  window?: string;
}

export interface IProofOfDelivery {
  method?: "otp" | "pod" | "otp_and_pod";
  photoUrl?: string;
  photoPublicId?: string;
  signatureText?: string;
  note?: string;
  verifiedBy?: Types.ObjectId;
  verifiedAt?: Date;
}

export interface IParcel {
  trackingId: string;
  type?: ParcelType;
  shippingType?: ShippingType;
  weight?: number;
  weightUnit?: string;
  dimensions?: IDimensions;
  quantity?: number;
  handleWithCare?: boolean;
  pickupInstructions?: string;
  deliveryInstructions?: string;
  zone?: string;
  fee?: number;
  couponCode?: string | null;
  estimatedDelivery?: Date | null;
  currentStatus: ParcelStatus;
  currentLocation?: string | null;
  isPaid?: boolean;
  isBlocked?: boolean;
  sender: Types.ObjectId;
  receiver?: Types.ObjectId | null;
  receiverInfo?: IReceiverInfo;
  pickupAddress?: string;
  deliveryAddress?: string;
  pickupSlot?: IPickupSlotRef;
  pickupPersonnel?: Types.ObjectId | null;
  deliveryPersonnel?: Types.ObjectId[];
  deliveryOtpHash?: string | null;
  deliveryOtpExpiresAt?: Date | null;
  deliveryOtpAttempts?: number;
  deliveryOtpSentAt?: Date | null;
  pod?: IProofOfDelivery | null;
  failureReason?: string | null;
  attemptCount?: number;
  returnReason?: string | null;
  returnedAt?: Date | null;
  statusLog?: IStatusLog[];
  deliveredAt?: Date | null;
  cancelledAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ICreateParcel {
  type?: ParcelType;
  shippingType?: ShippingType;
  weight: number;
  dimensions?: IDimensions;
  quantity?: number;
  handleWithCare?: boolean;
  pickupInstructions?: string;
  deliveryInstructions?: string;
  zone?: string;
  couponCode?: string;
  senderEmail?: string;
  receiverEmail?: string;
  receiverName?: string;
  receiverPhone?: string;
  pickupAddress?: string;
  deliveryAddress?: string;
  pickupSlotId?: string;
}
