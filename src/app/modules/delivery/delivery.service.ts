import crypto from "crypto";
import httpStatus from "http-status-codes";
import { Types } from "mongoose";
import { envVars } from "../../config/env";
import {
  deleteAssetFromCloudinary,
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} from "../../config/cloudinary.config";
import AppError from "../../errorHelpers/AppError";
import { createNotification } from "../notification/notification.service";
import { generateOtp } from "../otp/otp.utils";
import { FailureReason, ParcelStatus } from "../parcel/parcel.interface";
import { Parcel } from "../parcel/parcel.model";
import { isValidStatusTransition } from "../parcel/parcel.utils";

const hashOtp = (parcelId: string, otp: string): string =>
  crypto
    .createHmac("sha256", envVars.JWT_OTP_SECRET)
    .update(`${parcelId}:${otp}`)
    .digest("hex");

export const validateImageMagicBytes = (buffer: Buffer): boolean => {
  if (!buffer || buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return true;
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return true;
  }
  return false;
};

const assertCourierAssigned = (
  parcel: {
    pickupPersonnel?: Types.ObjectId | null;
    deliveryPersonnel?: Types.ObjectId[];
  },
  courierId: string
) => {
  const isPickup = parcel.pickupPersonnel?.toString() === courierId;
  const isDelivery = (parcel.deliveryPersonnel || []).some(
    (id) => id.toString() === courierId
  );
  if (!isPickup && !isDelivery) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You are not assigned to this parcel"
    );
  }
  return { isPickup, isDelivery };
};

const getCourierTasks = async (courierId: string) => {
  const objectId = new Types.ObjectId(courierId);
  const activeStatuses = [
    ParcelStatus.APPROVED,
    ParcelStatus.PICKUP_ASSIGNED,
    ParcelStatus.PICKED,
    ParcelStatus.AT_HUB,
    ParcelStatus.DISPATCHED,
    ParcelStatus.IN_TRANSIT,
    ParcelStatus.OUT_FOR_DELIVERY,
    ParcelStatus.RESCHEDULED,
    ParcelStatus.RETURN_REQUESTED,
  ];

  const tasks = await Parcel.find({
    $or: [{ pickupPersonnel: objectId }, { deliveryPersonnel: objectId }],
    currentStatus: { $in: activeStatuses },
  })
    .select("+deliveryOtpHash")
    .populate("sender", "name phone email")
    .populate("receiver", "name phone email")
    .sort({ updatedAt: -1 })
    .lean();

  return tasks.map((task) => {
    const { deliveryOtpHash, ...safeTask } = task as typeof task & {
      deliveryOtpHash?: string;
    };
    return {
      ...safeTask,
      otpChallengeActive: Boolean(deliveryOtpHash),
    };
  });
};

const getCourierHistory = async (courierId: string) => {
  const objectId = new Types.ObjectId(courierId);
  const historyStatuses = [
    ParcelStatus.DELIVERED,
    ParcelStatus.DELIVERY_FAILED,
    ParcelStatus.RETURNED,
  ];

  return Parcel.find({
    $or: [{ pickupPersonnel: objectId }, { deliveryPersonnel: objectId }],
    currentStatus: { $in: historyStatuses },
  })
    .select("-deliveryOtpHash")
    .populate("sender", "name")
    .populate("receiver", "name")
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
};

const getCourierTaskById = async (parcelId: string, courierId: string) => {
  const parcel = await Parcel.findById(parcelId)
    .select("-deliveryOtpHash")
    .populate("sender", "name phone email")
    .populate("receiver", "name phone email")
    .populate("statusLog.updatedBy", "name role");

  if (!parcel) {
    throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  }

  assertCourierAssigned(parcel, courierId);
  return parcel;
};

const acceptTask = async (parcelId: string, courierId: string) => {
  const parcel = await Parcel.findById(parcelId);
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  assertCourierAssigned(parcel, courierId);

  parcel.statusLog = parcel.statusLog || [];
  parcel.statusLog.push({
    status: parcel.currentStatus,
    location: parcel.currentLocation || parcel.pickupAddress || "",
    note: "Courier accepted task assignment",
    updatedBy: new Types.ObjectId(courierId),
  });
  await parcel.save();
  return parcel;
};

