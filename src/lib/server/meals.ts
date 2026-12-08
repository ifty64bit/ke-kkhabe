import { and, eq } from 'drizzle-orm';
import { dhakaToday } from '#lib/date.ts';
import { day, type DayStatus } from '#lib/server/db/schema.ts';
import type { Db } from '#lib/server/db/index.ts';

export type Day = typeof day.$inferSelect;

/**
 * The meal Manage should show: the one named in the URL when it is among today's, else the
 * newest unfinished meal, else the newest of all. Pure, so it can be unit-tested.
 */
export function pickMeal<T extends { id: string; status: DayStatus; createdAt: Date }>(
	meals: T[],
	wanted: string | null
): T | null {
	const newest = (list: T[]) =>
		list.reduce<T | null>(
			(best, m) => (best === null || m.createdAt > best.createdAt ? m : best),
			null
		);
	if (wanted) {
		const found = meals.find((m) => m.id === wanted);
		if (found) return found;
	}
	return newest(meals.filter((m) => m.status !== 'finalized')) ?? newest(meals);
}

export type DayItemRow = {
	dayId: string;
	meal: string;
	date: string;
	createdAt: Date;
	itemId: string;
};

/**
 * The item checklist each meal type should start from: the items of the newest earlier day for
 * that meal. Pure, so it can be unit-tested; input order inside a day is preserved.
 */
export function lastItemsByMeal(rows: DayItemRow[]): Record<string, string[]> {
	// The newest day per meal, by date then createdAt (days on a date are ordered by createdAt).
	const newest = new Map<string, { dayId: string; date: string; createdAt: Date }>();
	for (const r of rows) {
		const best = newest.get(r.meal);
		const isNewer =
			!best || r.date > best.date || (r.date === best.date && r.createdAt > best.createdAt);
		if (isNewer) newest.set(r.meal, { dayId: r.dayId, date: r.date, createdAt: r.createdAt });
	}
	const out: Record<string, string[]> = {};
	for (const meal of newest.keys()) out[meal] = [];
	for (const r of rows) {
		if (newest.get(r.meal)?.dayId === r.dayId) out[r.meal].push(r.itemId);
	}
	return out;
}

/** True when `meal` names one of `existing`, ignoring case (custom names included). */
export const mealTaken = (existing: string[], meal: string): boolean => {
	const lower = meal.toLowerCase();
	return existing.some((m) => m.toLowerCase() === lower);
};

/** A day row, only when it is dated today in Dhaka; a stale or foreign id gives null. */
export async function todaysDay(db: Db, dayId: string): Promise<Day | null> {
	if (!dayId) return null;
	const [row] = await db
		.select()
		.from(day)
		.where(and(eq(day.id, dayId), eq(day.date, dhakaToday())))
		.limit(1);
	return row ?? null;
}
