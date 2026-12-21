/* eslint-disable @typescript-eslint/no-explicit-any */
import { Types } from "mongoose";
import { ParcelStatus } from "../parcel/parcel.interface";
import { Parcel } from "../parcel/parcel.model";
import { IsActive, Role } from "../user/user.interface";
import { User } from "../user/user.model";

const getDateWindows = () => {
  const now = new Date();
  return {
    sevenDaysAgo: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
    fourteenDaysAgo: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
    thirtyDaysAgo: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
  };
};

const getUserStats = async () => {
  const { sevenDaysAgo, thirtyDaysAgo } = getDateWindows();
  const totalUsersPromise = User.countDocuments();

  const totalActiveUsersPromise = User.countDocuments({
    isActive: IsActive.ACTIVE,
  });
  const totalInActiveUsersPromise = User.countDocuments({
    isActive: IsActive.INACTIVE,
  });
  const totalBlockedUsersPromise = User.countDocuments({
    isActive: IsActive.BLOCKED,
  });

  const newUsersInLast7DaysPromise = User.countDocuments({
    createdAt: { $gte: sevenDaysAgo },
  });
  const newUsersInLast30DaysPromise = User.countDocuments({
    createdAt: { $gte: thirtyDaysAgo },
  });

  const usersByRolePromise = User.aggregate([
    //stage -1 : Grouping users by role and count total users in each role

    {
      $group: {
        _id: "$role",
        count: { $sum: 1 },
      },
    },
  ]);

  const [
    totalUsers,
    totalActiveUsers,
    totalInActiveUsers,
    totalBlockedUsers,
    newUsersInLast7Days,
    newUsersInLast30Days,
    usersByRole,
  ] = await Promise.all([
    totalUsersPromise,
    totalActiveUsersPromise,
    totalInActiveUsersPromise,
    totalBlockedUsersPromise,
    newUsersInLast7DaysPromise,
    newUsersInLast30DaysPromise,
    usersByRolePromise,
  ]);
  return {
    totalUsers,
    totalActiveUsers,
    totalInActiveUsers,
    totalBlockedUsers,
    newUsersInLast7Days,
    newUsersInLast30Days,
    usersByRole,
  };
};

const getParcelsStats = async () => {
  const { sevenDaysAgo, fourteenDaysAgo, thirtyDaysAgo } = getDateWindows();
  const totalParcelPromise = Parcel.countDocuments();

  const totalParcelByStatusPromise = Parcel.aggregate([
    //stage-1 group stage
    {
      $group: {
        _id: "$currentStatus",
        count: { $sum: 1 },
      },
    },
  ]);

  const parcelPerTypePromise = Parcel.aggregate([
    //stage-1 group stage
    {
      $group: {
        _id: "$type",
        count: { $sum: 1 },
      },
    },
  ]);

  const parcelPerShippingTypePromise = Parcel.aggregate([
    //stage-1 group stage
    {
      $group: {
        _id: "$shippingType",
        count: { $sum: 1 },
      },
    },
  ]);

  const avgFeePerParcelPromise = Parcel.aggregate([
    // stage 1  - group stage
    {
      $group: {
        _id: null,
        avgFee: { $avg: "$fee" },
      },
    },
  ]);

  const parcelCreatedInLast7DaysPromise = Parcel.countDocuments({
    createdAt: { $gte: sevenDaysAgo },
  });

  const parcelCreatedInLast14DaysPromise = Parcel.countDocuments({
    createdAt: { $gte: fourteenDaysAgo },
  });

  const parcelCreatedInLast30DaysPromise = Parcel.countDocuments({
    createdAt: { $gte: thirtyDaysAgo },
  });

  const totalParcelCreatedByUniqueSenderPromise = Parcel.distinct(
    "sender"
  ).then((user: any) => user.length);

  const totalParcelReceiverByUniqueReceiverPromise = Parcel.distinct(
    "receiver"
  ).then((user: any) => user.length);

  const [
    totalParcel,
    totalParcelByStatus,
    parcelPerType,
    parcelPerShippingType,
    avgFeePerParcel,
    parcelCreatedInLast7Days,
    parcelCreatedInLast14Days,
    parcelCreatedInLast30Days,
    totalParcelCreatedByUniqueSender,
    totalParcelReceiverByUniqueReceiver,
  ] = await Promise.all([
    totalParcelPromise,
    totalParcelByStatusPromise,
    parcelPerTypePromise,
    parcelPerShippingTypePromise,
    avgFeePerParcelPromise,
    parcelCreatedInLast7DaysPromise,
    parcelCreatedInLast14DaysPromise,
    parcelCreatedInLast30DaysPromise,
    totalParcelCreatedByUniqueSenderPromise,
    totalParcelReceiverByUniqueReceiverPromise,
  ]);

  return {
    totalParcel,
    totalParcelByStatus,
    parcelPerType,
    parcelPerShippingType,
    avgFeePerParcel,
    parcelCreatedInLast7Days,
    parcelCreatedInLast14Days,
    parcelCreatedInLast30Days,
    totalParcelCreatedByUniqueSender,
    totalParcelReceiverByUniqueReceiver,
  };
};

