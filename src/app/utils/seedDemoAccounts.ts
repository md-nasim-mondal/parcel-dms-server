import bcryptjs from "bcryptjs";
import { envVars } from "../config/env";
import { Branch } from "../modules/branch/branch.model";
import { PickupSlot } from "../modules/operations/pickupSlot.model";
import { OperationsConfig } from "../modules/operations/operationsConfig.model";
import { IsActive, Role } from "../modules/user/user.interface";
import { User } from "../modules/user/user.model";

interface DemoAccountSeed {
  name: string;
  email: string;
  role: Role;
  phone: string;
  defaultAddress?: string;
  branch?: string;
}

const DEMO_ACCOUNTS: DemoAccountSeed[] = [
  {
    name: "Demo Admin",
    email: "bedonad434@ekuali.com",
    role: Role.ADMIN,
    phone: "01711000000",
    defaultAddress: "Gulshan 1, Dhaka",
  },
  {
    name: "Demo Customer 1",
    email: "vilicab354@poesd.com",
    role: Role.CUSTOMER,
    phone: "01711000001",
    defaultAddress: "Banani Road 11, Dhaka",
  },
  {
    name: "Demo Customer 2",
    email: "ciweto1555@ekuali.com",
    role: Role.CUSTOMER,
    phone: "01711000002",
    defaultAddress: "Dhanmondi 27, Dhaka",
  },
  {
    name: "Demo Courier (Dhaka Metro)",
    email: "courier.demo@swiftdrop.app",
    role: Role.DELIVERY_PERSONNEL,
    phone: "01711000003",
    defaultAddress: "Mirpur 10 Hub, Dhaka",
    branch: "Dhaka Metro",
  },
  {
    name: "Demo Courier (Chattogram)",
    email: "courier.ctg@swiftdrop.app",
    role: Role.DELIVERY_PERSONNEL,
    phone: "01711000004",
    defaultAddress: "Agrabad Hub, Chattogram",
    branch: "Chattogram",
  },
  {
    name: "Demo Branch Manager (Dhaka)",
    email: "manager.dhaka@swiftdrop.app",
    role: Role.BRANCH_MANAGER,
    phone: "01711000005",
    defaultAddress: "Banani Hub, Dhaka",
    branch: "Dhaka Metro",
  },
];

/**
 * Idempotently seeds demo accounts (Admin, Customer 1, Customer 2, Delivery Courier),
 * default OperationsConfig, and upcoming PickupSlots if they do not already exist.
 */
export const seedDemoAccounts = async (): Promise<void> => {
  try {
    if (process.env.SEED_DEMO_ACCOUNTS === "false") {
      return;
    }

    const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD || "12345@Mn";
    const hashedPassword = await bcryptjs.hash(
      demoPassword,
      Number(envVars.BCRYPT_SALT_ROUND) || 10
    );

    for (const account of DEMO_ACCOUNTS) {
      const existing = await User.findOne({ email: account.email }).select("_id");
      if (!existing) {
        await User.create({
          name: account.name,
          email: account.email,
          password: hashedPassword,
          role: account.role,
          phone: account.phone,
          defaultAddress: account.defaultAddress,
          branch: account.branch || "Dhaka Metro",
          isVerified: true,
          isActive: IsActive.ACTIVE,
          isDeleted: false,
          auths: [{ provider: "credentials", providerId: account.email }],
        });
      }
    }

    // Ensure singleton OperationsConfig exists
    const existingConfig = await OperationsConfig.findOne({ key: "default" }).select("_id");
    if (!existingConfig) {
      await OperationsConfig.create({ key: "default" });
    }

    // Ensure default branches exist
    const branchCount = await Branch.countDocuments();
    if (branchCount === 0) {
      await Branch.insertMany([
        { name: "Dhaka Metro Hub", code: "DHK-M", zone: "Dhaka Metro", address: "Banani Road 11, Dhaka", phone: "01711000100", isActive: true },
        { name: "Dhaka Suburbs Hub", code: "DHK-S", zone: "Dhaka Suburbs", address: "Savar Bazar, Dhaka", phone: "01711000101", isActive: true },
        { name: "Chattogram Hub", code: "CTG-1", zone: "Chattogram", address: "Agrabad C/A, Chattogram", phone: "01711000102", isActive: true },
        { name: "Sylhet Hub", code: "SYL-1", zone: "Sylhet", address: "Zindabazar, Sylhet", phone: "01711000103", isActive: true },
      ]);
    }

    // Ensure at least one active pickup slot exists for today/tomorrow
    const activeSlotCount = await PickupSlot.countDocuments({ isActive: true });
    if (activeSlotCount === 0) {
      const today = new Date().toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      await PickupSlot.insertMany([
        { zone: "Dhaka Metro", date: today, window: "09:00-12:00", capacity: 20, bookedCount: 0, isActive: true },
        { zone: "Dhaka Metro", date: today, window: "14:00-18:00", capacity: 20, bookedCount: 0, isActive: true },
        { zone: "Dhaka Metro", date: tomorrow, window: "09:00-12:00", capacity: 20, bookedCount: 0, isActive: true },
        { zone: "Dhaka Suburbs", date: tomorrow, window: "10:00-14:00", capacity: 15, bookedCount: 0, isActive: true },
      ]);
    }
  } catch (error) {
    console.warn("Demo account seeding warning:", error);
  }
};
