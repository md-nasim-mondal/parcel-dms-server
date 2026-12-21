import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app";
import { connectRedis, redisClient } from "../app/config/redis.config";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { claimGuestParcelsForUser } from "../app/modules/parcel/parcel.utils";
import { IsActive, Role } from "../app/modules/user/user.interface";
import { User } from "../app/modules/user/user.model";

describe("Phase 3.1 Independent Security, Guest Claiming & Role Isolation Verification", () => {
  let customerACookie = "";
  let customerBCookie = "";
  let courierCookie = "";
  let adminCookie = "";
  const password = "TestPassword1!";

  beforeAll(async () => {
    await connectRedis();
    await mongoose.connect(process.env.DB_URL || "mongodb://127.0.0.1:27019/parcel-dms-vitest", {
      dbName: "parcel-dms-vitest-p31",
    });
    await Promise.all([User.deleteMany({}), Parcel.deleteMany({})]);

    const hashedPassword = await bcryptjs.hash(password, 4);
    await User.create([
      {
        name: "P31 Customer A",
        email: "p31.a@swiftdrop.local",
        password: hashedPassword,
        phone: "01740000001",
        defaultAddress: "Banani, Dhaka",
        role: Role.CUSTOMER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p31.a@swiftdrop.local" }],
      },
      {
        name: "P31 Customer B",
        email: "p31.b@swiftdrop.local",
        password: hashedPassword,
        phone: "01740000002",
        defaultAddress: "Gulshan, Dhaka",
        role: Role.CUSTOMER,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p31.b@swiftdrop.local" }],
      },
      {
        name: "P31 Courier",
        email: "p31.courier@swiftdrop.local",
        password: hashedPassword,
        phone: "01740000003",
        role: Role.DELIVERY_PERSONNEL,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p31.courier@swiftdrop.local" }],
      },
      {
        name: "P31 Admin",
        email: "p31.admin@swiftdrop.local",
        password: hashedPassword,
        role: Role.ADMIN,
        isVerified: true,
        isActive: IsActive.ACTIVE,
        auths: [{ provider: "credentials", providerId: "p31.admin@swiftdrop.local" }],
      },
    ]);

    const loginAs = async (email: string) => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      expect(res.status).toBe(200);
      return (res.headers["set-cookie"] as unknown as string[])
        .map((c) => c.split(";")[0])
        .join("; ");
    };

    customerACookie = await loginAs("p31.a@swiftdrop.local");
    customerBCookie = await loginAs("p31.b@swiftdrop.local");
    courierCookie = await loginAs("p31.courier@swiftdrop.local");
    adminCookie = await loginAs("p31.admin@swiftdrop.local");
  });

  afterAll(async () => {
    await Promise.all([User.deleteMany({}), Parcel.deleteMany({})]);
    await mongoose.disconnect();
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
  });

  it("prevents an attacker from claiming a guest parcel by supplying the victim's unverified phone number", async () => {
    const victimPhone = "01788887777";
    const guestParcelRes = await request(app)
      .post("/api/v1/parcels")
      .set("Cookie", customerACookie)
      .send({
        receiverName: "Victim Guest",
        receiverPhone: victimPhone,
        receiverEmail: "victim.guest@swiftdrop.local",
        pickupAddress: "Banani, Dhaka",
        deliveryAddress: "Mirpur, Dhaka",
        weight: 1,
      });

    expect(guestParcelRes.status).toBe(201);
    const parcelId = guestParcelRes.body.data._id;

    // Attacker registers with their own email but victim's phone number
    const attackerEmail = "attacker.p31@swiftdrop.local";
    const regRes = await request(app).post("/api/v1/auth/register").send({
      name: "Attacker",
      email: attackerEmail,
      phone: victimPhone,
      defaultAddress: "Uttara, Dhaka",
      password,
    });
    expect(regRes.status).toBe(201);

    await redisClient.set(`otp:${attackerEmail}`, "112233", { EX: 120 });
    const verifyRes = await request(app)
      .post("/api/v1/otp/verify")
      .send({ email: attackerEmail, otp: "112233" });
    expect(verifyRes.status).toBe(200);

    // Victim's parcel MUST remain unclaimed because phone is unverified
    const parcelAfter = await Parcel.findById(parcelId);
    expect(parcelAfter?.receiver).toBeNull();
  });

  it("claims multiple eligible guest parcels once and handles concurrent claiming safely", async () => {
    const multiEmail = "multi.guest.p31@swiftdrop.local";
    const [p1, p2] = await Promise.all([
      request(app)
        .post("/api/v1/parcels")
        .set("Cookie", customerACookie)
        .send({
          receiverName: "Multi Guest",
          receiverPhone: "01755551111",
          receiverEmail: multiEmail,
          pickupAddress: "Banani, Dhaka",
          deliveryAddress: "Dhanmondi, Dhaka",
          weight: 1,
        }),
      request(app)
        .post("/api/v1/parcels")
        .set("Cookie", customerACookie)
        .send({
          receiverName: "Multi Guest",
          receiverPhone: "01755551111",
          receiverEmail: multiEmail,
          pickupAddress: "Banani, Dhaka",
          deliveryAddress: "Dhanmondi, Dhaka",
          weight: 2,
        }),
    ]);

    expect(p1.status).toBe(201);
    expect(p2.status).toBe(201);

    const user = await User.create({
      name: "Multi Guest",
      email: multiEmail,
      phone: "01755551111",
      role: Role.CUSTOMER,
      isVerified: true,
    });

    // Concurrent claiming calls
    const [c1, c2] = await Promise.all([
      claimGuestParcelsForUser(user._id, multiEmail, "01755551111"),
      claimGuestParcelsForUser(user._id, multiEmail, "01755551111"),
    ]);

    expect(c1 + c2).toBe(2);

    // Duplicate claiming returns 0
    const c3 = await claimGuestParcelsForUser(user._id, multiEmail, "01755551111");
    expect(c3).toBe(0);
  });

  it("enforces Address Book ownership isolation and payload validation", async () => {
    const invalidRes = await request(app)
      .post("/api/v1/users/me/addresses")
      .set("Cookie", customerACookie)
      .send({ label: "", address: "x" });
    expect(invalidRes.status).toBe(400);

    const addRes = await request(app)
      .post("/api/v1/users/me/addresses")
      .set("Cookie", customerACookie)
      .send({ label: "Home", address: "House 10, Banani, Dhaka" });
    expect(addRes.status).toBe(201);
    const addrId = addRes.body.data[0]._id;

    // Customer B cannot delete Customer A's address
    const crossDelRes = await request(app)
      .delete(`/api/v1/users/me/addresses/${addrId}`)
      .set("Cookie", customerBCookie);
    expect(crossDelRes.status).toBe(404);
  });

  it("isolates Admin and Super Admin APIs from unauthorized roles", async () => {
    const [custAdmin, courierAdmin, adminSuper] = await Promise.all([
      request(app).get("/api/v1/stats/parcel").set("Cookie", customerACookie),
      request(app).get("/api/v1/users").set("Cookie", courierCookie),
      request(app).get("/api/v1/stats/super-admin").set("Cookie", adminCookie),
    ]);

    expect(custAdmin.status).toBe(403);
    expect(courierAdmin.status).toBe(403);
    expect(adminSuper.status).toBe(403);
  });
});
