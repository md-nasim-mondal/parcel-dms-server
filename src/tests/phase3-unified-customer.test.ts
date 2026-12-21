import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app";
import { connectRedis, redisClient } from "../app/config/redis.config";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { IsActive, Role } from "../app/modules/user/user.interface";
import { User } from "../app/modules/user/user.model";

describe("Phase 3 Unified Customer Role, Guest Claiming, Address Book & Super Admin Oversight", () => {
  let customerACookie = "";
  let customerBCookie = "";
  let legacySenderCookie = "";
  let adminCookie = "";
  let superAdminCookie = "";
  let customerAId = "";
  let parcelABId = "";

  const password = "TestPassword1!";

  beforeAll(async () => {
    await connectRedis();
    await mongoose.connect(process.env.DB_URL || "mongodb://127.0.0.1:27019/parcel-dms-vitest", {
      dbName: "parcel-dms-vitest-p3",
    });
    await Promise.all([User.deleteMany({}), Parcel.deleteMany({})]);

    const hashedPassword = await bcryptjs.hash(password, 4);
    const [custA] = await User.create([
      {
        name: "Customer Alpha",
        email: "p3.alpha@swiftdrop.local",
        password: hashedPassword,
        phone: "01710000001",
        defaultAddress: "Banani, Dhaka",
        role: Role.CUSTOMER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p3.alpha@swiftdrop.local" }],
      },
      {
        name: "Customer Beta",
        email: "p3.beta@swiftdrop.local",
        password: hashedPassword,
        phone: "01710000002",
        defaultAddress: "Dhanmondi, Dhaka",
        role: Role.CUSTOMER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p3.beta@swiftdrop.local" }],
      },
      {
        name: "Legacy Sender",
        email: "p3.legacy@swiftdrop.local",
        password: hashedPassword,
        phone: "01710000003",
        defaultAddress: "Mirpur, Dhaka",
        role: Role.SENDER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p3.legacy@swiftdrop.local" }],
      },
      {
        name: "P3 Admin",
        email: "p3.admin@swiftdrop.local",
        password: hashedPassword,
        role: Role.ADMIN,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p3.admin@swiftdrop.local" }],
      },
      {
        name: "P3 Super Admin",
        email: "p3.superadmin@swiftdrop.local",
        password: hashedPassword,
        role: Role.SUPER_ADMIN,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p3.superadmin@swiftdrop.local" }],
      },
    ]);

    customerAId = custA._id.toString();

    const loginAs = async (email: string) => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      expect(res.status).toBe(200);
      return (res.headers["set-cookie"] as unknown as string[])
        .map((c) => c.split(";")[0])
        .join("; ");
    };

    customerACookie = await loginAs("p3.alpha@swiftdrop.local");
    customerBCookie = await loginAs("p3.beta@swiftdrop.local");
    legacySenderCookie = await loginAs("p3.legacy@swiftdrop.local");
    adminCookie = await loginAs("p3.admin@swiftdrop.local");
    superAdminCookie = await loginAs("p3.superadmin@swiftdrop.local");
  });

  afterAll(async () => {
    await Promise.all([User.deleteMany({}), Parcel.deleteMany({})]);
    await mongoose.disconnect();
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
  });

  it("allows a single customer to both send and receive parcels", async () => {
    // Customer A sends to Customer B
    const sendRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", customerACookie)
      .send({
        receiverName: "Customer Beta",
        receiverPhone: "01710000002",
        receiverEmail: "p3.beta@swiftdrop.local",
        pickupAddress: "Banani, Dhaka",
        deliveryAddress: "Dhanmondi, Dhaka",
        weight: 1.5,
      });

    expect(sendRes.status).toBe(201);
    parcelABId = sendRes.body.data._id;
    expect(sendRes.body.data.sender._id || sendRes.body.data.sender).toBe(customerAId);
    expect(sendRes.body.data.receiver.email).toBe("p3.beta@swiftdrop.local");

    // Customer B (same CUSTOMER role) also sends a parcel back to Customer A
    const sendBackRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", customerBCookie)
      .send({
        receiverName: "Customer Alpha",
        receiverPhone: "01710000001",
        receiverEmail: "p3.alpha@swiftdrop.local",
        pickupAddress: "Dhanmondi, Dhaka",
        deliveryAddress: "Banani, Dhaka",
        weight: 1,
      });

    expect(sendBackRes.status).toBe(201);

    // Customer A sees both outgoing (/me) and incoming (/me/incoming) + unified /stats/customer
    const [outRes, inRes, statsRes] = await Promise.all([
      request(app).get("/api/v1/parcels/me").set("Cookie", customerACookie),
      request(app).get("/api/v1/parcels/me/incoming").set("Cookie", customerACookie),
      request(app).get("/api/v1/stats/customer").set("Cookie", customerACookie),
    ]);

    expect(outRes.status).toBe(200);
    expect(outRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(inRes.status).toBe(200);
    expect(inRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.outgoing.total).toBeGreaterThanOrEqual(1);
    expect(statsRes.body.data.incoming.total).toBeGreaterThanOrEqual(1);
  });

  it("maintains backward compatibility for legacy sender accounts", async () => {
    const res = await request(app)
      .get("/api/v1/stats/customer")
      .set("Cookie", legacySenderCookie);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it("links guest-receiver parcels ONLY after OTP email verification", async () => {
    const guestEmail = "p3.guestclaim@swiftdrop.local";
    const guestParcelRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", customerACookie)
      .send({
        receiverName: "Future Customer",
        receiverPhone: "01799998888",
        receiverEmail: guestEmail,
        pickupAddress: "Banani, Dhaka",
        deliveryAddress: "Uttara, Dhaka",
        weight: 1,
      });

    expect(guestParcelRes.status).toBe(201);
    const guestParcelId = guestParcelRes.body.data._id;
    expect(guestParcelRes.body.data.receiver).toBeNull();

    // Register without role -> defaults to customer, isVerified: false
    const regRes = await request(app).post("/api/v1/auth/register").send({
      name: "Future Customer",
      email: guestEmail,
      phone: "01799998888",
      defaultAddress: "Uttara Sector 7, Dhaka",
      password,
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.role).toBe(Role.CUSTOMER);

    // Before OTP verification, parcel must still be unclaimed
    const beforeClaim = await Parcel.findById(guestParcelId);
    expect(beforeClaim?.receiver).toBeNull();

    // Seed OTP in Redis and verify
    await redisClient.set(`otp:${guestEmail}`, "654321", { EX: 120 });
    const verifyRes = await request(app)
      .post("/api/v1/otp/verify")
      .send({ email: guestEmail, otp: "654321" });
    expect(verifyRes.status).toBe(200);

    // After verified OTP, parcel is safely linked to the newly verified customer
    const claimedUser = await User.findOne({ email: guestEmail });
    const afterClaim = await Parcel.findById(guestParcelId);
    expect(afterClaim?.receiver?.toString()).toBe(claimedUser?._id.toString());
  });

  it("supports Customer Address Book CRUD", async () => {
    const addRes = await request(app)
      .post("/api/v1/users/me/addresses")
      .set("Cookie", customerACookie)
      .send({
        label: "Warehouse",
        address: "Plot 45, Tejgaon Industrial Area, Dhaka",
        city: "Dhaka",
        isDefault: true,
      });

    expect(addRes.status).toBe(201);
    expect(addRes.body.data.length).toBe(1);
    const addrId = addRes.body.data[0]._id;

    const getRes = await request(app)
      .get("/api/v1/users/me/addresses")
      .set("Cookie", customerACookie);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data[0].label).toBe("Warehouse");

    const delRes = await request(app)
      .delete(`/api/v1/users/me/addresses/${addrId}`)
      .set("Cookie", customerACookie);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.length).toBe(0);
  });

  it("restricts Super Admin oversight to SUPER_ADMIN only and enforces cross-customer isolation", async () => {
    const [superRes, adminRes, custRes, crossRes] = await Promise.all([
      request(app).get("/api/v1/stats/super-admin").set("Cookie", superAdminCookie),
      request(app).get("/api/v1/stats/super-admin").set("Cookie", adminCookie),
      request(app).get("/api/v1/stats/super-admin").set("Cookie", customerACookie),
      request(app)
        .get(`/api/v1/parcels/status-log/${parcelABId}`)
        .set("Cookie", legacySenderCookie),
    ]);

    expect(superRes.status).toBe(200);
    expect(superRes.body.data.admins.length).toBeGreaterThanOrEqual(2);
    expect(adminRes.status).toBe(403);
    expect(custRes.status).toBe(403);
    expect(crossRes.status).toBe(403);
  });
});
