import { Types } from "mongoose";

export enum Role {
  SUPER_ADMIN = "super_admin",
  ADMIN = "admin",
  BRANCH_MANAGER = "branch_manager",
  CUSTOMER = "customer",
  DELIVERY_PERSONNEL = "delivery_personnel",
  /** @deprecated Legacy alias preserved for backward-compatible migration */
  SENDER = "sender",
  /** @deprecated Legacy alias preserved for backward-compatible migration */
  RECEIVER = "receiver",
}

export const CUSTOMER_EQUIVALENT_ROLES: Role[] = [
  Role.CUSTOMER,
  Role.SENDER,
  Role.RECEIVER,
];

export const isCustomerRole = (role?: string): boolean =>
  Boolean(role && CUSTOMER_EQUIVALENT_ROLES.includes(role as Role));

export interface IAuthProvider {
  provider: "google" | "credentials";
  providerId: string;
}

export interface ISavedAddress {
  _id?: Types.ObjectId;
  label: string;
  address: string;
  zone: string;
  contactName?: string;
  contactPhone?: string;
  isDefault?: boolean;
}

export enum IsActive {
  ACTIVE = "active",
  INACTIVE = "inactive",
  BLOCKED = "blocked",
}

export interface IUser {
  _id?: Types.ObjectId;
  name: string;
  email: string;
  password?: string;
  phone?: string;
  picture?: string;
  defaultAddress?: string;
  branch?: string;
  savedAddresses?: ISavedAddress[];
  migratedFromRole?: string | null;
  isDeleted?: string;
  isActive?: IsActive;
  isVerified?: boolean;
  role: Role;
  auths: IAuthProvider[];
  createdAt?: Date;
}
