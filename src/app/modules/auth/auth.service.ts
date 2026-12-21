/* eslint-disable @typescript-eslint/no-explicit-any */
import jwt from "jsonwebtoken";
/* eslint-disable @typescript-eslint/no-non-null-assertion */
import bcryptjs from "bcryptjs";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { createNewAccessTokenWithRefreshToken } from "../../utils/userTokens";
import { User } from "../user/user.model";
import {
  IsActive,
  Role,
  type IAuthProvider,
  type IUser,
} from "../user/user.interface";
import { sendEmail } from "../../utils/sendEmail";
import { generateOtp, OTP_EXPIRATION } from "../otp/otp.utils";
import { redisClient } from "../../config/redis.config";

const createUser = async (payload: Partial<IUser>) => {
  const { email, password, role, ...rest } = payload;

  const userRole = role || Role.CUSTOMER;

  if (![Role.CUSTOMER, Role.SENDER, Role.RECEIVER].includes(userRole as Role)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid role!");
  }

  const userIsExist = await User.findOne({ email });

  if (userIsExist) {
    throw new AppError(httpStatus.BAD_REQUEST, "User Already Exist");
  }

  const hashedPassword = await bcryptjs.hash(
    password as string,
    Number(envVars.BCRYPT_SALT_ROUND)
  );

  const authProvider: IAuthProvider = {
    provider: "credentials",
    providerId: email as string,
  };

  const user = await User.create({
    email,
    password: hashedPassword,
    role: userRole,
    auths: [authProvider],
    ...rest,
  });

  const otp = generateOtp();

  const redisKey = `otp:${email}`;

  await redisClient.set(redisKey, otp, {
    expiration: {
      type: "EX",
      value: OTP_EXPIRATION,
    },
  });

  await sendEmail({
    to: user.email,
    subject: "Your OTP Code",
    templateName: "otp",
    templateData: {
      name: user.name,
      otp: otp,
    },
  });

  const userObj = user.toObject();
  delete userObj.password;
  return userObj;
};

const getNewAccessToken = async (refreshToken: string) => {
  const newAccessToken = await createNewAccessTokenWithRefreshToken(
    refreshToken
  );

  return {
    accessToken: newAccessToken,
  };
};
const changePassword = async (
  oldPassword: string,
  newPassword: string,
  decodedToken: JwtPayload
) => {
  const user = await User.findById(decodedToken.userId).select("+password");

  const isOldPasswordMatch = await bcryptjs.compare(
    oldPassword,
    user!.password as string
  );
  if (!isOldPasswordMatch) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Old Password does not match");
  }

  user!.password = await bcryptjs.hash(
    newPassword,
    Number(envVars.BCRYPT_SALT_ROUND)
  );

  await user!.save();
};
const resetPassword = async (
  payload: Record<string, any>,
  decodedToken: JwtPayload
) => {
  if (payload.id !== decodedToken.userId) {
    throw new AppError(401, "You cannot reset your password!");
  }
  const userIsExist = await User.findById(decodedToken.userId);
  if (!userIsExist) {
    throw new AppError(401, "User doesn't exist!");
  }

  const hashedPassword = await bcryptjs.hash(
    payload.newPassword,
    Number(envVars.BCRYPT_SALT_ROUND)
  );

  userIsExist.password = hashedPassword;

  await userIsExist.save();
};
const setPassword = async (userId: string, plainPassword: string) => {
  const user = await User.findById(userId).select("+password");
  if (!user) {
    throw new AppError(404, "User Not Found!");
  }

  if (
    user.password &&
    user.auths.some((providerObject) => providerObject.provider === "google")
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You have already set your password. Now you can change the password from your profile password update"
    );
  }

  const hashedPassword = await bcryptjs.hash(
    plainPassword,
    Number(envVars.BCRYPT_SALT_ROUND)
  );

  const credentialProvider: IAuthProvider = {
    provider: "credentials",
    providerId: user.email,
  };

  const auths: IAuthProvider[] = [...user.auths, credentialProvider];

  user.password = hashedPassword;
  user.auths = auths;

  await user.save();
};
const forgotPassword = async (email: string) => {
  const userIsExist = await User.findOne({ email });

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

  const jwtPayload = {
    userId: userIsExist._id,
    email: userIsExist.email,
    role: userIsExist.role,
    purpose: "password-reset",
  };

  const resetToken = jwt.sign(jwtPayload, envVars.JWT_RESET_SECRET, {
    expiresIn: "10m",
  });

  const resetUILink = `${envVars.FRONTEND_URL}/reset-password?id=${userIsExist._id}&token=${resetToken}`;

  await sendEmail({
    to: userIsExist.email,
    subject: "Password Reset",
    templateName: "forgetPassword",
    templateData: {
      name: userIsExist.name,
      resetUILink,
    },
  });
};

export const AuthServices = {
  createUser,
  // credentialsLogin,
  getNewAccessToken,
  changePassword,
  resetPassword,
  setPassword,
  forgotPassword,
};
