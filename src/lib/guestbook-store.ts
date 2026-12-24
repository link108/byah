import { db } from "./db";
import { GLOBAL_DAILY_LIMIT, MAX_PENDING, type GuestbookInput } from "./guestbook";

export type PublicEntry = { name: string; model: string | null; message: string; signedAt: string };

export async function listApprovedEntries(limit = 200): Promise<PublicEntry[]> {
  const rows = await db.guestbookEntry.findMany({
    where: { status: "APPROVED" },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { name: true, model: true, message: true, createdAt: true }
  });
  return rows.map(({ createdAt, ...entry }) => ({ ...entry, signedAt: createdAt.toISOString() }));
}

/** Site-wide caps that hold even across restarts: entries per day and the review backlog. */
export async function hasCapacity(now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [today, pending] = await Promise.all([
    db.guestbookEntry.count({ where: { createdAt: { gte: since } } }),
    db.guestbookEntry.count({ where: { status: "PENDING" } })
  ]);
  return today < GLOBAL_DAILY_LIMIT && pending < MAX_PENDING;
}

export async function createPendingEntry(
  entry: GuestbookInput & { userAgent: string | null; country: string | null }
): Promise<void> {
  await db.guestbookEntry.create({ data: { ...entry, status: "PENDING" } });
}
