import { Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { Role } from "../user/user.interface";
import { validateRequest } from "../../middlewares/validateRequest";
import { ParcelController } from "./parcel.controller";
import {
  createParcelByAdminZodSchema,
  createParcelZodSchema,
  updateBlockedStatusSchema,
  updateStatusPersonnelSchema,
} from "./parcel.validation";

const router = Router();

// Estimate parcel fee (public/sender)
router.post("/estimate-fee", ParcelController.estimateParcelFee);

// --------------Parcel Sender Routes ---------------
// create a parcel by customer
router.post(
  "/",
  checkAuth(Role.CUSTOMER),
  validateRequest(createParcelZodSchema),
  ParcelController.createParcel
);

router.patch(
  "/reschedule/:id",
  checkAuth(Role.CUSTOMER, Role.ADMIN, Role.SUPER_ADMIN),
  ParcelController.reschedulePickup
);

// Cancel a parcel by customer
router.post(
  "/cancel/:id",
  checkAuth(Role.CUSTOMER),
  ParcelController.cancelParcel
);

// Get all outgoing parcels for customer
router.get("/me", checkAuth(Role.CUSTOMER), ParcelController.getSenderParcels);

// delete a parcel
router.delete(
  "/delete/:id",
  checkAuth(Role.CUSTOMER),
  ParcelController.deleteParcel
);

// Get a specific parcel by ID
router.get(
  "/status-log/:id",
  checkAuth(Role.CUSTOMER),
  ParcelController.getParcelWithHistory
);

// <----------------PARCEL RECEIVER ROUTES (Unified Customer) ---------------->

// Get customer's incoming parcels
router.get(
  "/me/incoming",
  checkAuth(Role.CUSTOMER),
  ParcelController.getIncomingParcels
);

// Get delivery history
router.get(
  "/me/history",
  checkAuth(Role.CUSTOMER),
  ParcelController.getDeliveryHistory
);

// Confirm delivery of a specific parcel by ID
router.patch(
  "/confirm/:id",
  checkAuth(Role.CUSTOMER),
  ParcelController.confirmDelivery
);

// <---------------- PARCEL ADMIN ROUTES ---------------->

// Get all parcels
router.get(
  "/",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  ParcelController.getAllParcels
);

// Create a parcel by admin if needed
router.post(
  "/create-parcel",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  validateRequest(createParcelByAdminZodSchema),
  ParcelController.createParcelByAdmin
);

// Update a parcel delivery status and assign delivery personnel if needed
router.patch(
  "/delivery-status/:id",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  validateRequest(updateStatusPersonnelSchema),
  ParcelController.updateParcelStatus
);

router.patch(
  "/assign-pickup/:id",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  ParcelController.assignPickupPersonnel
);

router.patch(
  "/initiate-return/:id",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  ParcelController.initiateReturnToSender
);

// Update a parcel's blocked status
router.patch(
  "/block-status/:id",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  validateRequest(updateBlockedStatusSchema),
  ParcelController.blockStatusParcel
);

// Get a specific parcel by ID with full details
router.get(
  "/details/:id",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  ParcelController.getParcelById
);

// <----------------PARCEL PUBLIC ROUTES ---------------->
// Track a parcel by tracking ID with limited information
router.get("/tracking/:trackingId", ParcelController.getParcelByTrackingId);

export const ParcelRoutes = router;
