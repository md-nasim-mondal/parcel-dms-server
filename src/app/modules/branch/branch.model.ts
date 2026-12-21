import { Schema, Types, model } from "mongoose";

export interface IBranch {
  _id?: Types.ObjectId;
  name: string;
  code: string;
  zone: string;
  address: string;
  phone?: string;
  manager?: Types.ObjectId | null;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const branchSchema = new Schema<IBranch>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    zone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    manager: { type: Schema.Types.ObjectId, ref: "User", default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

export const Branch = model<IBranch>("Branch", branchSchema);
