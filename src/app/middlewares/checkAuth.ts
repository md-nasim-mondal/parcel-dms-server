import { NextFunction, Request, Response } from "express";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../config/env";
import AppError from "../errorHelpers/AppError";
import { verifyToken } from "../utils/jwt";
import { User } from "../modules/user/user.model";
import httpStatus from "http-status-codes";
import { IsActive, isCustomerRole, Role } from "../modules/user/user.interface";

export const checkAuth =
  (...authRoles: string[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req?.headers?.authorization;
      const bearerToken = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7)
        : authHeader;
      const accessToken = bearerToken || req?.cookies?.accessToken;

      if (!accessToken) {
        throw new AppError(403, "No Token Received");
      }

      const verifiedToken = verifyToken(
        accessToken,
        envVars.JWT_ACCESS_SECRET
      ) as JwtPayload;

      if (verifiedToken.purpose && verifiedToken.purpose !== "access") {
        throw new AppError(403, "Invalid token purpose");
      }

      const userIsExist = await User.findOne({ email: verifiedToken.email });

      if (!userIsExist) {
        throw new AppError(httpStatus.BAD_REQUEST, "User does not exist");
      }
      if (
        userIsExist.isActive === IsActive.BLOCKED ||
        userIsExist.isActive === IsActive.INACTIVE
      ) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `User is ${userIsExist.isActive}`
        );
      }
      if (userIsExist.isDeleted) {
        throw new AppError(httpStatus.BAD_REQUEST, "User is deleted");
      }

      if (!userIsExist.isVerified) {
        throw new AppError(httpStatus.BAD_REQUEST, "User is not verified!!");
      }

      const hasRoleAccess =
        authRoles.includes(userIsExist.role) ||
        (authRoles.includes(Role.CUSTOMER) && isCustomerRole(userIsExist.role));

      if (!hasRoleAccess) {
        throw new AppError(403, "You are not permitted to view this route!!!");
      }
      req.user = {
        ...verifiedToken,
        userId: userIsExist._id.toString(),
        role: userIsExist.role,
      };
      next();
    } catch (error) {
      console.log("jwt error", error);
      next(error);
    }
  };
