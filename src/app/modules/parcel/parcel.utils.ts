import { Types } from "mongoose";
import { IDimensions, ParcelStatus, ParcelType, ShippingType } from "./parcel.interface";
import { Parcel } from "./parcel.model";

export const calculateVolumetricWeight = (dimensions?: IDimensions): number => {
  if (!dimensions) return 0;
  const { length, width, height } = dimensions;
  if (!length || !width || !height) return 0;
  return Number(((length * width * height) / 5000).toFixed(2));
};

export interface FeeBreakdown {
  baseFee: number;
  weightCharge: number;
  typeSurcharge: number;
  shippingSurcharge: number;
  handlingSurcharge: number;
  quantityMultiplier: number;
  billableWeight: number;
  subtotal: number;
  totalFee: number;
}

export const calculateParcelFeeBreakdown = (
  weight: number,
  type?: string,
  shippingType?: string,
  options?: {
    dimensions?: IDimensions;
    quantity?: number;
    handleWithCare?: boolean;
    zone?: string;
  }
): FeeBreakdown => {
  const baseFee = 50;
  const volumetricWeight = calculateVolumetricWeight(options?.dimensions);
  const billableWeight = Math.max(weight, volumetricWeight);

  // Weight-based calculation (BDT)
  let weightCharge = 0;
  if (billableWeight <= 0.5) {
    weightCharge = 50;
  } else if (billableWeight <= 1) {
    weightCharge = 100;
  } else if (billableWeight <= 2) {
    weightCharge = 150;
  } else if (billableWeight <= 5) {
    weightCharge = 250;
  } else if (billableWeight <= 10) {
    weightCharge = 400;
  } else if (billableWeight <= 50) {
    weightCharge = 400 + Math.ceil(billableWeight - 10) * 35;
  } else {
    throw new Error("Billable weight exceeds maximum limit of 50kg");
  }

  const typeSurchargeMap: Record<ParcelType, number> = {
    [ParcelType.FRAGILE]: 25,
    [ParcelType.ELECTRONICS]: 40,
    [ParcelType.DOCUMENT]: 0,
    [ParcelType.PACKAGE]: 10,
  };
  const typeSurcharge = type ? typeSurchargeMap[type as ParcelType] || 0 : 0;

  const shippingSurchargeMap: Record<ShippingType, number> = {
    [ShippingType.STANDARD]: 0,
    [ShippingType.EXPRESS]: 50,
    [ShippingType.SAME_DAY]: 100,
    [ShippingType.OVERNIGHT]: 75,
  };
  const shippingSurcharge = shippingType
    ? shippingSurchargeMap[shippingType as ShippingType] || 0
    : 0;

  const handlingSurcharge = options?.handleWithCare ? 20 : 0;
  const zoneSurcharge =
    options?.zone && options.zone !== "Dhaka Metro" ? 40 : 0;
  const quantity = Math.max(options?.quantity || 1, 1);

  const unitFee =
    baseFee +
    weightCharge +
    typeSurcharge +
    shippingSurcharge +
    handlingSurcharge +
    zoneSurcharge;

  // Additional items after the first add 30% of unit base+weight
  const extraUnitsFee =
    quantity > 1 ? Math.round((quantity - 1) * unitFee * 0.3) : 0;
  const subtotal = Math.round(unitFee + extraUnitsFee);

  return {
    baseFee,
    weightCharge,
    typeSurcharge,
    shippingSurcharge: shippingSurcharge + zoneSurcharge,
    handlingSurcharge,
    quantityMultiplier: quantity,
    billableWeight,
    subtotal,
    totalFee: subtotal,
  };
};

export const calculateParcelFee = (
  weight: number,
  type?: string,
  shippingType?: string,
  options?: {
    dimensions?: IDimensions;
    quantity?: number;
    handleWithCare?: boolean;
    zone?: string;
  }
): number => {
  return calculateParcelFeeBreakdown(weight, type, shippingType, options)
    .totalFee;
};

export const expectedDeliveryDate = (shippingType: string): Date => {
  const today = new Date();
  const estimatedDelivery = new Date(today);

  switch (shippingType) {
    case ShippingType.STANDARD:
      estimatedDelivery.setDate(today.getDate() + 5);
      break;
    case ShippingType.EXPRESS:
      estimatedDelivery.setDate(today.getDate() + 2);
      break;
    case ShippingType.SAME_DAY:
      estimatedDelivery.setHours(today.getHours() + 6);
      break;
    case ShippingType.OVERNIGHT:
      estimatedDelivery.setDate(today.getDate() + 1);
      break;
    default:
      throw new Error("Invalid shipping type");
  }

  return estimatedDelivery;
};

