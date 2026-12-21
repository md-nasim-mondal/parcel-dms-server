import { Schema, model } from "mongoose";

export interface IOperationsConfig {
  key: string;
  baseFee: number;
  volumetricDivisor: number;
  fragileSurcharge: number;
  handleWithCareSurcharge: number;
  defaultSlotCapacity: number;
  maxDeliveryAttempts: number;
  serviceZones: string[];
  emailNotificationsEnabled: boolean;
  inAppNotificationsEnabled: boolean;
}

const operationsConfigSchema = new Schema<IOperationsConfig>(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    baseFee: { type: Number, default: 50, min: 0 },
    volumetricDivisor: { type: Number, default: 5000, min: 1000 },
    fragileSurcharge: { type: Number, default: 25, min: 0 },
    handleWithCareSurcharge: { type: Number, default: 20, min: 0 },
    defaultSlotCapacity: { type: Number, default: 20, min: 1 },
    maxDeliveryAttempts: { type: Number, default: 3, min: 1, max: 10 },
    serviceZones: {
      type: [String],
      default: ["Dhaka Metro", "Dhaka Suburbs", "Chattogram", "Sylhet", "Rajshahi", "Khulna"],
    },
    emailNotificationsEnabled: { type: Boolean, default: true },
    inAppNotificationsEnabled: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const OperationsConfig = model<IOperationsConfig>(
  "OperationsConfig",
  operationsConfigSchema
);
