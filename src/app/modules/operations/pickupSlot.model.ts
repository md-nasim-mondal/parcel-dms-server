import { Schema, model } from "mongoose";

export interface IPickupSlot {
  date: string; // YYYY-MM-DD
  window: string; // e.g. "09:00-12:00"
  zone: string;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
}

const pickupSlotSchema = new Schema<IPickupSlot>(
  {
    date: { type: String, required: true, index: true },
    window: { type: String, required: true },
    zone: { type: String, required: true, default: "Dhaka Metro" },
    capacity: { type: Number, required: true, min: 1, default: 20 },
    bookedCount: { type: Number, required: true, min: 0, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

pickupSlotSchema.index({ date: 1, window: 1, zone: 1 }, { unique: true });

export const PickupSlot = model<IPickupSlot>("PickupSlot", pickupSlotSchema);