// Centralized Status Transition Policy
export const StatusTransitions: Record<ParcelStatus, ParcelStatus[]> = {
  [ParcelStatus.REQUESTED]: [
    ParcelStatus.APPROVED,
    ParcelStatus.PICKUP_ASSIGNED,
    ParcelStatus.CANCELLED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.APPROVED]: [
    ParcelStatus.PICKUP_ASSIGNED,
    ParcelStatus.PICKED,
    ParcelStatus.CANCELLED,
    ParcelStatus.FLAGGED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.PICKUP_ASSIGNED]: [
    ParcelStatus.PICKED,
    ParcelStatus.RESCHEDULED,
    ParcelStatus.DELIVERY_FAILED,
    ParcelStatus.CANCELLED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.PICKED]: [
    ParcelStatus.AT_HUB,
    ParcelStatus.DISPATCHED,
    ParcelStatus.RETURN_REQUESTED,
    ParcelStatus.RETURNED,
    ParcelStatus.FLAGGED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.AT_HUB]: [
    ParcelStatus.DISPATCHED,
    ParcelStatus.IN_TRANSIT,
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.RETURN_REQUESTED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.DISPATCHED]: [
    ParcelStatus.IN_TRANSIT,
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.RETURN_REQUESTED,
    ParcelStatus.RETURNED,
    ParcelStatus.FLAGGED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.IN_TRANSIT]: [
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.DELIVERED,
    ParcelStatus.DELIVERY_FAILED,
    ParcelStatus.RETURN_REQUESTED,
    ParcelStatus.RETURNED,
    ParcelStatus.RESCHEDULED,
    ParcelStatus.FLAGGED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.OUT_FOR_DELIVERY]: [
    ParcelStatus.DELIVERED,
    ParcelStatus.DELIVERY_FAILED,
    ParcelStatus.RESCHEDULED,
    ParcelStatus.RETURN_REQUESTED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.DELIVERY_FAILED]: [
    ParcelStatus.RESCHEDULED,
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.RETURN_REQUESTED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.RESCHEDULED]: [
    ParcelStatus.PICKUP_ASSIGNED,
    ParcelStatus.IN_TRANSIT,
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.DELIVERED,
    ParcelStatus.CANCELLED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.DELIVERED]: [],
  [ParcelStatus.CANCELLED]: [ParcelStatus.REQUESTED],
  [ParcelStatus.RETURN_REQUESTED]: [
    ParcelStatus.RETURNED,
    ParcelStatus.IN_TRANSIT,
  ],
  [ParcelStatus.RETURNED]: [ParcelStatus.REQUESTED],
  [ParcelStatus.FLAGGED]: [
    ParcelStatus.BLOCKED,
    ParcelStatus.APPROVED,
    ParcelStatus.CANCELLED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.BLOCKED]: [
    ParcelStatus.APPROVED,
    ParcelStatus.CANCELLED,
    ParcelStatus.ON_Hold,
  ],
  [ParcelStatus.ON_Hold]: [
    ParcelStatus.APPROVED,
    ParcelStatus.PICKUP_ASSIGNED,
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.CANCELLED,
    ParcelStatus.RESCHEDULED,
    ParcelStatus.RETURN_REQUESTED,
  ],
};

export const isValidStatusTransition = (
  currentStatus: ParcelStatus,
  newStatus: ParcelStatus
): boolean => {
  return StatusTransitions[currentStatus]?.includes(newStatus) ?? false;
};

export const getAllParcelStatuses = (): ParcelStatus[] => {
  return Object.values(ParcelStatus);
};

/**
 * Safely link guest-receiver parcels to a newly verified user account.
 * Only matches verified contact channels (email is verified by OTP/OAuth;
 * phone matching is disabled unless `isPhoneVerified: true` is explicitly passed)
 * so an attacker cannot claim another user's parcel by supplying their phone.
 */
export const claimGuestParcelsForUser = async (
  userId: string | Types.ObjectId,
  email?: string,
  phone?: string,
  options?: { isEmailVerified?: boolean; isPhoneVerified?: boolean }
): Promise<number> => {
  const isEmailVerified = options?.isEmailVerified ?? true;
  const isPhoneVerified = options?.isPhoneVerified ?? false;

  const orConditions: Record<string, unknown>[] = [];
  if (isEmailVerified && email && email.trim()) {
    orConditions.push({ "receiverInfo.email": email.trim().toLowerCase() });
  }
  if (isPhoneVerified && phone && phone.trim()) {
    orConditions.push({ "receiverInfo.phone": phone.trim() });
  }
  if (orConditions.length === 0) return 0;

  const result = await Parcel.updateMany(
    {
      receiver: null,
      $or: orConditions,
    },
    {
      $set: { receiver: userId },
    }
  );
  return result.modifiedCount ?? 0;
};