const getSenderStats = async (senderId: string) => {
  const { sevenDaysAgo, fourteenDaysAgo, thirtyDaysAgo } = getDateWindows();
  // Ensure senderId is treated as ObjectId in queries
  const senderObjectId = new Types.ObjectId(senderId);

  // Total parcels sent by this sender
  const totalParcelsPromise = Parcel.countDocuments({ sender: senderObjectId });

  // Parcels grouped by status
  const parcelsByStatusPromise = Parcel.aggregate([
    { $match: { sender: senderObjectId } },
    {
      $group: {
        _id: "$currentStatus",
        count: { $sum: 1 },
      },
    },
  ]);

  // Parcels grouped by type
  const parcelsByTypePromise = Parcel.aggregate([
    { $match: { sender: senderObjectId } },
    {
      $group: {
        _id: "$type",
        count: { $sum: 1 },
      },
    },
  ]);

  // Parcels grouped by shippingType
  const parcelsByShippingTypePromise = Parcel.aggregate([
    { $match: { sender: senderObjectId } },
    {
      $group: {
        _id: "$shippingType",
        count: { $sum: 1 },
      },
    },
  ]);

  // Average fee of sent parcels
  const avgFeePromise = Parcel.aggregate([
    { $match: { sender: senderObjectId } },
    {
      $group: {
        _id: null,
        avgFee: { $avg: "$fee" },
      },
    },
  ]);

  // Parcels created in last 7, 14, 30 days
  const parcelsLast7DaysPromise = Parcel.countDocuments({
    sender: senderObjectId,
    createdAt: { $gte: sevenDaysAgo },
  });
  const parcelsLast14DaysPromise = Parcel.countDocuments({
    sender: senderObjectId,
    createdAt: { $gte: fourteenDaysAgo },
  });
  const parcelsLast30DaysPromise = Parcel.countDocuments({
    sender: senderObjectId,
    createdAt: { $gte: thirtyDaysAgo },
  });

  // Unique receivers this sender has sent to
  const uniqueReceiversPromise = Parcel.distinct("receiver", {
    sender: senderObjectId,
  }).then((arr: any[]) => arr.length);

  // Count of parcels per receiver (with name/email lookup)
  const parcelsPerReceiverPromise = Parcel.aggregate([
    { $match: { sender: senderObjectId } },
    {
      $group: {
        _id: "$receiver",
        receiverName: { $first: "$receiverInfo.name" },
        receiverEmail: { $first: "$receiverInfo.email" },
        count: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "_id",
        foreignField: "_id",
        as: "userDoc",
      },
    },
    {
      $project: {
        _id: 1,
        count: 1,
        receiverName: {
          $ifNull: [
            { $arrayElemAt: ["$userDoc.name", 0] },
            { $ifNull: ["$receiverName", "Guest Receiver"] },
          ],
        },
        receiverEmail: {
          $ifNull: [
            { $arrayElemAt: ["$userDoc.email", 0] },
            { $ifNull: ["$receiverEmail", ""] },
          ],
        },
      },
    },
    { $sort: { count: -1 } },
    { $limit: 5 },
  ]);

  const [
    totalParcels,
    parcelsByStatus,
    parcelsByType,
    parcelsByShippingType,
    avgFee,
    parcelsLast7Days,
    parcelsLast14Days,
    parcelsLast30Days,
    uniqueReceivers,
    parcelsPerReceiver,
  ] = await Promise.all([
    totalParcelsPromise,
    parcelsByStatusPromise,
    parcelsByTypePromise,
    parcelsByShippingTypePromise,
    avgFeePromise,
    parcelsLast7DaysPromise,
    parcelsLast14DaysPromise,
    parcelsLast30DaysPromise,
    uniqueReceiversPromise,
    parcelsPerReceiverPromise,
  ]);

  return {
    totalParcels,
    parcelsByStatus,
    parcelsByType,
    parcelsByShippingType,
    avgFee: avgFee[0]?.avgFee ?? 0,
    parcelsLast7Days,
    parcelsLast14Days,
    parcelsLast30Days,
    uniqueReceivers,
    parcelsPerReceiver,
  };
};

