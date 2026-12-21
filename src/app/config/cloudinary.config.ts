/* eslint-disable @typescript-eslint/no-explicit-any */

import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { envVars } from "./env";
import AppError from "../errorHelpers/AppError";

cloudinary.config({
  cloud_name: envVars.CLOUDINARY.CLOUDINARY_CLOUD_NAME,
  api_key: envVars.CLOUDINARY.CLOUDINARY_API_KEY,
  api_secret: envVars.CLOUDINARY.CLOUDINARY_API_SECRET,
});

export const isCloudinaryConfigured = (): boolean => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
    envVars.CLOUDINARY;
  return Boolean(
    CLOUDINARY_CLOUD_NAME &&
    CLOUDINARY_API_KEY &&
    CLOUDINARY_API_SECRET &&
    CLOUDINARY_CLOUD_NAME !== "test_cloud" &&
    CLOUDINARY_CLOUD_NAME !== "your_cloudinary_cloud_name",
  );
};

export const uploadBufferToCloudinary = async (
  buffer: Buffer,
  fileName: string,
  folder = "swiftdrop/pod",
): Promise<UploadApiResponse | undefined> => {
  try {
    return new Promise((resolve, reject) => {
      const public_id = `${fileName}-${Date.now()}`;

      cloudinary.uploader
        .upload_stream(
          {
            resource_type: "image",
            public_id,
            folder,
          },
          (error, result) => {
            if (error) {
              return reject(error);
            }
            resolve(result);
          },
        )
        .end(buffer);
    });
  } catch (error: any) {
    console.log(error);
    throw new AppError(502, `Error uploading file: ${error.message}`);
  }
};

export const deleteAssetFromCloudinary = async (publicId: string) => {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error: any) {
    console.error("Cloudinary cleanup failed:", error?.message);
  }
};

export const deleteImageFromCloudinary = async (url: string) => {
  try {
    const regex = /\/v\d+\/(.*?)\.(jpg|jpeg|png|gif|webp)$/i;

    const match = url.match(regex);

    if (match && match[1]) {
      const public_id = match[1];
      await cloudinary.uploader.destroy(public_id);
    }
  } catch (error: any) {
    throw new AppError(401, "Cloudinary image deletion failed", error?.message);
  }
};

export const cloudinaryUpload = cloudinary;
