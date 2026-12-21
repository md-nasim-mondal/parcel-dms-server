import { Server } from "http";
import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";

let server: Server;
let initPromise: Promise<void> | null = null;
let seededOnce = false;

export const ensureServerReady = async (): Promise<void> => {
  if (mongoose.connection.readyState === 1 && seededOnce) {
    return;
  }
  if (!initPromise) {
    initPromise = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { envVars } = require("./app/config/env");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { connectRedis } = require("./app/config/redis.config");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { seedSuperAdmin } = require("./app/utils/seedSuperAdmin");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { seedDemoAccounts } = require("./app/utils/seedDemoAccounts");

      await Promise.all([
        connectRedis(),
        mongoose.connection.readyState !== 1
          ? mongoose
              .connect(envVars.DB_URL, {
                dbName: "parcel-dms-db",
                serverSelectionTimeoutMS: 5000,
              })
              .then(() => console.log("Connected to DB!!"))
          : Promise.resolve(),
      ]);

      if (!seededOnce) {
        seededOnce = true;
        await seedSuperAdmin();
        await seedDemoAccounts();
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
};

// Vercel serverless handler: lazy-load app inside try/catch so boot errors
// never produce an opaque 500 FUNCTION_INVOCATION_FAILED without diagnostics.
const vercelHandler = async (req: Request, res: Response, next?: NextFunction) => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require("./app").default;
    if (req.method !== "OPTIONS" && req.url !== "/") {
      await ensureServerReady();
    }
    return (
      app as (req: Request, res: Response, next?: NextFunction) => void
    )(req, res, next);
  } catch (error) {
    console.error("Serverless handler error:", error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.end(
        JSON.stringify({
          success: false,
          message:
            error instanceof Error
              ? error.message
              : "Server initialization failed",
        })
      );
    }
  }
};

// Start HTTP listener only when running outside Vercel serverless runtime
if (!process.env.VERCEL) {
  (async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const app = require("./app").default;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { envVars } = require("./app/config/env");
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