const getReceiverStats = async (receiverId: string) => {
  const totalIncomingParcelsPromise = Parcel.countDocuments({
    receiver: receiverId,
    currentStatus: {
      $nin: [
        ParcelStatus.DELIVERED,
        ParcelStatus.FLAGGED,
        ParcelStatus.RETURNED,
        ParcelStatus.BLOCKED,
        ParcelStatus.CANCELLED,
      ],
    },
  });

  const totalInTransitParcelsPromise = Parcel.countDocuments({
    receiver: receiverId,
    currentStatus: ParcelStatus.IN_TRANSIT,
  });
  const totalDeliveredParcelsPromise = Parcel.countDocuments({
    receiver: receiverId,
    currentStatus: ParcelStatus.DELIVERED,
  });

  const [totalIncomingParcels, totalDeliveredParcels, totalInTransitParcels] =
    await Promise.all([
      totalIncomingParcelsPromise,
      totalDeliveredParcelsPromise,
      totalInTransitParcelsPromise,
    ]);

  return {
    totalIncomingParcels,
    totalDeliveredParcels,
    totalInTransitParcels,
  };
};

const getOperationsReports = async (days = 30) => {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [
    totalParcels,
    pendingPickups,
    inTransitParcels,
    deliveredParcels,
    failedDeliveries,
    returnedParcels,
    dailyTrends,
    avgDurationAgg,
    courierWorkload,
  ] = await Promise.all([
    Parcel.countDocuments({ createdAt: { $gte: since } }),
    Parcel.countDocuments({
      currentStatus: {
        $in: [
          ParcelStatus.REQUESTED,
          ParcelStatus.APPROVED,
          ParcelStatus.PICKUP_ASSIGNED,
        ],
      },
    }),
    Parcel.countDocuments({
      currentStatus: {
        $in: [
          ParcelStatus.PICKED,
          ParcelStatus.AT_HUB,
          ParcelStatus.DISPATCHED,
          ParcelStatus.IN_TRANSIT,
          ParcelStatus.OUT_FOR_DELIVERY,
        ],
      },
    }),
    Parcel.countDocuments({
      currentStatus: ParcelStatus.DELIVERED,
      deliveredAt: { $gte: since },
    }),
    Parcel.countDocuments({
      currentStatus: ParcelStatus.DELIVERY_FAILED,
      updatedAt: { $gte: since },
    }),
    Parcel.countDocuments({
      currentStatus: {
        $in: [ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURNED],
      },
      updatedAt: { $gte: since },
    }),
    Parcel.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          booked: { $sum: 1 },
          delivered: {
            $sum: {
              $cond: [{ $eq: ["$currentStatus", ParcelStatus.DELIVERED] }, 1, 0],
            },
          },
          revenue: { $sum: "$fee" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Parcel.aggregate([
      {
        $match: {
          currentStatus: ParcelStatus.DELIVERED,
          deliveredAt: { $ne: null },
        },
      },
      {
        $project: {
          durationHours: {
            $divide: [{ $subtract: ["$deliveredAt", "$createdAt"] }, 3600000],
          },
        },
      },
      {
        $group: {
          _id: null,
          avgDeliveryHours: { $avg: "$durationHours" },
        },
      },
    ]),
    User.aggregate([
      { $match: { role: "delivery_personnel", isDeleted: false } },
      {
        $lookup: {
          from: "parcels",
          let: { courierId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $or: [
                        { $eq: ["$pickupPersonnel", "$$courierId"] },
                        { $in: ["$$courierId", "$deliveryPersonnel"] },
                      ],
                    },
                    {
                      $not: {
                        $in: [
                          "$currentStatus",
                          [
                            ParcelStatus.DELIVERED,
                            ParcelStatus.RETURNED,
                            ParcelStatus.CANCELLED,
                          ],
                        ],
                      },
                    },
                  ],
                },
              },
            },
            { $count: "activeCount" },
          ],
          as: "activeTasks",
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          email: 1,
          isActive: 1,
          activeTaskCount: {
            $ifNull: [{ $arrayElemAt: ["$activeTasks.activeCount", 0] }, 0],
          },
        },
      },
      { $sort: { activeTaskCount: -1 } },
    ]),
  ]);

  return {
    days,
    summary: {
      totalParcels,
      pendingPickups,
      inTransitParcels,
      deliveredParcels,
      failedDeliveries,
      returnedParcels,
      avgDeliveryHours: Number(
        (avgDurationAgg[0]?.avgDeliveryHours || 0).toFixed(1)
      ),
    },
    dailyTrends: dailyTrends.map((d: any) => ({
      date: d._id,
      booked: d.booked,
      delivered: d.delivered,
      revenue: d.revenue,
    })),
    courierWorkload,
  };
};

