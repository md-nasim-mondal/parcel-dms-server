import { Request, Response, Router } from "express";
import httpStatus from "http-status-codes";
import { z } from "zod";
import { checkAuth } from "../../middlewares/checkAuth";
import { validateRequest } from "../../middlewares/validateRequest";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { OperationsConfig } from "../operations/operationsConfig.model";
import { Role } from "../user/user.interface";
import { Branch } from "./branch.model";

const router = Router();

const createBranchSchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(16),
  zone: z.string().min(2).max(60),
  address: z.string().min(4).max(250),
  phone: z.string().max(20).optional(),
});

const updateBranchSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  zone: z.string().min(2).max(60).optional(),
  address: z.string().min(4).max(250).optional(),
  phone: z.string().max(20).optional(),
  isActive: z.boolean().optional(),
});

router.get(
  "/",
  catchAsync(async (req: Request, res: Response) => {
    const includeInactive = req.query.all === "true";
    const filter = includeInactive ? {} : { isActive: true };
    const branches = await Branch.find(filter)
      .populate("manager", "name email phone")
      .sort({ name: 1 })
      .lean();
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Branches retrieved successfully",
      data: branches,
    });
  })
);

router.post(
  "/",
  checkAuth(Role.SUPER_ADMIN, Role.ADMIN),
  validateRequest(createBranchSchema),
  catchAsync(async (req: Request, res: Response) => {
    const branch = await Branch.create({
      ...req.body,
      code: String(req.body.code).trim().toUpperCase(),
    });

    // Keep OperationsConfig.serviceZones in sync with branch zones
    await OperationsConfig.findOneAndUpdate(
      { key: "default" },
      { $addToSet: { serviceZones: branch.zone } },
      { upsert: true }
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.CREATED,
      message: "Branch created successfully",
      data: branch,
    });
  })
);

router.patch(
  "/:id",
  checkAuth(Role.SUPER_ADMIN, Role.ADMIN),
  validateRequest(updateBranchSchema),
  catchAsync(async (req: Request, res: Response) => {
    const branch = await Branch.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!branch) {
      return sendResponse(res, {
        success: false,
        statusCode: httpStatus.NOT_FOUND,
        message: "Branch not found",
        data: null,
      });
    }
    if (req.body.zone) {
      await OperationsConfig.findOneAndUpdate(
        { key: "default" },
        { $addToSet: { serviceZones: req.body.zone } },
        { upsert: true }
      );
    }
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Branch updated successfully",
      data: branch,
    });
  })
);

export const BranchRoutes = router;
