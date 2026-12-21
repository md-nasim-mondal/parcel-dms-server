import { Router } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { z } from "zod";
import { podMemoryUpload } from "../../config/multer.config";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { FailureReason, ParcelStatus } from "../parcel/parcel.interface";
import { Role } from "../user/user.interface";
import { DeliveryService } from "./delivery.service";

const router = Router();

const progressSchema = z.object({
  status: z.enum([
    ParcelStatus.AT_HUB,
    ParcelStatus.DISPATCHED,
    ParcelStatus.IN_TRANSIT,
    ParcelStatus.OUT_FOR_DELIVERY,
  ]),
  location: z.string().max(200).optional(),
  note: z.string().max(500).optional(),
});

const failSchema = z.object({
  reason: z.enum(Object.values(FailureReason) as [FailureReason, ...FailureReason[]]),
  note: z.string().max(500).optional(),
});

const completeSchema = z.object({
  otp: z.string().length(6).optional(),
  signatureText: z.string().max(200).optional(),
  note: z.string().max(500).optional(),
});

router.use(checkAuth(Role.DELIVERY_PERSONNEL));

router.get(
  "/tasks",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.getCourierTasks(user.userId);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Assigned courier tasks retrieved successfully",
      data,
    });
  })
);

router.get(
  "/history",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.getCourierHistory(user.userId);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Courier task history retrieved successfully",
      data,
    });
  })
);

router.get(
  "/tasks/:id",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.getCourierTaskById(
      req.params.id,
      user.userId
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Task details retrieved successfully",
      data,
    });
  })
);

router.patch(
  "/tasks/:id/accept",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.acceptTask(req.params.id, user.userId);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Task accepted",
      data,
    });
  })
);

router.patch(
  "/tasks/:id/reject",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.rejectTask(
      req.params.id,
      user.userId,
      req.body?.reason
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Task declined",
      data,
    });
  })
);

router.patch(
  "/tasks/:id/pickup-confirm",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.confirmPickup(
      req.params.id,
      user.userId,
      req.body?.location,
      req.body?.note
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Pickup confirmed",
      data,
    });
  })
);

router.patch(
  "/tasks/:id/progress",
  validateRequest(progressSchema),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.updateProgress(
      req.params.id,
      user.userId,
      req.body
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Delivery progress updated",
      data,
    });
  })
);

router.post(
  "/tasks/:id/initiate-otp",
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.initiateDeliveryOtp(
      req.params.id,
      user.userId
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Delivery OTP initiated",
      data,
    });
  })
);

router.post(
  "/tasks/:id/complete",
  podMemoryUpload.single("photo"),
  validateRequest(completeSchema),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.completeDelivery(
      req.params.id,
      user.userId,
      {
        otp: req.body?.otp,
        signatureText: req.body?.signatureText,
        photoBuffer: req.file?.buffer,
        photoOriginalName: req.file?.originalname,
        note: req.body?.note,
      }
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Delivery completed and verified",
      data,
    });
  })
);

router.post(
  "/tasks/:id/fail",
  validateRequest(failSchema),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await DeliveryService.recordFailure(
      req.params.id,
      user.userId,
      req.body
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Delivery attempt failure recorded",
      data,
    });
  })
);

export const DeliveryRoutes = router;