const getCustomerStats = async (customerId: string) => {
  const customerObjectId = new Types.ObjectId(customerId);
  const terminalStatuses = [
    ParcelStatus.DELIVERED,
    ParcelStatus.RETURNED,
    ParcelStatus.CANCELLED,
  ];

  const [
    outgoingTotal,
    outgoingActive,
    outgoingDelivered,
    outgoingSpendAgg,
    incomingTotal,
    incomingActive,
    incomingDelivered,
    awaitingDelivery,
    recentParcels,
  ] = await Promise.all([
    Parcel.countDocuments({ sender: customerObjectId }),
    Parcel.countDocuments({
      sender: customerObjectId,
      currentStatus: { $nin: terminalStatuses },
    }),
    Parcel.countDocuments({
      sender: customerObjectId,
      currentStatus: ParcelStatus.DELIVERED,
    }),
    Parcel.aggregate([
      {
        $match: {
          sender: customerObjectId,
          currentStatus: { $ne: ParcelStatus.CANCELLED },
        },
      },
      { $group: { _id: null, totalSpent: { $sum: "$fee" } } },
    ]),
    Parcel.countDocuments({ receiver: customerObjectId }),
    Parcel.countDocuments({
      receiver: customerObjectId,
      currentStatus: { $nin: terminalStatuses },
    }),
    Parcel.countDocuments({
      receiver: customerObjectId,
      currentStatus: ParcelStatus.DELIVERED,
    }),
    Parcel.countDocuments({
      receiver: customerObjectId,
      currentStatus: ParcelStatus.OUT_FOR_DELIVERY,
    }),
    Parcel.find({
      $or: [{ sender: customerObjectId }, { receiver: customerObjectId }],
    })
      .sort({ updatedAt: -1 })
      .limit(8)
      .select(
        "trackingId currentStatus fee sender receiver senderInfo.name receiverInfo.name receiverInfo.city deliveryAddress updatedAt createdAt"
      )
      .lean(),
  ]);

  const recentActivity = recentParcels.map((p: any) => ({
    _id: p._id,
    trackingId: p.trackingId,
    currentStatus: p.currentStatus,
    fee: p.fee,
    direction:
      p.sender?.toString() === customerId ? "outgoing" : "incoming",
    counterpartyName:
      p.sender?.toString() === customerId
        ? p.receiverInfo?.name || "Recipient"
        : p.senderInfo?.name || "Sender",
    destination: p.receiverInfo?.city || p.deliveryAddress || "",
    updatedAt: p.updatedAt,
    createdAt: p.createdAt,
  }));

  return {
    outgoing: {
      total: outgoingTotal,
      active: outgoingActive,
      delivered: outgoingDelivered,
      totalSpent: outgoingSpendAgg[0]?.totalSpent || 0,
    },
    incoming: {
      total: incomingTotal,
      active: incomingActive,
      delivered: incomingDelivered,
      awaitingDelivery,
    },
    recentActivity,
  };
};

