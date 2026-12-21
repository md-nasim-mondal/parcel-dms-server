import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Request, Response } from "express";
import rateLimit from "express-rate-limit";
import expressSession from "express-session";
import helmet from "helmet";
import passport from "passport";
import { envVars } from "./app/config/env";
import { RedisSessionStore } from "./app/config/redisSessionStore";
import "./app/config/passport";
import { globalErrorHandler } from "./app/middlewares/globalErrorHandler";
import notFound from "./app/middlewares/notFound";
import { router } from "./app/routes";

const app = express();
app.set("trust proxy", 1);

const allowedOrigins = Array.from(
  new Set([
    envVars.FRONTEND_URL,
    ...envVars.CORS_ORIGINS,
    "https://swiftdrop-client.vercel.app",
    "https://parcel-dms.vercel.app",
    "http://localhost:3000",
    "http://localhost:5173",
  ])
);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
};

app.use(cors(corsOptions));
app.options("/{*splat}", cors(corsOptions));

const createLimiter = (windowMs: number, max: number, message: string) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => envVars.NODE_ENV === "test",
    message: { success: false, message },
  });

const authLimiter = createLimiter(
  15 * 60 * 1000,
  30,
  "Too many authentication attempts. Please try again later."
);
const otpLimiter = createLimiter(
  10 * 60 * 1000,
  15,
  "Too many OTP requests. Please try again later."
);
const trackingLimiter = createLimiter(
  5 * 60 * 1000,
  60,
  "Too many tracking requests. Please slow down."
);

app.use(helmet());
app.use(
  expressSession({
    name: "swiftdrop.sid",
    store: new RedisSessionStore({ prefix: "sess:", ttlSeconds: 600 }),
    secret: envVars.EXPRESS_SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    proxy: true,
    cookie: {
      maxAge: 10 * 60 * 1000, // 10 min OAuth handshake window
      httpOnly: true,
      secure: envVars.NODE_ENV === "production",
      sameSite: envVars.NODE_ENV === "production" ? "none" : "lax",
    },
  })
);
app.use(passport.initialize());
app.use(passport.session());
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/v1/auth/login", authLimiter);
app.use("/api/v1/auth/register", authLimiter);
app.use("/api/v1/auth/forgot-password", authLimiter);
app.use("/api/v1/auth/reset-password", authLimiter);
app.use("/api/v1/otp", otpLimiter);
app.use("/api/v1/parcels/tracking", trackingLimiter);

app.use("/api/v1", router);

app.get("/", (req: Request, res: Response) => {
  res.status(200).json({
    message: "Welcome to Parcel Delivery Management System Server!",
  });
});

app.use(globalErrorHandler);

app.use(notFound);

export default app;
