import { z } from "zod";
import { IsActive, Role } from "./user.interface";

// ----------------- Create User Schema -----------------
export const createUserZodSchema = z.object({
  name: z
    .string()
    .min(2, { message: "Name must be at least 2 characters long." })
    .max(50, { message: "Name cannot exceed 50 characters." })
    .refine((val) => typeof val === "string", {
      message: "Name must be string",
    }),
  email: z
    .string()
    .min(5, { message: "Email must be at least 5 characters long." })
    .max(100, { message: "Email cannot exceed 100 characters." })
    .email({ message: "Invalid email address format." })
    .refine((val) => typeof val === "string", {
      message: "Email must be string",
    }),
  password: z
    .string()
    .min(8, { message: "Password must be at least 8 characters long." })
    .regex(/^(?=.*[A-Z])/, {
      message: "Password must contain at least 1 uppercase letter.",
    })
    .regex(/^(?=.*[!@#$%^&*])/, {
      message: "Password must contain at least 1 special character.",
    })
    .regex(/^(?=.*\d)/, {
      message: "Password must contain at least 1 number.",
    })
    .refine((val) => typeof val === "string", {
      message: "Password must be string",
    }),
  phone: z
    .string()
    .regex(/^(?:\+8801\d{9}|01\d{9})$/, {
      message:
        "Phone number must be valid for Bangladesh. Format: +8801XXXXXXXXX or 01XXXXXXXXX",
    })
    .optional(),
  defaultAddress: z
    .string()
    .max(200, { message: "Address cannot exceed 200 characters." })
    .optional()
    .refine((val) => !val || typeof val === "string", {
      message: "Address must be string",
    }),
});


export const createSenderReceiverZodSchema = createUserZodSchema.extend({
  role: z
    .enum([Role.CUSTOMER, Role.SENDER, Role.RECEIVER] as [string, ...string[]])
    .optional(),
});

export const createAdminZodSchema = createUserZodSchema.extend({
  role: z.enum([Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER] as [
    string,
    ...string[],
  ]),
  branch: z.string().min(2).max(60).optional(),
});

export const createDeliveryPersonnelZodSchema = createUserZodSchema.extend({
  role: z.enum([Role.DELIVERY_PERSONNEL] as [string]),
  branch: z.string().min(2).max(60).optional(),
});
// ----------------- Update User Schema -----------------
export const updateUserZodSchema = z.object({
  name: z
    .string()
    .min(2, { message: "Name must be at least 2 characters long." })
    .max(50, { message: "Name cannot exceed 50 characters." })
    .optional()
    .refine((val) => !val || typeof val === "string", {
      message: "Name must be string",
    }),
  phone: z
    .string()
    .regex(/^(?:\+8801\d{9}|01\d{9})$/, {
      message:
        "Phone number must be valid for Bangladesh. Format: +8801XXXXXXXXX or 01XXXXXXXXX",
    })
    .optional(),
  role: z.enum(Object.values(Role) as [string]).optional(),
  branch: z.string().min(2).max(60).optional(),
  isActive: z.enum(Object.values(IsActive) as [string]).optional(),
  isDeleted: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  defaultAddress: z
    .string()
    .max(200, { message: "Address cannot exceed 200 characters." })
    .optional()
    .refine((val) => !val || typeof val === "string", {
      message: "Address must be string",
    }),
});

export const updateUserBlockedStatusSchema = z.object({
  isActive: z.enum(Object.values(IsActive) as [string]),
});

export const addSavedAddressZodSchema = z.object({
  label: z.string().min(1, "Label is required").max(40),
  address: z.string().min(3, "Address is required").max(250),
  district: z.string().max(60).optional(),
  city: z.string().max(60).optional(),
  area: z.string().max(60).optional(),
  postalCode: z.string().max(20).optional(),
  contactName: z.string().max(80).optional(),
  contactPhone: z.string().max(20).optional(),
  isDefault: z.boolean().optional(),
});