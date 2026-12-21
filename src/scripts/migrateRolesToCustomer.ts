import dotenv from "dotenv";
import mongoose from "mongoose";
import { User } from "../app/modules/user/user.model";
import { Parcel } from "../app/modules/parcel/parcel.model";
import { Role } from "../app/modules/user/user.interface";

dotenv.config();

type Mode = "dry-run" | "execute" | "rollback";

const parseMode = (): Mode => {
  const args = process.argv.slice(2);
  if (args.includes("--rollback")) return "rollback";
  if (args.includes("--execute")) return "execute";
  return "dry-run";
};

const getRoleCounts = async () => {
  const counts = await User.aggregate([
    { $group: { _id: "$role", count: { $sum: 1 } } },
  ]);
  return counts.reduce((acc: Record<string, number>, row) => {
    acc[String(row._id)] = row.count;
    return acc;
  }, {});
};

const run = async () => {
  const mode = parseMode();
  const dbUrl = process.env.DB_URL;

  if (!dbUrl) {
    console.error("ERROR: DB_URL environment variable is required.");
    process.exit(1);
  }

  console.log(`[SwiftDrop Role Migration] Mode: ${mode.toUpperCase()}`);
  await mongoose.connect(dbUrl);

  try {
    const beforeRoles = await getRoleCounts();
    const senderCount = beforeRoles[Role.SENDER] || 0;
    const receiverCount = beforeRoles[Role.RECEIVER] || 0;
    const migratedCount = await User.countDocuments({
      role: Role.CUSTOMER,
      migratedFromRole: { $in: [Role.SENDER, Role.RECEIVER] },
    });
    const totalParcels = await Parcel.countDocuments();
    const guestParcels = await Parcel.countDocuments({ receiver: null });

    console.log("Before role distribution:", beforeRoles);
    console.log(
      `Parcels: total=${totalParcels}, guestReceiver=${guestParcels}, previouslyMigratedUsers=${migratedCount}`
    );

    if (mode === "dry-run") {
      console.log(
        `[DRY-RUN] Would migrate ${senderCount} sender(s) and ${receiverCount} receiver(s) to '${Role.CUSTOMER}' (preserving _id, passwords, and parcel references).`
      );
      return;
    }

    if (mode === "execute") {
      const [senderRes, receiverRes] = await Promise.all([
        User.updateMany(
          { role: Role.SENDER },
          { $set: { role: Role.CUSTOMER, migratedFromRole: Role.SENDER } }
        ),
        User.updateMany(
          { role: Role.RECEIVER },
          { $set: { role: Role.CUSTOMER, migratedFromRole: Role.RECEIVER } }
        ),
      ]);

      const afterRoles = await getRoleCounts();
      console.log(
        `[EXECUTE] Migrated senders=${senderRes.modifiedCount}, receivers=${receiverRes.modifiedCount}`
      );
      console.log("After role distribution:", afterRoles);
      return;
    }

    if (mode === "rollback") {
      const [senderRestore, receiverRestore] = await Promise.all([
        User.updateMany(
          { role: Role.CUSTOMER, migratedFromRole: Role.SENDER },
          {
            $set: { role: Role.SENDER },
            $unset: { migratedFromRole: "" },
          }
        ),
        User.updateMany(
          { role: Role.CUSTOMER, migratedFromRole: Role.RECEIVER },
          {
            $set: { role: Role.RECEIVER },
            $unset: { migratedFromRole: "" },
          }
        ),
      ]);

      const afterRoles = await getRoleCounts();
      console.log(
        `[ROLLBACK] Restored senders=${senderRestore.modifiedCount}, receivers=${receiverRestore.modifiedCount}`
      );
      console.log("After role distribution:", afterRoles);
    }
  } finally {
    await mongoose.disconnect();
  }
};

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[SwiftDrop Role Migration] Failed:", err);
    process.exit(1);
  });
