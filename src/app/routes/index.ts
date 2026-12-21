import { Router } from "express";
import { UserRoutes } from "../modules/user/user.route";
import { AuthRoutes } from "../modules/auth/auth.route";
import { OtpRoutes } from "../modules/otp/otp.route";
import { ParcelRoutes } from "../modules/parcel/parcel.route";
import { CouponRoutes } from "../modules/coupon/coupon.route";
import { StatsRoutes } from "../modules/stats/stats.route";
import { DeliveryRoutes } from "../modules/delivery/delivery.route";
import { OperationsRoutes } from "../modules/operations/operations.route";
import { NotificationRoutes } from "../modules/notification/notification.route";
import { MessageRoutes } from "../modules/communication/message.route";
import { BranchRoutes } from "../modules/branch/branch.route";

export const router = Router();

const moduleRoutes = [
  {
    path: "/auth",
    route: AuthRoutes,
  },
  {
    path: "/users",
    route: UserRoutes,
  },
  {
    path: "/otp",
    route: OtpRoutes,
  },
  {
    path: "/parcels",
    route: ParcelRoutes,
  },
  {
    path: "/coupons",
    route: CouponRoutes,
  },
  {
    path: "/stats",
    route: StatsRoutes,
  },
  {
    path: "/delivery",
    route: DeliveryRoutes,
  },
  {
    path: "/operations",
    route: OperationsRoutes,
  },
  {
    path: "/branches",
    route: BranchRoutes,
  },
  {
    path: "/notifications",
    route: NotificationRoutes,
  },
  {
    path: "/messages",
    route: MessageRoutes,
  },
];

moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
