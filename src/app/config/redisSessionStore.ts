import session from "express-session";
import { redisClient } from "./redis.config";

export class RedisSessionStore extends session.Store {
  private readonly prefix: string;
  private readonly ttlSeconds: number;

  constructor(options?: { prefix?: string; ttlSeconds?: number }) {
    super();
    this.prefix = options?.prefix || "sess:";
    this.ttlSeconds = options?.ttlSeconds || 600;
  }

  private getKey(sid: string): string {
    return `${this.prefix}${sid}`;
  }

  get(
    sid: string,
    callback: (err?: unknown, session?: session.SessionData | null) => void
  ): void {
    if (!redisClient.isOpen) {
      return callback(null, null);
    }
    redisClient
      .get(this.getKey(sid))
      .then((raw) => {
        if (!raw) return callback(null, null);
        return callback(null, JSON.parse(raw) as session.SessionData);
      })
      .catch((err) => callback(err));
  }

  set(
    sid: string,
    sessionData: session.SessionData,
    callback?: (err?: unknown) => void
  ): void {
    if (!redisClient.isOpen) {
      return callback?.();
    }
    redisClient
      .set(this.getKey(sid), JSON.stringify(sessionData), {
        expiration: { type: "EX", value: this.ttlSeconds },
      })
      .then(() => callback?.())
      .catch((err) => callback?.(err));
  }

  destroy(sid: string, callback?: (err?: unknown) => void): void {
    if (!redisClient.isOpen) {
      return callback?.();
    }
    redisClient
      .del(this.getKey(sid))
      .then(() => callback?.())
      .catch((err) => callback?.(err));
  }
}
