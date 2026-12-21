import { Router } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { z } from "zod";
import AppError from "../../errorHelpers/AppError";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Parcel } from "../parcel/parcel.model";
import { Role } from "../user/user.interface";
import { User } from "../user/user.model";
import { DeliveryMessage } from "./message.model";

const router = Router();

const sendMessageSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty").max(1000),
});

const verifyParcelParticipant = async (
  parcelId: string,
  user: JwtPayload
) => {
  const parcel = await Parcel.findById(parcelId);
  if (!parcel) {
    throw new AppError(httpStatus.NOT_FOUND, "Parcel not found");
  }

  const isAdmin =
    user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN;
  const isSender = parcel.sender.toString() === user.userId;
  const isReceiver = parcel.receiver?.toString() === user.userId;
  const isPickupCourier = parcel.pickupPersonnel?.toString() === user.userId;
  const isDeliveryCourier = (parcel.deliveryPersonnel || []).some(
    (id) => id.toString() === user.userId
  );

  if (
    !isAdmin &&
    !isSender &&
    !isReceiver &&
    !isPickupCourier &&
    !isDeliveryCourier
  ) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You are not authorized to access this parcel conversation"
    );
  }

  return parcel;
};

router.get(
  "/:parcelId",
  checkAuth(...Object.values(Role)),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    await verifyParcelParticipant(req.params.parcelId, user);

    const messages = await DeliveryMessage.find({
      parcel: req.params.parcelId,
    })
      .sort({ createdAt: 1 })
      .lean();

    await DeliveryMessage.updateMany(
      { parcel: req.params.parcelId, readBy: { $ne: user.userId } },
      { $addToSet: { readBy: user.userId } }
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Conversation retrieved successfully",
      data: messages,
    });
  })
);

router.post(
  "/:parcelId",
  checkAuth(...Object.values(Role)),
  validateRequest(sendMessageSchema),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    await verifyParcelParticipant(req.params.parcelId, user);

    const dbUser = await User.findById(user.userId).select("name role");
    const msg = await DeliveryMessage.create({
      parcel: req.params.parcelId,
      sender: user.userId,
      senderName: dbUser?.name || "User",
      senderRole: (dbUser?.role || user.role) as Role,
      message: req.body.message,
      readBy: [user.userId],
    });

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.CREATED,
      message: "Message sent successfully",
      data: msg,
    });
  })
);

export const MessageRoutes = router;
