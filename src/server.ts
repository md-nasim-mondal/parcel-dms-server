import { Server } from "http";
import type { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import app from "./app";
import { envVars } from "./app/config/env";
import { connectRedis } from "./app/config/redis.config";
import { seedDemoAccounts } from "./app/utils/seedDemoAccounts";
import { seedSuperAdmin } from "./app/utils/seedSuperAdmin";

let server: Server;
let initPromise: Promise<void> | null = null;

export const ensureServerReady = async (): Promise<void> => {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (!initPromise) {
    initPromise = (async () => {
      await connectRedis();
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(envVars.DB_URL, {
          dbName: "parcel-dms-db",
          serverSelectionTimeoutMS: 8000,
        });
        console.log("Connected to DB!!");
      }
      await seedSuperAdmin();
      await seedDemoAccounts();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
};

// Vercel serverless handler: ensure DB/Redis/seed initialization before Express routes
const vercelHandler = async (req: Request, res: Response, next?: NextFunction) => {
  try {
    await ensureServerReady();
    return (app as unknown as (req: Request, res: Response, next?: NextFunction) => void)(req, res, next);
  } catch (error) {
    console.error("Serverless handler error:", error);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Server initialization failed",
      });
    }
  }
};

// Start HTTP listener only when running outside Vercel serverless runtime
if (!process.env.VERCEL) {
  (async () => {
    try {
      await ensureServerReady();
      server = app.listen(envVars.PORT, () => {
        console.log(`Server is listening to port ${envVars.PORT}`);
      });
    } catch (error) {
      console.error("Failed to start server:", error);
    }
  })();
}

process.on("SIGTERM", () => {
  console.log("SIGTERM signal received... Server shutting down..");
  if (server) {
    server.close(() => process.exit(1));
  } else {
    process.exit(1);
  }
});

process.on("SIGINT", () => {
  console.log("SIGINT signal received... Server shutting down..");
  if (server) {
    server.close(() => process.exit(1));
  } else {
    process.exit(1);
  }
});

process.on("unhandledRejection", (err) => {
  console.log("Unhandled Rejection detected...", err);
  if (!process.env.VERCEL) {
    if (server) {
      server.close(() => process.exit(1));
    } else {
      process.exit(1);
    }
  }
});

process.on("uncaughtException", (err) => {
  console.log("Uncaught Exception detected...", err);
  if (!process.env.VERCEL) {
    if (server) {
      server.close(() => process.exit(1));
    } else {
      process.exit(1);
    }
  }
});

export default vercelHandler;
