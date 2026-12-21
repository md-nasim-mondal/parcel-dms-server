import dotenv from "dotenv";
import mongoose from "mongoose";
import { envVars } from "../app/config/env";
import { seedDemoAccounts } from "../app/utils/seedDemoAccounts";
import { seedSuperAdmin } from "../app/utils/seedSuperAdmin";

dotenv.config();

const run = async () => {
  await mongoose.connect(envVars.DB_URL, { dbName: "parcel-dms-db" });
  await seedSuperAdmin();
  await seedDemoAccounts();
  console.log("Demo accounts and Super Admin seed check completed.");
  await mongoose.disconnect();
};

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed script failed:", err);
    process.exit(1);
  });
