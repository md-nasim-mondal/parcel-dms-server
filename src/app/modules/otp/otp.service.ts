import httpStatus from "http-status-codes";
import { redisClient } from "../../config/redis.config";
import { sendEmail } from "../../utils/sendEmail";
import { User } from "../user/user.model";
import AppError from "../../errorHelpers/AppError";
import { claimGuestParcelsForUser } from "../parcel/parcel.utils";
import { generateOtp, OTP_EXPIRATION } from "./otp.utils";

const sendOTP = async (email: string, name: string) => {
  const user = await User.findOne({ email });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (user.isVerified) {
    throw new AppError(httpStatus.BAD_REQUEST, "You are already verified");
  }
  const otp = generateOtp();

  const redisKey = `otp:${email}`;

  await redisClient.set(redisKey, otp, {
    expiration: {
      type: "EX",
      value: OTP_EXPIRATION,
    },
  });

  await sendEmail({
    to: email,
    subject: "Your OTP Code",
    templateName: "otp",
    templateData: {
      name: name,
      otp: otp,
    },
  });
};

const verifyOTP = async (email: string, otp: string) => {
  // const user = await User.findOne({ email, isVerified: false })
  const user = await User.findOne({ email });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (user.isVerified) {
    throw new AppError(httpStatus.BAD_REQUEST, "You are already verified");
  }

  const redisKey = `otp:${email}`;
  const attemptsKey = `otp_attempts:${email}`;

  const savedOtp = await redisClient.get(redisKey);

  if (!savedOtp) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid OTP");
  }

  const attempts = Number((await redisClient.get(attemptsKey)) || "0");
  if (attempts >= 5) {
    await redisClient.del([redisKey, attemptsKey]);
    throw new AppError(
      httpStatus.TOO_MANY_REQUESTS,
      "Too many failed OTP attempts. Please request a new OTP."
    );
  }

  if (savedOtp !== otp) {
    const nextAttempts = await redisClient.incr(attemptsKey);
    if (nextAttempts === 1) {
      await redisClient.expire(attemptsKey, OTP_EXPIRATION);
    }
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid OTP");
  }

  await Promise.all([
    User.updateOne({ email }, { isVerified: true }, { runValidators: true }),
    redisClient.del([redisKey, attemptsKey]),
  ]);

  await claimGuestParcelsForUser(user._id, user.email, user.phone);
};

export const OTPService = {
  sendOTP,
  verifyOTP,
};
