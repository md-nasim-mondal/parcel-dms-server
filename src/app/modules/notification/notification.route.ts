import { Router } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { checkAuth } from "../../middlewares/checkAuth";
import { Role } from "../user/user.interface";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import {
  getUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notification.service";

const router = Router();

router.get(
  "/me",
  checkAuth(...Object.values(Role)),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await getUserNotifications(user.userId);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Notifications retrieved successfully",
      data,
    });
  })
);

router.patch(
  "/read-all",
  checkAuth(...Object.values(Role)),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    await markAllNotificationsRead(user.userId);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "All notifications marked as read",
      data: null,
    });
  })
);

router.patch(
  "/:id/read",
  checkAuth(...Object.values(Role)),
  catchAsync(async (req, res) => {
    const user = req.user as JwtPayload;
    const data = await markNotificationRead(req.params.id, user.userId);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Notification marked as read",
      data,
    });
  })
);

export const NotificationRoutes = router;
