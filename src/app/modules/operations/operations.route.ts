import { Router } from "express";
import httpStatus from "http-status-codes";
import { z } from "zod";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { OperationsConfig } from "./operationsConfig.model";
import { PickupSlot } from "./pickupSlot.model";
import {
  getAvailablePickupSlots,
  getOrCreateConfig,
} from "./operations.service";

const router = Router();

const createSlotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
  window: z.string().min(3).max(50),
  zone: z.string().min(2).max(100).default("Dhaka Metro"),
  capacity: z.coerce.number().int().min(1).max(500).default(20),
});

const updateConfigSchema = z.object({
  baseFee: z.coerce.number().min(0).optional(),
  volumetricDivisor: z.coerce.number().min(1000).optional(),
  fragileSurcharge: z.coerce.number().min(0).optional(),
  handleWithCareSurcharge: z.coerce.number().min(0).optional(),
  defaultSlotCapacity: z.coerce.number().int().min(1).optional(),
  maxDeliveryAttempts: z.coerce.number().int().min(1).max(10).optional(),
  serviceZones: z.array(z.string()).optional(),
  emailNotificationsEnabled: z.boolean().optional(),
  inAppNotificationsEnabled: z.boolean().optional(),
});

// Public / Sender: list available pickup slots
router.get(
  "/pickup-slots",
  catchAsync(async (req, res) => {
    const slots = await getAvailablePickupSlots({
      date: req.query.date as string | undefined,
      zone: req.query.zone as string | undefined,
    });
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Pickup slots retrieved successfully",
      data: slots,
    });
  })
);

// Admin: list all pickup slots
router.get(
  "/pickup-slots/all",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  catchAsync(async (req, res) => {
    const slots = await PickupSlot.find().sort({ date: -1, window: 1 }).limit(100);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "All pickup slots retrieved successfully",
      data: slots,
    });
  })
);

// Admin: create pickup slot
router.post(
  "/pickup-slots",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  validateRequest(createSlotSchema),
  catchAsync(async (req, res) => {
    const slot = await PickupSlot.create(req.body);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.CREATED,
      message: "Pickup slot created successfully",
      data: slot,
    });
  })
);

// Admin: toggle or update pickup slot capacity
router.patch(
  "/pickup-slots/:id",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  catchAsync(async (req, res) => {
    const slot = await PickupSlot.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          ...(req.body.isActive !== undefined ? { isActive: Boolean(req.body.isActive) } : {}),
          ...(req.body.capacity !== undefined ? { capacity: Number(req.body.capacity) } : {}),
        },
      },
      { new: true, runValidators: true }
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Pickup slot updated successfully",
      data: slot,
    });
  })
);

// Operations config (public read of zones/pricing rules, admin write)
router.get(
  "/config",
  catchAsync(async (_req, res) => {
    const config = await getOrCreateConfig();
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Operations configuration retrieved",
      data: config,
    });
  })
);

router.patch(
  "/config",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  validateRequest(updateConfigSchema),
  catchAsync(async (req, res) => {
    const config = await OperationsConfig.findOneAndUpdate(
      { key: "default" },
      { $set: req.body },
      { new: true, upsert: true, runValidators: true }
    );
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Operations configuration updated",
      data: config,
    });
  })
);

export const OperationsRoutes = router;
