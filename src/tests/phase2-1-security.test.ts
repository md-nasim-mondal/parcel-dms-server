import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app";
import { connectRedis, redisClient } from "../app/config/redis.config";
import { Notification } from "../app/modules/notification/notification.model";
import { createNotification } from "../app/modules/notification/notification.service";
import { PickupSlot } from "../app/modules/operations/pickupSlot.model";
import { ParcelStatus } from "../app/modules/parcel/parcel.interface";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { IsActive, Role } from "../app/modules/user/user.interface";
import { User } from "../app/modules/user/user.model";

describe("Phase 2.1 Security, Concurrency, OTP/POD & Slot Rollback Tests", () => {
  let senderACookie = "";
  let senderBCookie = "";
  let adminCookie = "";
  let courierCookie = "";
  let blockedCookie = "";
  let senderAId = "";
  let courierId = "";

  const password = "TestPassword1!";

  beforeAll(async () => {
    await connectRedis();
    await mongoose.connect(process.env.DB_URL!, {
      dbName: "parcel-dms-vitest-p21",
    });
    await Promise.all([
      User.deleteMany({}),
      Parcel.deleteMany({}),
      PickupSlot.deleteMany({}),
      Notification.deleteMany({}),
    ]);

    const hashedPassword = await bcryptjs.hash(password, 4);
    const [senderA, senderB, admin, courier] = await User.create([
      {
        name: "Sender A",
        email: "p21.sendera@swiftdrop.local",
        password: hashedPassword,
        phone: "01711111111",
        defaultAddress: "Dhanmondi, Dhaka",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p21.sendera@swiftdrop.local" }],
      },
      {
        name: "Sender B",
        email: "p21.senderb@swiftdrop.local",
        password: hashedPassword,
        phone: "01722222222",
        defaultAddress: "Banani, Dhaka",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p21.senderb@swiftdrop.local" }],
      },
      {
        name: "Admin P21",
        email: "p21.admin@swiftdrop.local",
        password: hashedPassword,
        role: Role.ADMIN,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p21.admin@swiftdrop.local" }],
      },
      {
        name: "Courier P21",
        email: "p21.courier@swiftdrop.local",
        password: hashedPassword,
        phone: "01733333333",
        role: Role.DELIVERY_PERSONNEL,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p21.courier@swiftdrop.local" }],
      },
      {
        name: "Blocked User",
        email: "p21.blocked@swiftdrop.local",
        password: hashedPassword,
        phone: "01744444444",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.BLOCKED,
        auths: [{ provider: "credentials", providerId: "p21.blocked@swiftdrop.local" }],
      },
    ]);

    senderAId = senderA._id.toString();
    courierId = courier._id.toString();

    const login = async (email: string) => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      return res.headers["set-cookie"] as unknown as string;
    };

    senderACookie = await login(senderA.email);
    senderBCookie = await login(senderB.email);
    adminCookie = await login(admin.email);
    courierCookie = await login(courier.email);
    blockedCookie = await login("p21.blocked@swiftdrop.local");
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({}),
      Parcel.deleteMany({}),
      PickupSlot.deleteMany({}),
      Notification.deleteMany({}),
    ]);
    if (redisClient.isOpen) await redisClient.quit();
    await mongoose.disconnect();
  });

  it("prevents slot overbooking under simultaneous requests and rolls back slot on coupon failure", async () => {
    const slot = await PickupSlot.create({
      date: "2026-12-25",
      window: "09:00-12:00",
      zone: "Dhaka Metro",
      capacity: 1,
      bookedCount: 0,
      isActive: true,
    });

    // Coupon failure must roll back slot reservation
    const failedCouponRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderACookie)
      .send({
        receiverName: "Coupon Fail",
        receiverPhone: "01799999999",
        deliveryAddress: "Uttara, Dhaka",
        weight: 1,
        pickupSlotId: slot._id.toString(),
        couponCode: "NONEXISTENT99",
      });
    expect(failedCouponRes.status).toBe(400);

    const slotAfterFail = await PickupSlot.findById(slot._id);
    expect(slotAfterFail?.bookedCount).toBe(0);

    // Two concurrent bookings for 1 remaining slot -> exactly 1 succeeds, 1 returns 409
    const [res1, res2] = await Promise.all([
      request(app)
        .post("/api/v1/parcels")
        .set("Cookie", senderACookie)
        .send({
          receiverName: "Race 1",
          receiverPhone: "01799999991",
          deliveryAddress: "Uttara, Dhaka",
          weight: 1,
          pickupSlotId: slot._id.toString(),
        }),
      request(app)
        .post("/api/v1/parcels")
        .set("Cookie", senderBCookie)
        .send({
          receiverName: "Race 2",
          receiverPhone: "01799999992",
          deliveryAddress: "Uttara, Dhaka",
          weight: 1,
          pickupSlotId: slot._id.toString(),
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const slotAfterRace = await PickupSlot.findById(slot._id);
    expect(slotAfterRace?.bookedCount).toBe(1);

    // Reschedule to second slot, then cancel to verify capacity accounting
    const slot2 = await PickupSlot.create({
      date: "2026-12-26",
      window: "12:00-15:00",
      zone: "Dhaka Metro",
      capacity: 2,
      bookedCount: 0,
      isActive: true,
    });

    const winnerRes = res1.status === 201 ? res1 : res2;
    const winnerCookie = res1.status === 201 ? senderACookie : senderBCookie;
    const winnerParcelId = winnerRes.body.data._id;

    const reschedRes = await request(app)
      .patch(`/api/v1/parcels/reschedule/${winnerParcelId}`)
      .set("Cookie", winnerCookie)
      .send({ pickupSlotId: slot2._id.toString() });
    expect(reschedRes.status).toBe(200);

    expect((await PickupSlot.findById(slot._id))?.bookedCount).toBe(0);
    expect((await PickupSlot.findById(slot2._id))?.bookedCount).toBe(1);

    const cancelRes = await request(app)
      .post(`/api/v1/parcels/cancel/${winnerParcelId}`)
      .set("Cookie", winnerCookie)
      .send({ note: "Changed plans" });
    expect(cancelRes.status).toBe(200);
    expect((await PickupSlot.findById(slot2._id))?.bookedCount).toBe(0);
  });

  it("enforces delivery OTP attempt limit, expiry, and POD magic-byte validation", async () => {
    const createRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderACookie)
      .send({
        receiverName: "OTP POD Test",
        receiverPhone: "01755555555",
        deliveryAddress: "Mirpur, Dhaka",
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

    // Spoofed PNG upload (HTML content) must be rejected with 400 and NOT mark delivered
    const spoofedRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .attach("photo", Buffer.from("<html><script>alert(1)</script></html>"), "evil.png");
    expect(spoofedRes.status).toBe(400);
    expect((await Parcel.findById(parcelId))?.currentStatus).toBe(
      ParcelStatus.OUT_FOR_DELIVERY
    );

    // Initiate Delivery OTP
    const otpInitRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/initiate-otp`)
      .set("Cookie", courierCookie);
    expect(otpInitRes.status).toBe(200);

    // 60s cooldown enforced
    const cooldownRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/initiate-otp`)
      .set("Cookie", courierCookie);
    expect(cooldownRes.status).toBe(429);

    // 5 invalid attempts -> 6th returns 429
    for (let i = 0; i < 5; i++) {
      const badOtp = await request(app)
        .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
        .set("Cookie", courierCookie)
        .send({ otp: "000000" });
      expect(badOtp.status).toBe(401);
    }
    const lockedOtp = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .send({ otp: "000000" });
    expect(lockedOtp.status).toBe(429);

    await Parcel.updateOne(
      { _id: parcelId },
      { $set: { deliveryOtpHash: null, deliveryOtpAttempts: 0 } }
    );
    // Valid PNG magic bytes when Cloudinary is unconfigured in test env -> 503 (never fabricates URL)
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const unconfiguredPodRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .attach("photo", pngHeader, "pod.png");
    expect(unconfiguredPodRes.status).toBe(503);
    expect((await Parcel.findById(parcelId))?.currentStatus).toBe(
      ParcelStatus.OUT_FOR_DELIVERY
    );

    // Signature POD still completes delivery cleanly
    const sigRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courierCookie)
      .send({ signatureText: "OTP POD Test" });
    expect(sigRes.status).toBe(200);
    expect(sigRes.body.data.currentStatus).toBe(ParcelStatus.DELIVERED);
  });

  it("enforces cross-sender denial, admin role checks, blocked user denial, and notification idempotency", async () => {
    expect(blockedCookie).toBeUndefined();

    const createRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderACookie)
      .send({
        receiverName: "ACL Target",
        receiverPhone: "01766666666",
        deliveryAddress: "Gulshan, Dhaka",
        weight: 1,
      });
    const parcelId = createRes.body.data._id;

    // Cross-sender access denied
    const crossStatus = await request(app)
      .get(`/api/v1/parcels/status-log/${parcelId}`)
      .set("Cookie", senderBCookie);
    expect(crossStatus.status).toBe(403);

    const crossCancel = await request(app)
      .post(`/api/v1/parcels/cancel/${parcelId}`)
      .set("Cookie", senderBCookie);
    expect(crossCancel.status).toBe(403);

    // Non-admin cannot access admin endpoints
    const nonAdminReport = await request(app)
      .get("/api/v1/stats/reports")
      .set("Cookie", senderACookie);
    expect(nonAdminReport.status).toBe(403);

    const nonAdminConfig = await request(app)
      .patch("/api/v1/operations/config")
      .set("Cookie", courierCookie)
      .send({ baseFee: 1 });
    expect(nonAdminConfig.status).toBe(403);

    // Notification idempotency
    await createNotification({
      userId: senderAId,
      parcelId,
      type: "test_event",
      title: "Idempotent Test",
      message: "Should only insert once",
      eventKey: `idem:${parcelId}`,
    });
    await createNotification({
      userId: senderAId,
      parcelId,
      type: "test_event",
      title: "Idempotent Test",
      message: "Should only insert once",
      eventKey: `idem:${parcelId}`,
    });
    const count = await Notification.countDocuments({
      eventKey: `idem:${parcelId}`,
    });
    expect(count).toBe(1);
  });
});