const rejectTask = async (
  parcelId: string,
  courierId: string,
  reason?: string
) => {
  const parcel = await Parcel.findById(parcelId);
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  const { isPickup, isDelivery } = assertCourierAssigned(parcel, courierId);

  if (isPickup) {
    parcel.pickupPersonnel = null;
    if (parcel.currentStatus === ParcelStatus.PICKUP_ASSIGNED) {
      parcel.currentStatus = ParcelStatus.APPROVED;
    }
  }
  if (isDelivery) {
    parcel.deliveryPersonnel = (parcel.deliveryPersonnel || []).filter(
      (id) => id.toString() !== courierId
    );
  }

  parcel.statusLog = parcel.statusLog || [];
  parcel.statusLog.push({
    status: parcel.currentStatus,
    location: parcel.currentLocation || "",
    note: reason ? `Courier declined task: ${reason}` : "Courier declined task",
    updatedBy: new Types.ObjectId(courierId),
  });

  await parcel.save();
  return parcel;
};

const confirmPickup = async (
  parcelId: string,
  courierId: string,
  location?: string,
  note?: string
) => {
  const parcel = await Parcel.findById(parcelId);
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  assertCourierAssigned(parcel, courierId);

  if (
    parcel.currentStatus !== ParcelStatus.PICKUP_ASSIGNED &&
    parcel.currentStatus !== ParcelStatus.APPROVED
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Cannot confirm pickup from status ${parcel.currentStatus}`
    );
  }

  const updated = await Parcel.findOneAndUpdate(
    { _id: parcelId, currentStatus: parcel.currentStatus },
    {
      $set: {
        currentStatus: ParcelStatus.PICKED,
        currentLocation: location || parcel.pickupAddress || "Picked up",
      },
      $push: {
        statusLog: {
          status: ParcelStatus.PICKED,
          location: location || parcel.pickupAddress || "",
          note: note || "Parcel picked up by courier",
          updatedBy: new Types.ObjectId(courierId),
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError(httpStatus.CONFLICT, "Concurrent status update conflict");
  }

  await createNotification({
    userId: parcel.sender,
    parcelId: parcel._id,
    type: "parcel_picked_up",
    title: `Parcel Picked Up (${parcel.trackingId})`,
    message: "Your parcel has been collected by the pickup courier.",
    eventKey: `picked:${parcel._id}`,
  });

  return updated;
};

const updateProgress = async (
  parcelId: string,
  courierId: string,
  payload: { status: ParcelStatus; location?: string; note?: string }
) => {
  const allowedCourierStatuses = [
    ParcelStatus.AT_HUB,
    ParcelStatus.DISPATCHED,
    ParcelStatus.IN_TRANSIT,
    ParcelStatus.OUT_FOR_DELIVERY,
  ];
  if (!allowedCourierStatuses.includes(payload.status)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Courier progress endpoint only allows: ${allowedCourierStatuses.join(", ")}`
    );
  }

  const parcel = await Parcel.findById(parcelId);
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  assertCourierAssigned(parcel, courierId);

  if (!isValidStatusTransition(parcel.currentStatus, payload.status)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Invalid status transition from ${parcel.currentStatus} to ${payload.status}`
    );
  }

  const updated = await Parcel.findOneAndUpdate(
    { _id: parcelId, currentStatus: parcel.currentStatus },
    {
      $set: {
        currentStatus: payload.status,
        currentLocation: payload.location || parcel.currentLocation || "",
      },
      $push: {
        statusLog: {
          status: payload.status,
          location: payload.location || parcel.currentLocation || "",
          note: payload.note || `Status updated to ${payload.status} by courier`,
          updatedBy: new Types.ObjectId(courierId),
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError(httpStatus.CONFLICT, "Concurrent status update conflict");
  }

  if (payload.status === ParcelStatus.OUT_FOR_DELIVERY) {
    if (parcel.receiver) {
      await createNotification({
        userId: parcel.receiver,
        parcelId: parcel._id,
        type: "out_for_delivery",
        title: `Out for Delivery (${parcel.trackingId})`,
        message: "Your parcel is out for delivery. Prepare to verify delivery.",
        eventKey: `ofd:${parcel._id}:${parcel.attemptCount || 0}`,
      });
    }
    // Automatically issue a 6-digit Delivery OTP when marked Out for Delivery (if not recently sent)
    if (
      !parcel.deliveryOtpSentAt ||
      Date.now() - parcel.deliveryOtpSentAt.getTime() >= 60 * 1000
    ) {
      await initiateDeliveryOtp(parcelId, courierId);
    }
  }

  return updated;
};

const initiateDeliveryOtp = async (parcelId: string, courierId: string) => {
  const parcel = await Parcel.findById(parcelId).populate("receiver", "email name");
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  assertCourierAssigned(parcel, courierId);

  if (
    parcel.currentStatus !== ParcelStatus.OUT_FOR_DELIVERY &&
    parcel.currentStatus !== ParcelStatus.IN_TRANSIT
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Parcel must be out for delivery or in-transit to issue delivery OTP"
    );
  }

  if (
    parcel.deliveryOtpSentAt &&
    Date.now() - parcel.deliveryOtpSentAt.getTime() < 60 * 1000
  ) {
    throw new AppError(
      httpStatus.TOO_MANY_REQUESTS,
      "Please wait 60 seconds before resending delivery OTP"
    );
  }

  const otp = generateOtp(6);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await Parcel.updateOne(
    { _id: parcelId },
    {
      $set: {
        deliveryOtpHash: hashOtp(parcelId, otp),
        deliveryOtpExpiresAt: expiresAt,
        deliveryOtpAttempts: 0,
        deliveryOtpSentAt: new Date(),
      },
    }
  );

  if (parcel.receiver) {
    const receiverObj = parcel.receiver as unknown as {
      _id: Types.ObjectId;
      email?: string;
    };
    await createNotification({
      userId: receiverObj._id,
      parcelId: parcel._id,
      type: "delivery_otp",
      title: `Delivery OTP for ${parcel.trackingId}`,
      message: `Your delivery verification code is ${otp}. Share it only with the courier upon receiving your parcel.`,
      emailTo: receiverObj.email,
      emailSubject: `SwiftDrop Delivery OTP (${parcel.trackingId})`,
    });
  }

  return {
    trackingId: parcel.trackingId,
    expiresAt,
    channel: parcel.receiver ? "receiver_notification_and_email" : "guest_pod_fallback",
  };
};

const completeDelivery = async (
  parcelId: string,
  courierId: string,
  payload: {
    otp?: string;
    signatureText?: string;
    photoBuffer?: Buffer;
    photoOriginalName?: string;
    note?: string;
  }
) => {
  if (payload.photoBuffer && !validateImageMagicBytes(payload.photoBuffer)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Invalid image file content. Only genuine JPEG, PNG, or WEBP files are accepted."
    );
  }

  const parcel = await Parcel.findById(parcelId).select("+deliveryOtpHash");
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  assertCourierAssigned(parcel, courierId);

  if (
    parcel.currentStatus !== ParcelStatus.OUT_FOR_DELIVERY &&
    parcel.currentStatus !== ParcelStatus.IN_TRANSIT
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Cannot complete delivery from status ${parcel.currentStatus}`
    );
  }

  const hasOtpChallenge = Boolean(parcel.deliveryOtpHash);
  const hasPodEvidence = Boolean(payload.photoBuffer || payload.signatureText);

  if (!hasOtpChallenge && !hasPodEvidence && !payload.otp) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Either Delivery OTP or Proof of Delivery (photo/signature) is required"
    );
  }

  if (hasOtpChallenge) {
    if (!payload.otp) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Delivery OTP is required because an OTP challenge was initiated"
      );
    }
    if (
      !parcel.deliveryOtpExpiresAt ||
      parcel.deliveryOtpExpiresAt.getTime() < Date.now()
    ) {
      throw new AppError(httpStatus.UNAUTHORIZED, "Delivery OTP has expired");
    }
    if ((parcel.deliveryOtpAttempts || 0) >= 5) {
      throw new AppError(
        httpStatus.TOO_MANY_REQUESTS,
        "Maximum delivery OTP verification attempts exceeded"
      );
    }
    if (hashOtp(parcelId, payload.otp) !== parcel.deliveryOtpHash) {
      const attemptUpdate = await Parcel.findOneAndUpdate(
        {
          _id: parcelId,
          deliveryOtpHash: parcel.deliveryOtpHash,
          deliveryOtpAttempts: { $lt: 5 },
        },
        { $inc: { deliveryOtpAttempts: 1 } },
        { new: true }
      );
      if (!attemptUpdate) {
        throw new AppError(
          httpStatus.TOO_MANY_REQUESTS,
          "Maximum delivery OTP verification attempts exceeded"
        );
      }
      throw new AppError(httpStatus.UNAUTHORIZED, "Invalid delivery OTP");
    }
  }

  let uploadedPhotoUrl: string | undefined;
  let uploadedPublicId: string | undefined;

  if (payload.photoBuffer) {
    if (!isCloudinaryConfigured()) {
      throw new AppError(
        httpStatus.SERVICE_UNAVAILABLE,
        "Persistent POD image storage is not configured"
      );
    }

    const safeBaseName = (payload.photoOriginalName || "pod")
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 32) || "pod";

    let uploadResult;
    try {
      uploadResult = await uploadBufferToCloudinary(
        payload.photoBuffer,
        `${safeBaseName}-${parcelId}`,
        "swiftdrop/pod"
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      throw new AppError(
        httpStatus.BAD_GATEWAY,
        `POD image upload failed: ${msg}`
      );
    }

    if (!uploadResult?.secure_url) {
      throw new AppError(
        httpStatus.BAD_GATEWAY,
        "POD image upload did not return a persistent URL"
      );
    }

    uploadedPhotoUrl = uploadResult.secure_url;
    uploadedPublicId = uploadResult.public_id;
  }

  const method =
    hasOtpChallenge && hasPodEvidence
      ? "otp_and_pod"
      : hasOtpChallenge
        ? "otp"
        : "pod";

  let updated;
  try {
    updated = await Parcel.findOneAndUpdate(
      { _id: parcelId, currentStatus: parcel.currentStatus },
      {
        $set: {
          currentStatus: ParcelStatus.DELIVERED,
          deliveredAt: new Date(),
          cancelledAt: null,
          deliveryOtpHash: null,
          deliveryOtpExpiresAt: null,
          deliveryOtpAttempts: 0,
          pod: {
            method,
            photoUrl: uploadedPhotoUrl,
            photoPublicId: uploadedPublicId,
            signatureText: payload.signatureText,
            note: payload.note || "Delivered and verified",
            verifiedBy: new Types.ObjectId(courierId),
            verifiedAt: new Date(),
          },
        },
        $push: {
          statusLog: {
            status: ParcelStatus.DELIVERED,
            location: parcel.deliveryAddress || "",
            note:
              payload.note ||
              `Parcel delivered (${method.toUpperCase()} verified)`,
            updatedBy: new Types.ObjectId(courierId),
          },
        },
      },
      { new: true }
    );
  } catch (err) {
    if (uploadedPublicId) {
      await deleteAssetFromCloudinary(uploadedPublicId);
    }
    throw err;
  }

  if (!updated) {
    if (uploadedPublicId) {
      await deleteAssetFromCloudinary(uploadedPublicId);
    }
    throw new AppError(httpStatus.CONFLICT, "Parcel was already updated");
  }

  await createNotification({
    userId: parcel.sender,
    parcelId: parcel._id,
    type: "parcel_delivered",
    title: `Parcel Delivered (${parcel.trackingId})`,
    message: `Your parcel was delivered and verified via ${method.toUpperCase()}.`,
    eventKey: `delivered:${parcel._id}`,
  });

  if (parcel.receiver) {
    await createNotification({
      userId: parcel.receiver,
      parcelId: parcel._id,
      type: "parcel_delivered",
      title: `Parcel Delivered (${parcel.trackingId})`,
      message: "Delivery confirmed. Thank you for using SwiftDrop.",
      eventKey: `delivered_rx:${parcel._id}`,
    });
  }

  return updated;
};

