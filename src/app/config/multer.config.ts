import { CloudinaryStorage } from "multer-storage-cloudinary";
import { cloudinaryUpload } from "./cloudinary.config";
import multer from "multer";

const storage = new CloudinaryStorage({
  cloudinary: cloudinaryUpload,
  params: {
    public_id: (req, file) => {
      // my image.png

      // My Special.Image#!@.png => 4545adsfsadf-45324263452-my-image.png
      // My Special.Image#!@.png => [My Special, Image#!@, png]

      const fileName = file.originalname
        .toLowerCase()
        .replace(/\s+/g, "-") // empty space remove replace with dash
        .replace(/\./g, "-")
        // eslint-disable-next-line no-useless-escape
        .replace(/[^a-z0-9\-\.]/g, ""); // non alpha numeric - !@#$

      const extension = file.originalname.split(".").pop();

      // binary -> 0,1 hexa decimal -> 0-9 A-F base 36 -> 0-9 a-z
      // 0.2312345121 -> "0.hedfa674338sasfamx" ->
      //452384772534
      const uniqueFileName =
        Math.random().toString(36).substring(2) +
        "-" +
        Date.now() +
        "-" +
        fileName +
        "." +
        extension;

      return uniqueFileName;
    },
  },
});

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

export const multerUpload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.split(".").pop()?.toLowerCase() || "";
    if (
      ALLOWED_MIME_TYPES.has(file.mimetype) &&
      ALLOWED_EXTENSIONS.has(ext)
    ) {
      return cb(null, true);
    }
    return cb(
      new Error("Invalid file type. Only JPEG, PNG, and WEBP images are allowed.")
    );
  },
});

export const podMemoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.split(".").pop()?.toLowerCase() || "";
    if (
      ALLOWED_MIME_TYPES.has(file.mimetype) &&
      ALLOWED_EXTENSIONS.has(ext)
    ) {
      return cb(null, true);
    }
    return cb(
      new Error("Invalid file type. Only JPEG, PNG, and WEBP images are allowed.")
    );
  },
});
