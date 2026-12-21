import { PickupSlot } from "./pickupSlot.model";
import { OperationsConfig } from "./operationsConfig.model";

const DEFAULT_WINDOWS = ["09:00-12:00", "12:00-15:00", "15:00-18:00"];

export const getOrCreateConfig = async () => {
  let config = await OperationsConfig.findOne({ key: "default" });
  if (!config) {
    config = await OperationsConfig.create({ key: "default" });
  }
  return config;
};

export const ensureUpcomingPickupSlots = async (zone = "Dhaka Metro") => {
  const config = await getOrCreateConfig();
  const today = new Date();
  const dates: string[] = [];
  for (let i = 0; i < 5; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    dates.push(d.toISOString().slice(0, 10));
  }

  const existingCount = await PickupSlot.countDocuments({
    date: { $in: dates },
    zone,
  });

  if (existingCount === 0) {
    const ops = [];
    for (const date of dates) {
      for (const window of DEFAULT_WINDOWS) {
        ops.push({
          updateOne: {
            filter: { date, window, zone },
            update: {
              $setOnInsert: {
                date,
                window,
                zone,
                capacity: config.defaultSlotCapacity || 20,
                bookedCount: 0,
                isActive: true,
              },
            },
            upsert: true,
          },
        });
      }
    }
    if (ops.length > 0) {
      await PickupSlot.bulkWrite(ops);
    }
  }
};

export const getAvailablePickupSlots = async (query: {
  date?: string;
  zone?: string;
}) => {
  const zone = query.zone || "Dhaka Metro";
  await ensureUpcomingPickupSlots(zone);

  const todayStr = new Date().toISOString().slice(0, 10);
  const filter: Record<string, unknown> = {
    zone,
    isActive: true,
    date: query.date ? query.date : { $gte: todayStr },
    $expr: { $lt: ["$bookedCount", "$capacity"] },
  };

  return PickupSlot.find(filter).sort({ date: 1, window: 1 }).lean();
};
