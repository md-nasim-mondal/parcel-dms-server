import { Types } from "mongoose";
import { Notification } from "./notification.model";
import { sendEmail } from "../../utils/sendEmail";

export const createNotification = async (payload: {
  userId: string | Types.ObjectId;
  parcelId?: string | Types.ObjectId;
  type: string;
  title: string;
  message: string;
  eventKey?: string;
  emailTo?: string;
  emailSubject?: string;
}) => {
  try {
    const doc = await Notification.create({
      user: payload.userId,
      parcel: payload.parcelId,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      eventKey: payload.eventKey,
    });

    if (payload.emailTo && payload.emailSubject) {
      // Best-effort email notification; do not fail core business operation on email error
      sendEmail({
        to: payload.emailTo,
        subject: payload.emailSubject,
        templateName: "otp",
        templateData: {
          name: payload.title,
          otp: payload.message,
        },
      }).catch(() => undefined);
    }

    return doc;
  } catch (err: unknown) {
    // Ignore duplicate eventKey errors for idempotency
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      return null;
    }
    throw err;
  }
};

export const getUserNotifications = async (userId: string) => {
  return Notification.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
};

export const markNotificationRead = async (
  notificationId: string,
  userId: string
) => {
  return Notification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { $set: { isRead: true } },
    { new: true }
  );
};

export const markAllNotificationsRead = async (userId: string) => {
  return Notification.updateMany(
    { user: userId, isRead: false },
    { $set: { isRead: true } }
  );
};
