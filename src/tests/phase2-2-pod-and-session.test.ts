import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../app";
import * as cloudinaryConfig from "../app/config/cloudinary.config";
import { connectRedis, redisClient } from "../app/config/redis.config";
import { RedisSessionStore } from "../app/config/redisSessionStore";
import { ParcelStatus } from "../app/modules/parcel/parcel.interface";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { IsActive, Role } from "../app/modules/user/user.interface";
import { User } from "../app/modules/user/user.model";

describe("Phase 2.2 Persistent POD Storage & Redis Session Store", () => {
  let senderCookie = "";
  let adminCookie = "";
  let courierCookie = "";
  let courierId = "";

  const password = "TestPassword1!";
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);

  beforeAll(async () => {
    await connectRedis();
    await mongoose.connect(process.env.DB_URL!, {
      dbName: "parcel-dms-vitest-p22",
    });
    await Promise.all([User.deleteMany({}), Parcel.deleteMany({})]);

    const hashedPassword = await bcryptjs.hash(password, 4);
    const [sender, admin, courier] = await User.create([
      {
        name: "P22 Sender",
        email: "p22.sender@swiftdrop.local",
        password: hashedPassword,
        phone: "01711111111",
        defaultAddress: "Dhanmondi, Dhaka",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p22.sender@swiftdrop.local" }],
      },
      {
        name: "P22 Admin",
        email: "p22.admin@swiftdrop.local",
        password: hashedPassword,
        role: Role.ADMIN,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p22.admin@swiftdrop.local" }],
      },
      {
        name: "P22 Courier",
        email: "p22.courier@swiftdrop.local",
        password: hashedPassword,
        phone: "01733333333",
        role: Role.DELIVERY_PERSONNEL,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p22.courier@swiftdrop.local" }],
      },
    ]);

    courierId = courier._id.toString();

    const login = async (email: string) => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      return res.headers["set-cookie"] as unknown as string;
    };

    senderCookie = await login(sender.email);
    adminCookie = await login(admin.email);
    courierCookie = await login(courier.email);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await Promise.all([User.deleteMany({}), Parcel.deleteMany({})]);
    if (redisClient.isOpen) await redisClient.quit();
    await mongoose.disconnect();
  });

  const createOutForDeliveryParcel = async () => {
    const createRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderCookie)
      .send({
        receiverName: "POD Guest",
        receiverPhone: "01799999999",
        deliveryAddress: "Uttara, Dhaka",
        weight: 1,
      });
    const parcelId = createRes.body.data._id;
    await request(app)
      .patch(`/api/v1/parcels/assign-pickup/${parcelId}`)
      .set("Cookie", adminCookie)
      .send({ pickupPersonnelId: courierId });
    await request(app)
      .patch(`/api/v1/delivery/tasks/${parcelId}/pickup-confirm`)
      .set("Cookie", courierCookie);
    await request(app)
      .patch(`/api/v1/delivery/tasks/${parcelId}/progress`)
      .set("Cookie", courierCookie)
      .send({ status: ParcelStatus.AT_HUB });
    await request(app)
      .patch(`/api/v1/delivery/tasks/${parcelId}/progress`)
      .set("Cookie", courierCookie)
      .send({ status: ParcelStatus.OUT_FOR_DELIVERY });
    return parcelId;
  };

  it("persists real Cloudinary POD URL when configured and handles upload failure without completing delivery", async () => {
    const parcelId = await createOutForDeliveryParcel();

    vi.spyOn(cloudinaryConfig, "isCloudinaryConfigured").mockReturnValue(true);
    const uploadSpy = vi
      .spyOn(cloudinaryConfig, "uploadBufferToCloudinary")
      .mockRejectedValueOnce(new Error("Cloudinary network timeout"));

    const failedUploadRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .attach("photo", pngHeader, "pod.png");

    expect(failedUploadRes.status).toBe(502);
    expect((await Parcel.findById(parcelId))?.currentStatus).toBe(
      ParcelStatus.OUT_FOR_DELIVERY
    );

    uploadSpy.mockResolvedValueOnce({
      secure_url: "https://res.cloudinary.com/demo/image/upload/v1/swiftdrop/pod/test.png",
      public_id: "swiftdrop/pod/test",
    } as never);

    const successRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .attach("photo", pngHeader, "pod.png");

    expect(successRes.status).toBe(200);
    expect(successRes.body.data.currentStatus).toBe(ParcelStatus.DELIVERED);
    expect(successRes.body.data.pod.photoUrl).toBe(
      "https://res.cloudinary.com/demo/image/upload/v1/swiftdrop/pod/test.png"
    );
    expect(successRes.body.data.pod.photoPublicId).toBe("swiftdrop/pod/test");
  });

  it("cleans up uploaded Cloudinary asset if DB update fails after upload", async () => {
    const parcelId = await createOutForDeliveryParcel();

    vi.spyOn(cloudinaryConfig, "isCloudinaryConfigured").mockReturnValue(true);
    vi.spyOn(cloudinaryConfig, "uploadBufferToCloudinary").mockResolvedValueOnce({
      secure_url: "https://res.cloudinary.com/demo/image/upload/v1/swiftdrop/pod/orphan.png",
      public_id: "swiftdrop/pod/orphan",
    } as never);
    const cleanupSpy = vi
      .spyOn(cloudinaryConfig, "deleteAssetFromCloudinary")
      .mockResolvedValueOnce(undefined);

    vi.spyOn(Parcel, "findOneAndUpdate").mockRejectedValueOnce(
      new Error("Simulated DB write failure")
    );

    const res = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .attach("photo", pngHeader, "pod.png");

    expect(res.status).toBe(500);
    expect(cleanupSpy).toHaveBeenCalledWith("swiftdrop/pod/orphan");
  });

  it("stores, retrieves, and destroys sessions in RedisSessionStore", async () => {
    const store = new RedisSessionStore({ prefix: "test_sess:", ttlSeconds: 60 });
    const sid = `sid-${Date.now()}`;
    const sampleSession = {
      cookie: { originalMaxAge: 60000 },
      passport: { user: "12345" },
    } as never;

    await new Promise<void>((resolve, reject) => {
      store.set(sid, sampleSession, (err) => (err ? reject(err) : resolve()));
    });

    const loaded = await new Promise<unknown>((resolve, reject) => {
      store.get(sid, (err, sess) => (err ? reject(err) : resolve(sess)));
    });
    expect((loaded as { passport?: { user?: string } })?.passport?.user).toBe("12345");

    await new Promise<void>((resolve, reject) => {
      store.destroy(sid, (err) => (err ? reject(err) : resolve()));
    });

    const afterDestroy = await new Promise<unknown>((resolve, reject) => {
      store.get(sid, (err, sess) => (err ? reject(err) : resolve(sess)));
    });
    expect(afterDestroy).toBeNull();
  });
});
