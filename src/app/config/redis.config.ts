import { createClient } from "redis";
import { envVars } from "./env";

export const redisClient = createClient({
  ...(envVars.REDIS_USERNAME ? { username: envVars.REDIS_USERNAME } : {}),
  ...(envVars.REDIS_PASSWORD ? { password: envVars.REDIS_PASSWORD } : {}),
  socket: {
    host: envVars.REDIS_HOST,
    port: Number(envVars.REDIS_PORT),
    connectTimeout: 2500,
    reconnectStrategy: false,
  },
});

redisClient.on("error", (err) => console.log("Redis Client Error!", err));

export const connectRedis = async () => {
  try {
    if (!envVars.REDIS_HOST || !envVars.REDIS_PORT) {
      console.warn("Redis skipped: REDIS_HOST or REDIS_PORT not configured.");
      return;
    }
    if (!redisClient.isOpen) {
      await redisClient.connect();
      console.log("redis connected!");
    }
  } catch (error) {
    console.warn("Redis connection warning (continuing without Redis):", error);
  }
};
