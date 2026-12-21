import { z } from "zod";
import { ParcelStatus, ParcelType, ShippingType } from "./parcel.interface";
import { Types } from "mongoose";

// ----------------- Parcel Schema (Sender Only) -----------------
export const createParcelZodSchema = z
  .object({
    type: z.enum(Object.values(ParcelType) as [string]).optional(),
    shippingType: z.enum(Object.values(ShippingType) as [string]).optional(),

    weight: z.coerce
      .number()
      .min(0.1, { message: "Weight must be at least 0.1 kg" })
      .max(50, { message: "Weight cannot exceed 50 kg" }),

    dimensions: z
      .object({
        length: z.coerce.number().min(1).max(300),
        width: z.coerce.number().min(1).max(300),
        height: z.coerce.number().min(1).max(300),
      })
      .optional(),

    quantity: z.coerce.number().int().min(1).max(100).optional(),
    handleWithCare: z.boolean().optional(),
    pickupInstructions: z.string().max(300).optional(),
    deliveryInstructions: z.string().max(300).optional(),
    zone: z.string().max(100).optional(),
    pickupSlotId: z
      .string()
      .refine((val) => Types.ObjectId.isValid(val), {
        message: "Invalid pickup slot id",
      })
      .optional(),

    couponCode: z
      .string()
      .max(20, { message: "Coupon code cannot exceed 20 characters" })
      .optional(),

    receiverEmail: z
      .string()
      .email({ message: "Invalid email address format." })
      .max(100)
      .optional()
      .or(z.literal("")),

    receiverName: z.string().min(2).max(100).optional(),
    receiverPhone: z
      .string()
      .regex(/^(?:\+8801\d{9}|01\d{9})$/, {
        message: "Phone must be +8801XXXXXXXXX or 01XXXXXXXXX",
      })
      .optional(),

    pickupAddress: z
      .string()
      .max(300, { message: "Pickup address cannot exceed 300 characters" })
      .optional(),

    deliveryAddress: z
      .string()
      .max(300, { message: "Delivery address cannot exceed 300 characters" })
      .optional(),
  })
  .refine(
    (data) =>
      Boolean(data.receiverEmail) ||
      (Boolean(data.receiverName) && Boolean(data.receiverPhone)),
    {
      message:
        "Provide either receiver email or receiver name and phone number.",
      path: ["receiverName"],
    }
  );

// ----------------- Parcel Schema (Admin Create) -----------------
export const createParcelByAdminZodSchema = createParcelZodSchema.safeExtend({
  senderEmail: z
    .string()
    .min(5, { message: "Email must be at least 5 characters long." })
    .max(100, { message: "Email cannot exceed 100 characters." })
    .email({ message: "Invalid email address format." })
    .refine((val) => typeof val === "string", {
      message: "Email must be string",
    }),
});

// ----------------- Status Log Schema -----------------
const StatusLogSchema = z.object({
  status: z.enum(Object.values(ParcelStatus) as [string], {
    message: "Invalid status value",
  }),
  location: z.string().max(200).optional(),
  note: z.string().max(500).optional(),
  updatedBy: z
    .string()
    .refine((val) => Types.ObjectId.isValid(val), {
      message: "Invalid user id",
    })
    .optional(),
});

// ----------------- Parcel Update Schema (Admin) -----------------
export const updateParcelSchemaAdmin = z.object({
  trackingId: z.string().optional(),
  type: z
    .enum(Object.values(ParcelType) as [string], { message: "Invalid type" })
    .optional(),
  shippingType: z
    .enum(Object.values(ShippingType) as [string], {
      message: "Invalid shipping type",
    })
    .optional(),
  weight: z.number().optional(),
  weightUnit: z.string().optional(),
  fee: z.number().optional(),
  couponCode: z.string().nullable().optional(),
  estimatedDelivery: z.date().nullable().optional(),
  currentStatus: z
    .enum(Object.values(ParcelStatus) as [string], {
      message: "Invalid status",
    })
    .optional(),
  currentLocation: z.string().nullable().optional(),
  isPaid: z.boolean().optional(),
  isBlocked: z.boolean().optional(),
  sender: z
    .string()
    .refine((val) => Types.ObjectId.isValid(val), {
      message: "Invalid sender id",
    })
    .optional(),
  receiver: z
    .string()
    .refine((val) => Types.ObjectId.isValid(val), {
      message: "Invalid receiver id",
    })
    .optional(),
  pickupAddress: z.string().optional(),
  deliveryAddress: z.string().optional(),
  deliveryPersonnel: z
    .array(
      z
        .string()
        .refine((val) => Types.ObjectId.isValid(val), {
          message: "Invalid personnel id",
        })
    )
    .optional(),
  statusLog: z.array(StatusLogSchema).optional(),
  deliveredAt: z.date().nullable().optional(),
  cancelledAt: z.date().nullable().optional(),
});

// ----------------- Update Status Schema (Personnel) -----------------
export const updateStatusPersonnelSchema = z.object({
  currentStatus: z
    .enum(Object.values(ParcelStatus) as [string], {
      message: "Invalid status",
    })
    .optional(),
  currentLocation: z.string().nullable().optional(),
  deliveryPersonnelId: z
    .string()
    .refine((val) => Types.ObjectId.isValid(val), {
      message: "Invalid personnel id",
    })
    .optional(),
});

// ----------------- Update Blocked Status Schema -----------------
export const updateBlockedStatusSchema = z.object({
  isBlocked: z.boolean().refine((val) => typeof val === "boolean", {
    message: "isBlocked must be true or false",
  }),
  reason: z.string().optional(),
});