const recordFailure = async (
  parcelId: string,
  courierId: string,
  payload: { reason: FailureReason; note?: string }
) => {
  const parcel = await Parcel.findById(parcelId);
  if (!parcel) throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  assertCourierAssigned(parcel, courierId);

  if (!isValidStatusTransition(parcel.currentStatus, ParcelStatus.DELIVERY_FAILED)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Cannot record failure from status ${parcel.currentStatus}`
    );
  }

  const updated = await Parcel.findOneAndUpdate(
    { _id: parcelId, currentStatus: parcel.currentStatus },
    {
      $set: {
        currentStatus: ParcelStatus.DELIVERY_FAILED,
        failureReason: payload.reason,
        deliveryOtpHash: null,
      },
      $inc: { attemptCount: 1 },
      $push: {
        statusLog: {
          status: ParcelStatus.DELIVERY_FAILED,
          location: parcel.currentLocation || parcel.deliveryAddress || "",
          note: payload.note
            ? `Failed (${payload.reason}): ${payload.note}`
            : `Failed attempt: ${payload.reason}`,
          updatedBy: new Types.ObjectId(courierId),
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError(httpStatus.CONFLICT, "Concurrent status update conflict");
  }

  await createNotification({
    userId: parcel.sender,
    parcelId: parcel._id,
    type: "delivery_failed",
    title: `Delivery Attempt Failed (${parcel.trackingId})`,
    message: `Reason: ${payload.reason.replace(/_/g, " ")}. Operations will reschedule or arrange return.`,
    eventKey: `failed:${parcel._id}:${updated.attemptCount}`,
  });

  return updated;
};

export const DeliveryService = {
  getCourierTasks,
  getCourierHistory,
  getCourierTaskById,
  acceptTask,
  rejectTask,
  confirmPickup,
  updateProgress,
  initiateDeliveryOtp,
  completeDelivery,
  recordFailure,
};
