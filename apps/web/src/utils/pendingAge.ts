const MINUTE = 60_000;
const DAY = 1440;
const IST = 330;
const OPEN = 11 * 60;
const CLOSE = 19 * 60;

/** Elapsed godown minutes, every day 11:00–19:00 Asia/Kolkata. */
export function workingMinutes(start: string | undefined, now = Date.now()): number | null {
  const timestamp = Date.parse(start || '');
  if (!Number.isFinite(timestamp) || !Number.isFinite(now)) return null;
  const from = timestamp / MINUTE + IST, to = now / MINUTE + IST;
  if (to <= from) return 0;
  // A cumulative clock avoids scanning years of legacy orders day by day.
  const clock = (value: number) => Math.floor(value / DAY) * (CLOSE - OPEN)
    + Math.min(CLOSE - OPEN, Math.max(0, value - Math.floor(value / DAY) * DAY - OPEN));
  return Math.max(0, clock(to) - clock(from));
}

export function oldestFirst(a: string | undefined, b: string | undefined): number {
  const time = (value: string | undefined) => {
    const n = Date.parse(value || '');
    return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
  };
  return a === b ? 0 : (time(a) - time(b)) || 0;
}

type DatedOrder = { id: string; cartId?: string; createdAt: string };
export function deliveryOrderDates(orders: DatedOrder[]) {
  const dates = new Map<string, string>();
  for (const order of orders) for (const id of [order.id, order.cartId || order.id]) {
    if (!dates.has(id) || oldestFirst(order.createdAt, dates.get(id)) < 0) dates.set(id, order.createdAt);
  }
  return dates;
}

export function deliveryPendingSince(
  task: { createdAt: string; linkedOrderId: string; linkedOrderIds: string[]; routeStops: { orderId: string }[] },
  orders: DatedOrder[] | Map<string, string>
) {
  const ids = new Set([task.linkedOrderId, ...task.linkedOrderIds, ...task.routeStops.map(stop => stop.orderId)]);
  const dates = orders instanceof Map ? orders : deliveryOrderDates(orders);
  return [...ids].map(id => dates.get(id)).filter((date): date is string => Boolean(date)).sort(oldestFirst)[0] || task.createdAt;
}

export function pendingAge(start: string | undefined, now = Date.now()) {
  const minutes = workingMinutes(start, now);
  if (minutes === null) return { className: 'pending-age-unknown', label: 'Age unavailable', band: -1 };
  const band = minutes <= 480 ? 0 : Math.floor((minutes - 480) / 120) + 1;
  const hours = Math.floor(minutes / 60), remainder = Math.floor(minutes % 60);
  const label = `${hours}h ${remainder}m working · ${band ? 'Over standard' : 'Within 1 working day'}`;
  return { className: `pending-age-${Math.min(band, 8)}`, label, band };
}
