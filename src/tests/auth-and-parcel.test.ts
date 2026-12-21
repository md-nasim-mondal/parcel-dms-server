import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app";
import { connectRedis, redisClient } from "../app/config/redis.config";
import { Coupon } from "../app/modules/coupon/coupon.model";
import { DiscountType } from "../app/modules/coupon/coupon.interface";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { ParcelStatus } from "../app/modules/parcel/parcel.interface";
import { IsActive, Role } from "../app/modules/user/user.interface";
import { User } from "../app/modules/user/user.model";

describe("SwiftDrop Backend Security & Lifecycle Integration Tests", () => {
  let senderCookie = "";
  let receiverCookie = "";
  let otherReceiverCookie = "";
  let adminCookie = "";
  let deliveryPersonnelId = "";
  let createdParcelId = "";
  let createdTrackingId = "";

  const senderEmail = "sender.test@swiftdrop.local";
  const receiverEmail = "receiver.test@swiftdrop.local";
  const otherReceiverEmail = "other.receiver@swiftdrop.local";
  const password = "TestPassword1!";

  beforeAll(async () => {
    await connectRedis();
    await mongoose.connect(process.env.DB_URL!, {
      dbName: "parcel-dms-vitest",
    });
    await Promise.all([
      User.deleteMany({}),
      Parcel.deleteMany({}),
      Coupon.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({}),
      Parcel.deleteMany({}),
      Coupon.deleteMany({}),
    ]);
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
    await mongoose.disconnect();
  });

  it("sets Helmet headers and enforces explicit CORS origin allowlist", async () => {
    const allowedRes = await request(app)
      .get("/")
      .set("Origin", "https://swiftdrop-client.vercel.app");

    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers["access-control-allow-origin"]).toBe(
      "https://swiftdrop-client.vercel.app"
    );
    expect(allowedRes.headers["x-content-type-options"]).toBe("nosniff");

    const blockedRes = await request(app)
      .get("/")
      .set("Origin", "https://malicious.example.com");

    expect(blockedRes.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("registers sender without leaking password hash and enforces OTP brute-force limit", async () => {
    const regRes = await request(app).post("/api/v1/auth/register").send({
      name: "Test Sender",
      email: senderEmail,
      password,
      phone: "01711111111",
      defaultAddress: "House 10, Road 5, Dhanmondi, Dhaka",
      role: Role.SENDER,
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.password).toBeUndefined();

    const storedOtp = await redisClient.get(`otp:${senderEmail}`);
    expect(storedOtp).toMatch(/^\d{6}$/);

    // Brute-force 5 wrong attempts -> 6th attempt returns 429 and invalidates OTP
    for (let i = 0; i < 5; i++) {
      const badOtpRes = await request(app).post("/api/v1/otp/verify").send({
        email: senderEmail,
        otp: "000000",
      });
      expect(badOtpRes.status).toBe(401);
    }

    const lockedRes = await request(app).post("/api/v1/otp/verify").send({
      email: senderEmail,
      otp: storedOtp,
    });
    expect(lockedRes.status).toBe(429);

    // Resend OTP and verify legitimately
    const resendRes = await request(app).post("/api/v1/otp/send").send({
      email: senderEmail,
      name: "Test Sender",
    });
    expect(resendRes.status).toBe(200);

    const freshOtp = await redisClient.get(`otp:${senderEmail}`);
    const verifyRes = await request(app).post("/api/v1/otp/verify").send({
      email: senderEmail,
      otp: freshOtp,
    });
    expect(verifyRes.status).toBe(200);
  });

  it("prevents reset tokens from authenticating checkAuth routes and allows valid password reset", async () => {
    const forgotRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: senderEmail });
    expect(forgotRes.status).toBe(200);

    const senderDoc = await User.findOne({ email: senderEmail });
    const resetToken = jwt.sign(
      {
        userId: senderDoc!._id,
        email: senderEmail,
        role: Role.SENDER,
        purpose: "password-reset",
      },
      process.env.JWT_RESET_SECRET!,
      { expiresIn: "10m" }
    );

    // Must NOT work on checkAuth-protected /users/me via body or Bearer
    const bodyBypassRes = await request(app)
      .get("/api/v1/users/me")
      .send({ resetToken });
    expect(bodyBypassRes.status).toBe(403);

    const headerBypassRes = await request(app)
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${resetToken}`);
    expect(headerBypassRes.status).toBe(401);

    // Must work on /auth/reset-password
    const newPassword = "NewPassword1!";
    const resetRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({
        id: senderDoc!._id.toString(),
        resetToken,
        newPassword,
      });
    expect(resetRes.status).toBe(200);

    // Login with new password
    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email: senderEmail,
      password: newPassword,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.password).toBeUndefined();
    senderCookie = loginRes.headers["set-cookie"] as unknown as string;
  });

  it("completes parcel creation, atomic coupon usage, masked public tracking, admin assignment, and receiver delivery confirmation", async () => {
    // Provision verified receiver, other receiver, admin, and delivery personnel
    const regReceiver = await request(app).post("/api/v1/auth/register").send({
      name: "Test Receiver",
      email: receiverEmail,
      password,
      phone: "01722222222",
      defaultAddress: "Flat 4B, Block C, Banani, Dhaka",
      role: Role.RECEIVER,
    });
    expect(regReceiver.status).toBe(201);
    const receiverOtp = await redisClient.get(`otp:${receiverEmail}`);
    await request(app)
      .post("/api/v1/otp/verify")
      .send({ email: receiverEmail, otp: receiverOtp });
    const receiverLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: receiverEmail, password });
    receiverCookie = receiverLogin.headers["set-cookie"] as unknown as string;

    await request(app).post("/api/v1/auth/register").send({
      name: "Other Receiver",
      email: otherReceiverEmail,
      password,
      phone: "01733333333",
      defaultAddress: "Gulshan 2, Dhaka",
      role: Role.RECEIVER,
    });
    const otherOtp = await redisClient.get(`otp:${otherReceiverEmail}`);
    await request(app)
      .post("/api/v1/otp/verify")
      .send({ email: otherReceiverEmail, otp: otherOtp });
    const otherLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: otherReceiverEmail, password });
    otherReceiverCookie = otherLogin.headers["set-cookie"] as unknown as string;

    // Seed admin directly in isolated test DB and login
    const bcryptjs = await import("bcryptjs");
    const hashedPassword = await bcryptjs.default.hash(password, 4);
    await User.create({
      name: "Test Admin",
      email: "admin.test@swiftdrop.local",
      password: hashedPassword,
      role: Role.ADMIN,
      isVerified: true,
      isActive: IsActive.ACTIVE,
      auths: [{ provider: "credentials", providerId: "admin.test@swiftdrop.local" }],
    });
    const adminLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "admin.test@swiftdrop.local", password });
    adminCookie = adminLogin.headers["set-cookie"] as unknown as string;

    const courierRes = await request(app)
      .post("/api/v1/users/create-delivery-personnel")
      .set("Cookie", adminCookie)
      .send({
        name: "Test Courier",
        email: "courier.test@swiftdrop.local",
        password,
        phone: "01744444444",
        role: Role.DELIVERY_PERSONNEL,
      });
    expect(courierRes.status).toBe(201);
    expect(courierRes.body.data.password).toBeUndefined();
    deliveryPersonnelId = courierRes.body.data._id;
    await User.updateOne({ _id: deliveryPersonnelId }, { isVerified: true });

    // Create coupon with usageLimit = 1
    await Coupon.create({
      code: "TEST10",
      discountType: DiscountType.FIXED,
      discountValue: 20,
      expiresAt: new Date(Date.now() + 86400000),
      isActive: true,
      usageLimit: 1,
      usedCount: 0,
    });

    // Sender creates parcel with coupon
    const createRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderCookie)
      .send({
        receiverEmail,
        weight: 1,
        type: "package",
        shippingType: "standard",
        couponCode: "TEST10",
        pickupAddress: "House 10, Road 5, Dhanmondi, Dhaka",
        deliveryAddress: "Flat 4B, Block C, Banani, Dhaka",
      });

    expect(createRes.status).toBe(201);
    createdParcelId = createRes.body.data._id;
    createdTrackingId = createRes.body.data.trackingId;

    // Second parcel with same exhausted coupon must fail
    const secondCouponRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderCookie)
      .send({
        receiverEmail,
        weight: 1,
        couponCode: "TEST10",
      });
    expect(secondCouponRes.status).toBe(400);

    // Public tracking masks street address and omits staff names
    const trackRes = await request(app).get(
      `/api/v1/parcels/tracking/${createdTrackingId}`
    );
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.pickupAddress).not.toContain("House 10");
    expect(trackRes.body.data.deliveryAddress).not.toContain("Flat 4B");
    expect(trackRes.body.data.statusLog[0].updatedBy).toBeUndefined();

    // Admin advances status and assigns courier without duplicate entries
    for (const status of [
      ParcelStatus.APPROVED,
      ParcelStatus.PICKED,
      ParcelStatus.DISPATCHED,
      ParcelStatus.IN_TRANSIT,
    ]) {
      const patchRes = await request(app)
        .patch(`/api/v1/parcels/delivery-status/${createdParcelId}`)
        .set("Cookie", adminCookie)
        .send({
          currentStatus: status,
          deliveryPersonnelId,
          currentLocation: "Dhaka Hub",
        });
      expect(patchRes.status).toBe(200);
    }

    const updatedParcel = await Parcel.findById(createdParcelId);
    expect(updatedParcel?.deliveryPersonnel?.length).toBe(1);

    // Other receiver cannot confirm delivery
    const unauthorizedConfirm = await request(app)
      .patch(`/api/v1/parcels/confirm/${createdParcelId}`)
      .set("Cookie", otherReceiverCookie);
    expect(unauthorizedConfirm.status).toBe(403);

    // Actual receiver confirms delivery
    const confirmRes = await request(app)
      .patch(`/api/v1/parcels/confirm/${createdParcelId}`)
      .set("Cookie", receiverCookie);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.currentStatus).toBe(ParcelStatus.DELIVERED);
  });

  it("handles regex special characters safely in QueryBuilder search", async () => {
    const res = await request(app)
      .get("/api/v1/parcels/me")
      .query({ searchTerm: "([a-z]+)+$" })
      .set("Cookie", senderCookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});
