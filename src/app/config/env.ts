import crypto from "crypto";
import dotenv from "dotenv";

dotenv.config();

interface EnvConfig {
  PORT: string;
  DB_URL: string;
  NODE_ENV: "development" | "production" | "test";
  BCRYPT_SALT_ROUND: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_EXPIRES: string;
  JWT_REFRESH_SECRET: string;
  JWT_REFRESH_EXPIRES: string;
  JWT_RESET_SECRET: string;
  JWT_OTP_SECRET: string;
  SUPER_ADMIN_EMAIL: string;
  SUPER_ADMIN_PASSWORD: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CALLBACK_URL: string;
  EXPRESS_SESSION_SECRET: string;
  FRONTEND_URL: string;
  CORS_ORIGINS: string[];
  SSL: {
    STORE_ID: string;
    STORE_PASS: string;
    SSL_PAYMENT_API: string;
    SSL_VALIDATION_API: string;
    SSL_SUCCESS_FRONTEND_URL: string;
    SSL_FAIL_FRONTEND_URL: string;
    SSL_CANCEL_FRONTEND_URL: string;
    SSL_SUCCESS_BACKEND_URL: string;
    SSL_FAIL_BACKEND_URL: string;
    SSL_CANCEL_BACKEND_URL: string;
    SSL_IPN_URL: string;
  };
  CLOUDINARY: {
    CLOUDINARY_CLOUD_NAME: string;
    CLOUDINARY_API_KEY: string;
    CLOUDINARY_API_SECRET: string;
  };
  EMAIL_SENDER: {
    SMTP_HOST: string;
    SMTP_PORT: string;
    SMTP_USER: string;
    SMTP_PASS: string;
    SMTP_FORM: string;
  };
  REDIS_HOST: string;
  REDIS_PORT: string;
  REDIS_USERNAME: string;
  REDIS_PASSWORD: string;
}

const loadEnvVariables = (): EnvConfig => {
  const requiredEnvVariables: string[] = [
    "DB_URL",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
  ];

  const recommendedEnvVariables: string[] = [
    "SUPER_ADMIN_EMAIL",
    "SUPER_ADMIN_PASSWORD",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CALLBACK_URL",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FORM",
    "REDIS_HOST",
    "REDIS_PORT",
  ];

  if (process.env.NODE_ENV === "production") {
    for (const prodSecret of ["JWT_RESET_SECRET", "JWT_OTP_SECRET"]) {
      if (!process.env[prodSecret]) {
        console.warn(
          `[env] ${prodSecret} is not set in production; using HMAC fallback derived from JWT_ACCESS_SECRET.`
        );
      }
    }
  }

  requiredEnvVariables.forEach((key) => {
    if (!process.env[key]) {
      throw new Error(`Missing required environment variable ${key}`);
    }
  });

  recommendedEnvVariables.forEach((key) => {
    if (!process.env[key]) {
      console.warn(`[env] Optional/provider environment variable ${key} is not set.`);
    }
  });

  return {
    PORT: process.env.PORT || "5000",
    DB_URL: process.env.DB_URL as string,
    NODE_ENV: (process.env.NODE_ENV ||
      (process.env.VERCEL ? "production" : "development")) as
      | "development"
      | "production"
      | "test",
    BCRYPT_SALT_ROUND: process.env.BCRYPT_SALT_ROUND || "10",
    JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET as string,
    JWT_ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES || "1d",
    JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET as string,
    JWT_REFRESH_EXPIRES: process.env.JWT_REFRESH_EXPIRES || "30d",
    JWT_RESET_SECRET:
      process.env.JWT_RESET_SECRET ||
      crypto
        .createHmac("sha256", process.env.JWT_ACCESS_SECRET as string)
        .update("swiftdrop-password-reset")
        .digest("hex"),
    JWT_OTP_SECRET:
      process.env.JWT_OTP_SECRET ||
      crypto
        .createHmac("sha256", process.env.JWT_ACCESS_SECRET as string)
        .update("swiftdrop-delivery-otp")
        .digest("hex"),
    SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL || "",
    SUPER_ADMIN_PASSWORD: process.env.SUPER_ADMIN_PASSWORD || "",
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || "",
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "",
    GOOGLE_CALLBACK_URL: process.env.GOOGLE_CALLBACK_URL || "",
    EXPRESS_SESSION_SECRET:
      process.env.EXPRESS_SESSION_SECRET ||
      (process.env.JWT_ACCESS_SECRET as string),
    FRONTEND_URL:
      process.env.FRONTEND_URL || "https://swiftdrop-client.vercel.app",
    CORS_ORIGINS: (process.env.CORS_ORIGINS || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    // ssl (optional unless payment gateway is enabled)
    SSL: {
      STORE_ID: process.env.SSL_STORE_ID || "",
      STORE_PASS: process.env.SSL_STORE_PASS || "",
      SSL_PAYMENT_API: process.env.SSL_PAYMENT_API || "",
      SSL_VALIDATION_API: process.env.SSL_VALIDATION_API || "",
      SSL_SUCCESS_FRONTEND_URL: process.env.SSL_SUCCESS_FRONTEND_URL || "",
      SSL_IPN_URL: process.env.SSL_IPN_URL || "",
      SSL_FAIL_FRONTEND_URL: process.env.SSL_FAIL_FRONTEND_URL || "",
      SSL_CANCEL_FRONTEND_URL: process.env.SSL_CANCEL_FRONTEND_URL || "",
      SSL_SUCCESS_BACKEND_URL: process.env.SSL_SUCCESS_BACKEND_URL || "",
      SSL_FAIL_BACKEND_URL: process.env.SSL_FAIL_BACKEND_URL || "",
      SSL_CANCEL_BACKEND_URL: process.env.SSL_CANCEL_BACKEND_URL || "",
    },
    CLOUDINARY: {
      CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME as string,
      CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY as string,
      CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET as string,
    },
    EMAIL_SENDER: {
      SMTP_HOST: process.env.SMTP_HOST as string,
      SMTP_PORT: process.env.SMTP_PORT as string,
      SMTP_USER: process.env.SMTP_USER as string,
      SMTP_PASS: process.env.SMTP_PASS as string,
      SMTP_FORM: process.env.SMTP_FORM as string,
    },
    REDIS_HOST: process.env.REDIS_HOST as string,
    REDIS_PORT: process.env.REDIS_PORT as string,
    REDIS_USERNAME: process.env.REDIS_USERNAME || "",
    REDIS_PASSWORD: process.env.REDIS_PASSWORD || "",
  };
};

export const envVars = loadEnvVariables();
