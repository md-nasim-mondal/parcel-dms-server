import { Response } from "express";
import { envVars } from "../config/env";

export interface AuthTokens {
  accessToken?: string;
  refreshToken?: string;
}

export const getAuthCookieOptions = () => {
  const isProd = envVars.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? "none" : "lax") as "none" | "lax",
    path: "/",
  };
};

export const setAuthCookie = (res: Response, tokenInfo: AuthTokens) => {
  const options = getAuthCookieOptions();

  if (tokenInfo.accessToken) {
    res.cookie("accessToken", tokenInfo.accessToken, options);
  }

  if (tokenInfo.refreshToken) {
    res.cookie("refreshToken", tokenInfo.refreshToken, options);
  }
};
