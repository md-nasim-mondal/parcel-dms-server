import { Schema, model, Types } from "mongoose";

export interface INotification {
  user: Types.ObjectId;
  parcel?: Types.ObjectId;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  eventKey?: string;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    parcel: { type: Schema.Types.ObjectId, ref: "Parcel", index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    eventKey: { type: String, unique: true, sparse: true },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const Notification = model<INotification>(
  "Notification",
  notificationSchema
);
