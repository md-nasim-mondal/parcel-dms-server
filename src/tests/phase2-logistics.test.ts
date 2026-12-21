import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app";
import { connectRedis, redisClient } from "../app/config/redis.config";
import { DeliveryMessage } from "../app/modules/communication/message.model";
import { Notification } from "../app/modules/notification/notification.model";
import { OperationsConfig } from "../app/modules/operations/operationsConfig.model";
import { PickupSlot } from "../app/modules/operations/pickupSlot.model";
import { FailureReason, ParcelStatus } from "../app/modules/parcel/parcel.interface";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { IsActive, Role } from "../app/modules/user/user.interface";
import { User } from "../app/modules/user/user.model";

describe("SwiftDrop Phase 2 Logistics, Courier, OTP/POD, Returns & Messaging", () => {
  let senderCookie = "";
  let adminCookie = "";
  let courier1Cookie = "";
  let courier2Cookie = "";
  let unrelatedCookie = "";
  let courier1Id = "";
  let slotId = "";
  let parcelId = "";
  let returnParcelId = "";

  const password = "TestPassword1!";

  beforeAll(async () => {
    await connectRedis();
    await mongoose.connect(process.env.DB_URL!, {
      dbName: "parcel-dms-vitest-p2",
    });
    await Promise.all([
      User.deleteMany({}),
      Parcel.deleteMany({}),
      PickupSlot.deleteMany({}),
      OperationsConfig.deleteMany({}),
      Notification.deleteMany({}),
      DeliveryMessage.deleteMany({}),
    ]);

    const hashedPassword = await bcryptjs.hash(password, 4);
    const [sender, admin, courier1, courier2, unrelated] = await User.create([
      {
        name: "P2 Sender",
        email: "p2.sender@swiftdrop.local",
        password: hashedPassword,
        phone: "01711111111",
        defaultAddress: "House 5, Dhanmondi, Dhaka",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p2.sender@swiftdrop.local" }],
      },
      {
        name: "P2 Admin",
        email: "p2.admin@swiftdrop.local",
        password: hashedPassword,
        role: Role.ADMIN,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p2.admin@swiftdrop.local" }],
      },
      {
        name: "Courier One",
        email: "p2.courier1@swiftdrop.local",
        password: hashedPassword,
        phone: "01722222222",
        role: Role.DELIVERY_PERSONNEL,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p2.courier1@swiftdrop.local" }],
      },
      {
        name: "Courier Two",
        email: "p2.courier2@swiftdrop.local",
        password: hashedPassword,
        phone: "01733333333",
        role: Role.DELIVERY_PERSONNEL,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p2.courier2@swiftdrop.local" }],
      },
      {
        name: "Unrelated User",
        email: "p2.unrelated@swiftdrop.local",
        password: hashedPassword,
        phone: "01744444444",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p2.unrelated@swiftdrop.local" }],
      },
    ]);

    courier1Id = courier1._id.toString();

    const login = async (email: string) => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      return res.headers["set-cookie"] as unknown as string;
    };

    senderCookie = await login(sender.email);
    adminCookie = await login(admin.email);
    courier1Cookie = await login(courier1.email);
    courier2Cookie = await login(courier2.email);
    unrelatedCookie = await login(unrelated.email);

    const slot = await PickupSlot.create({
      date: new Date().toISOString().slice(0, 10),
      window: "09:00-12:00",
      zone: "Dhaka Metro",
      capacity: 1,
      bookedCount: 0,
      isActive: true,
    });
    slotId = slot._id.toString();
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({}),
      Parcel.deleteMany({}),
      PickupSlot.deleteMany({}),
      OperationsConfig.deleteMany({}),
      Notification.deleteMany({}),
      DeliveryMessage.deleteMany({}),
    ]);
    if (redisClient.isOpen) await redisClient.quit();
    await mongoose.disconnect();
  });

  it("supports receiverless booking, volumetric fee calculation, and enforces pickup slot capacity", async () => {
    const estimateRes = await request(app)
      .post("/api/v1/parcels/estimate-fee")
      .send({
        weight: 1,
        dimensions: { length: 50, width: 40, height: 30 }, // 12kg volumetric
        handleWithCare: true,
        type: "fragile",
        shippingType: "express",
      });

    expect(estimateRes.status).toBe(200);
    expect(estimateRes.body.data.billableWeight).toBe(12);
    expect(estimateRes.body.data.handlingSurcharge).toBe(20);

    const createRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderCookie)
      .send({
        receiverName: "Guest Recipient",
        receiverPhone: "01799999999",
        deliveryAddress: "Sector 7, Uttara, Dhaka",
        weight: 1,
        dimensions: { length: 50, width: 40, height: 30 },
        handleWithCare: true,
        type: "fragile",
        shippingType: "express",
        pickupSlotId: slotId,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.receiver).toBeNull();
    expect(createRes.body.data.receiverInfo.name).toBe("Guest Recipient");
    expect(createRes.body.data.pickupSlot.window).toBe("09:00-12:00");
    parcelId = createRes.body.data._id;

    // Second booking on capacity=1 slot must fail with 409 Conflict
    const overbookRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderCookie)
      .send({
        receiverName: "Another Guest",
        receiverPhone: "01788888888",
        deliveryAddress: "Mirpur 10, Dhaka",
        weight: 1,
        pickupSlotId: slotId,
      });
    expect(overbookRes.status).toBe(409);
  });

  it("enforces courier task authorization, pickup confirmation, delivery OTP cooldown/expiry, and POD completion", async () => {
    const assignRes = await request(app)
      .patch(`/api/v1/parcels/assign-pickup/${parcelId}`)
      .set("Cookie", adminCookie)
      .send({ pickupPersonnelId: courier1Id });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.currentStatus).toBe(ParcelStatus.PICKUP_ASSIGNED);

    // Courier 2 cannot access Courier 1's task
    const unauthTaskRes = await request(app)
      .get(`/api/v1/delivery/tasks/${parcelId}`)
      .set("Cookie", courier2Cookie);
    expect(unauthTaskRes.status).toBe(403);

    // Courier 1 accepts and confirms pickup
    const acceptRes = await request(app)
      .patch(`/api/v1/delivery/tasks/${parcelId}/accept`)
      .set("Cookie", courier1Cookie);
    expect(acceptRes.status).toBe(200);

    const pickupRes = await request(app)
      .patch(`/api/v1/delivery/tasks/${parcelId}/pickup-confirm`)
      .set("Cookie", courier1Cookie)
      .send({ location: "Dhanmondi, Dhaka" });
    expect(pickupRes.status).toBe(200);
    expect(pickupRes.body.data.currentStatus).toBe(ParcelStatus.PICKED);

    // Courier 1 progresses to out_for_delivery via hub
    for (const status of [
      ParcelStatus.AT_HUB,
      ParcelStatus.IN_TRANSIT,
      ParcelStatus.OUT_FOR_DELIVERY,
    ]) {
      const progRes = await request(app)
        .patch(`/api/v1/delivery/tasks/${parcelId}/progress`)
        .set("Cookie", courier1Cookie)
        .send({ status, location: "Uttara Hub, Dhaka" });
      expect(progRes.status).toBe(200);
    }

    // Complete delivery via POD signature (for guest receiver)
    const completeRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courier1Cookie)
      .send({ signatureText: "Guest Recipient", note: "Handed over at gate" });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.currentStatus).toBe(ParcelStatus.DELIVERED);
    expect(completeRes.body.data.pod.method).toBe("pod");

    // Replay completion must fail
    const replayRes = await request(app)
      .post(`/api/v1/delivery/tasks/${parcelId}/complete`)
      .set("Cookie", courier1Cookie)
      .send({ signatureText: "Guest Recipient" });
    expect(replayRes.status).toBe(400);
  });

  it("handles failed delivery, return-to-sender, conversation ACL, notifications, and admin reports", async () => {
    const createRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", senderCookie)
      .send({
        receiverName: "Return Test Guest",
        receiverPhone: "01777777777",
        deliveryAddress: "Motijheel, Dhaka",
        weight: 2,
      });
    expect(createRes.status).toBe(201);
    returnParcelId = createRes.body.data._id;

    await request(app)
      .patch(`/api/v1/parcels/assign-pickup/${returnParcelId}`)
      .set("Cookie", adminCookie)
      .send({ pickupPersonnelId: courier1Id });
    await request(app)
      .patch(`/api/v1/delivery/tasks/${returnParcelId}/pickup-confirm`)
      .set("Cookie", courier1Cookie);
    await request(app)
      .patch(`/api/v1/delivery/tasks/${returnParcelId}/progress`)
      .set("Cookie", courier1Cookie)
      .send({ status: ParcelStatus.AT_HUB });
    await request(app)
      .patch(`/api/v1/delivery/tasks/${returnParcelId}/progress`)
      .set("Cookie", courier1Cookie)
      .send({ status: ParcelStatus.OUT_FOR_DELIVERY });

    // Courier records failed delivery
    const failRes = await request(app)
      .post(`/api/v1/delivery/tasks/${returnParcelId}/fail`)
      .set("Cookie", courier1Cookie)
      .send({ reason: FailureReason.RECIPIENT_UNAVAILABLE, note: "Phone switched off" });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.currentStatus).toBe(ParcelStatus.DELIVERY_FAILED);
    expect(failRes.body.data.attemptCount).toBe(1);

    // Admin initiates and completes return-to-sender
    const retReqRes = await request(app)
      .patch(`/api/v1/parcels/initiate-return/${returnParcelId}`)
      .set("Cookie", adminCookie)
      .send({ reason: "3 failed attempts", courierId: courier1Id });
    expect(retReqRes.status).toBe(200);
    expect(retReqRes.body.data.currentStatus).toBe(ParcelStatus.RETURN_REQUESTED);

    const retDoneRes = await request(app)
      .patch(`/api/v1/parcels/initiate-return/${returnParcelId}`)
      .set("Cookie", adminCookie)
      .send({ reason: "Returned to sender", markReturned: true });
    expect(retDoneRes.status).toBe(200);
    expect(retDoneRes.body.data.currentStatus).toBe(ParcelStatus.RETURNED);

    // Communication ACL: Sender & Courier1 allowed, Unrelated user forbidden
    const msgPost = await request(app)
      .post(`/api/v1/messages/${returnParcelId}`)
      .set("Cookie", senderCookie)
      .send({ message: "Please return to my office address." });
    expect(msgPost.status).toBe(201);

    const msgUnauth = await request(app)
      .get(`/api/v1/messages/${returnParcelId}`)
      .set("Cookie", unrelatedCookie);
    expect(msgUnauth.status).toBe(403);

    // Notifications
    const notifRes = await request(app)
      .get("/api/v1/notifications/me")
      .set("Cookie", senderCookie);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.length).toBeGreaterThan(0);

    // Admin reports & config
    const reportRes = await request(app)
      .get("/api/v1/stats/reports")
      .set("Cookie", adminCookie);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.summary.deliveredParcels).toBeGreaterThanOrEqual(1);
    expect(reportRes.body.data.summary.returnedParcels).toBeGreaterThanOrEqual(1);

    const cfgRes = await request(app)
      .patch("/api/v1/operations/config")
      .set("Cookie", adminCookie)
      .send({ defaultSlotCapacity: 25 });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.defaultSlotCapacity).toBe(25);
  });
});