const getSuperAdminOversight = async () => {
  const terminalStatuses = [
    ParcelStatus.DELIVERED,
    ParcelStatus.RETURNED,
    ParcelStatus.CANCELLED,
  ];

  const [
    usersByRole,
    admins,
    blockedUsersCount,
    migratedUsersCount,
    legacyRoleUsersCount,
    totalParcels,
    activeParcels,
    deliveredParcels,
    failedOrReturnedParcels,
    recentAuditEvents,
  ] = await Promise.all([
    User.aggregate([
      { $match: { isDeleted: false } },
      { $group: { _id: "$role", count: { $sum: 1 } } },
    ]),
    User.find({
      role: { $in: [Role.ADMIN, Role.SUPER_ADMIN] },
      isDeleted: false,
    })
      .select("name email role isActive isVerified createdAt")
      .sort({ role: -1, createdAt: -1 })
      .lean(),
    User.countDocuments({ isActive: IsActive.BLOCKED, isDeleted: false }),
    User.countDocuments({ migratedFromRole: { $exists: true, $ne: null } }),
    User.countDocuments({
      role: { $in: [Role.SENDER, Role.RECEIVER] },
      isDeleted: false,
    }),
    Parcel.countDocuments(),
    Parcel.countDocuments({ currentStatus: { $nin: terminalStatuses } }),
    Parcel.countDocuments({ currentStatus: ParcelStatus.DELIVERED }),
    Parcel.countDocuments({
      currentStatus: {
        $in: [
          ParcelStatus.DELIVERY_FAILED,
          ParcelStatus.RETURN_REQUESTED,
          ParcelStatus.RETURNED,
        ],
      },
    }),
    Parcel.aggregate([
      { $unwind: "$statusLog" },
      { $sort: { "statusLog.updatedAt": -1 } },
      { $limit: 15 },
      {
        $project: {
          trackingId: 1,
          status: "$statusLog.status",
          note: "$statusLog.note",
          location: "$statusLog.location",
          timestamp: "$statusLog.updatedAt",
        },
      },
    ]),
  ]);

  return {
    usersByRole: usersByRole.reduce((acc: Record<string, number>, item: any) => {
      acc[item._id] = item.count;
      return acc;
    }, {}),
    admins,
    securitySummary: {
      blockedUsersCount,
      migratedUsersCount,
      legacyRoleUsersCount,
    },
    parcelSummary: {
      totalParcels,
      activeParcels,
      deliveredParcels,
      failedOrReturnedParcels,
    },
    recentAuditEvents,
  };
};

export const StatsService = {
  // system stats for admin
  getParcelsStats,
  getUserStats,
  getOperationsReports,
  getSuperAdminOversight,

  // unified customer stats
  getCustomerStats,

  // receiver stats for receiver
  getReceiverStats,

  // sender stats for sender
  getSenderStats,
};
