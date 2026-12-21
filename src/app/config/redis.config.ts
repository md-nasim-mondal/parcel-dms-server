import { createClient } from "redis";
import { envVars } from "./env";

export const redisClient = createClient({
  ...(envVars.REDIS_USERNAME ? { username: envVars.REDIS_USERNAME } : {}),
  ...(envVars.REDIS_PASSWORD ? { password: envVars.REDIS_PASSWORD } : {}),
  socket: {
    host: envVars.REDIS_HOST,
    port: Number(envVars.REDIS_PORT),
  },
});

redisClient.on("error", (err) => console.log("Redis Client Error!", err));

export const connectRedis = async () => {
  if (!redisClient.isOpen) {
    await redisClient.connect();
    console.log("redis connected!");
  }
};
