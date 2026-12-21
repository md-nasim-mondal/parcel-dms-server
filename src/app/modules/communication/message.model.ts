import { Schema, model, Types } from "mongoose";
import { Role } from "../user/user.interface";

export interface IDeliveryMessage {
  parcel: Types.ObjectId;
  sender: Types.ObjectId;
  senderName: string;
  senderRole: Role;
  message: string;
  isSystem?: boolean;
  readBy: Types.ObjectId[];
}

const deliveryMessageSchema = new Schema<IDeliveryMessage>(
  {
    parcel: {
      type: Schema.Types.ObjectId,
      ref: "Parcel",
      required: true,
      index: true,
    },
    sender: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    senderName: { type: String, required: true },
    senderRole: {
      type: String,
      enum: Object.values(Role),
      required: true,
    },
    message: { type: String, required: true, maxlength: 1000 },
    isSystem: { type: Boolean, default: false },
    readBy: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const DeliveryMessage = model<IDeliveryMessage>(
  "DeliveryMessage",
  deliveryMessageSchema
);
