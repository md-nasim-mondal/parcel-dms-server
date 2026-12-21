import express from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { Role } from "../user/user.interface";
import { StatsController } from "./stats.controller";

const router = express.Router();

// system stats route for admin
router.get(
  "/parcel",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  StatsController.getParcelsStats
);
router.get(
  "/user",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  StatsController.getUserStats
);

router.get(
  "/reports",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  StatsController.getOperationsReports
);

router.get(
  "/super-admin",
  checkAuth(Role.SUPER_ADMIN),
  StatsController.getSuperAdminOversight
);

// unified customer stats
router.get(
  "/customer",
  checkAuth(Role.CUSTOMER),
  StatsController.getCustomerStats
);

// receiver stats route for receiver (legacy alias)
router.get(
  "/receiver",
  checkAuth(Role.CUSTOMER),
  StatsController.getReceiverStats
);

// sender stats route for sender (legacy alias)
router.get("/sender", checkAuth(Role.CUSTOMER), StatsController.getSenderStats);

export const StatsRoutes = router;
