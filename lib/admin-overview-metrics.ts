export type OverviewMargin = {
  revenue30: number;
  driverCost30: number;
  netMargin30: number;
  costedBookings: number;
  revenueBookings: number;
};

export type TodayDispatchSummary = {
  total: number;
  unassigned: number;
  assigned: number;
  enRoute: number;
  onBoard: number;
  completed: number;
};

export type MarginBookingRow = {
  reference: string;
  status: string;
  total: number;
};

export type MarginCostRow = {
  bookingReference: string;
  totalDriverCost: number | null;
};

export type DispatchRideInput = {
  pickupDate: string;
  status: string;
  driverId: string | null;
  driverStatus: string | null;
};

const EN_ROUTE_STATUSES = new Set(["going_to_standby", "standby"]);
const ON_BOARD_STATUSES = new Set(["passenger_verified", "trip_started", "passenger_picked_up"]);

/** Aggregate 30-day revenue, driver cost, and net margin for confirmed/completed bookings. */
export function computeMargin30(
  recentBookings: readonly MarginBookingRow[],
  costRows: readonly MarginCostRow[],
): OverviewMargin {
  const costByRef = new Map<string, number>();
  for (const row of costRows) {
    if (row.totalDriverCost != null && Number.isFinite(row.totalDriverCost)) {
      costByRef.set(row.bookingReference, Number(row.totalDriverCost));
    }
  }

  let revenue30 = 0;
  let driverCost30 = 0;
  let costedBookings = 0;
  let revenueBookings = 0;

  for (const booking of recentBookings) {
    if (booking.status !== "confirmed" && booking.status !== "completed") continue;
    revenueBookings += 1;
    revenue30 += Number(booking.total || 0);
    const cost = costByRef.get(booking.reference);
    if (cost != null) {
      costedBookings += 1;
      driverCost30 += cost;
    }
  }

  return {
    revenue30,
    driverCost30,
    netMargin30: revenue30 - driverCost30,
    costedBookings,
    revenueBookings,
  };
}

/** Group today's live rides (active leg pickupDate === today) plus today's completed bookings by dispatch stage. */
export function computeTodayDispatch(
  rides: readonly DispatchRideInput[],
  today: string,
  extraCompletedCount = 0,
): TodayDispatchSummary {
  let unassigned = 0;
  let assigned = 0;
  let enRoute = 0;
  let onBoard = 0;
  let completed = Math.max(0, Math.floor(extraCompletedCount));

  for (const ride of rides) {
    if (ride.pickupDate !== today) continue;
    if (ride.status !== "confirmed" && ride.status !== "completed") continue;
    if (ride.status === "completed" || ride.driverStatus === "completed") {
      completed += 1;
    } else if (!ride.driverId) {
      unassigned += 1;
    } else if (ride.driverStatus && EN_ROUTE_STATUSES.has(ride.driverStatus)) {
      enRoute += 1;
    } else if (ride.driverStatus && ON_BOARD_STATUSES.has(ride.driverStatus)) {
      onBoard += 1;
    } else {
      assigned += 1;
    }
  }

  return {
    total: unassigned + assigned + enRoute + onBoard + completed,
    unassigned,
    assigned,
    enRoute,
    onBoard,
    completed,
  };
}
