import { fail } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { dhakaToday } from '#lib/date.ts';
import type { MessageKey } from '#lib/i18n/index.ts';
import { breakdownForDay } from '#lib/server/charges.ts';
import { computeLedger } from '#lib/server/ledger.ts';
import {
	day,
	dayItem,
	item,
	orderLine,
	response,
	settlement,
	type DayStatus
} from '#lib/server/db/schema.ts';
import { todaysDay, type Day } from '#lib/server/meals.ts';
import { pricePerPiece } from '#lib/quantity.ts';
import { openShares } from '#lib/sharing.ts';
import { parseOrderForm } from '#lib/server/orders.ts';
import { vapidFromEnv } from '#lib/server/push/notify.ts';
import type { Db } from '#lib/server/db/index.ts';
import type { Actions, PageServerLoad } from './$types';

type MealItem = {
	id: string;
	name: string;
	unitBn: string;
	unitEn: string;
	available: boolean;
	totalCost: number | null;
};

type ReceiptLine = {
	itemId: string;
	quantity: number;
	unitPrice: number;
	amount: number;
};

type MealReceipt = {
	lines: ReceiptLine[];
	deliveryShare: number;
	discountShare: number;
	total: number;
};

/** One of today's meals, with everything the Today card needs to render its status. */
export type MealToday = {
	meal: string;
	day: { id: string; status: DayStatus };
	items: MealItem[];
	response: { eating: boolean } | null;
	lines: Record<string, number>;
	openShares: Record<string, number>;
	charge: number | null;
	receipt: MealReceipt | null;
};

async function loadMeal(db: Db, userId: string, row: Day): Promise<MealToday> {
	const [items, [answer], lines, others] = await Promise.all([
		db
			.select({
				id: item.id,
				name: item.name,
				unitBn: item.unitBn,
				unitEn: item.unitEn,
				available: dayItem.available,
				totalCost: dayItem.totalCost
			})
			.from(dayItem)
			.innerJoin(item, eq(item.id, dayItem.itemId))
			.where(eq(dayItem.dayId, row.id))
			.orderBy(item.name),
		db
			.select({ eating: response.eating })
			.from(response)
			.where(and(eq(response.dayId, row.id), eq(response.userId, userId)))
			.limit(1),
		db
			.select({
				itemId: orderLine.itemId,
				quantity: orderLine.quantity12ths,
				finalQuantity: orderLine.finalQuantity12ths
			})
			.from(orderLine)
			.where(and(eq(orderLine.dayId, row.id), eq(orderLine.userId, userId))),
		// Everyone else's orders, to show halves still open to share.
		db
			.select({
				userId: orderLine.userId,
				itemId: orderLine.itemId,
				quantity: orderLine.quantity12ths
			})
			.from(orderLine)
			.where(and(eq(orderLine.dayId, row.id), ne(orderLine.userId, userId)))
	]);

	const mine =
		row.status === 'finalized' ? ((await breakdownForDay(db, row.id)).get(userId) ?? null) : null;
	// Twelfths eaten per item that day, to show the per-piece price (total cost ÷ whole items bought).
	const units = mine
		? new Map(
				(
					await db
						.select({
							itemId: orderLine.itemId,
							n: sql<number>`coalesce(sum(${orderLine.finalQuantity12ths}), 0)`.mapWith(Number)
						})
						.from(orderLine)
						.where(eq(orderLine.dayId, row.id))
						.groupBy(orderLine.itemId)
				).map((r) => [r.itemId, r.n])
			)
		: null;
	// Receipt lines: each item the viewer had, its per-piece price and their share of its cost.
	const receipt = mine
		? {
				lines: items
					.filter((i) => mine.items.has(i.id))
					.map((i) => ({
						itemId: i.id,
						quantity: lines.find((l) => l.itemId === i.id)?.finalQuantity ?? 0,
						unitPrice: pricePerPiece(i.totalCost ?? 0, units?.get(i.id) ?? 0),
						amount: mine.items.get(i.id) ?? 0
					})),
				deliveryShare: mine.deliveryShare,
				discountShare: mine.discountShare,
				total: mine.total
			}
		: null;

	return {
		meal: row.meal,
		day: { id: row.id, status: row.status },
		items,
		response: answer ?? null,
		lines: Object.fromEntries(
			lines.map((l) => [l.itemId, row.status === 'finalized' ? (l.finalQuantity ?? 0) : l.quantity])
		) as Record<string, number>,
		/** Item id to the part others left unclaimed (twelfths), while orders are open. */
		openShares:
			row.status === 'open'
				? Object.fromEntries(openShares(others))
				: ({} as Record<string, number>),
		charge: mine?.total ?? null,
		receipt
	};
}

export const load: PageServerLoad = async ({ locals }) => {
	const meId = locals.user!.id;
	const date = dhakaToday();
	// Today's meals in creation order; drafts haven't been opened yet.
	const [rows, ledger, [awaitingMe]] = await Promise.all([
		locals.db
			.select()
			.from(day)
			.where(and(eq(day.date, date), ne(day.status, 'draft')))
			.orderBy(day.createdAt),
		// The full ledger is computed once, not per meal.
		computeLedger(locals.db),
		locals.db
			.select({ n: sql<number>`count(*)`.mapWith(Number) })
			.from(settlement)
			.where(
				and(
					eq(settlement.toUserId, meId),
					eq(settlement.status, 'pending'),
					isNull(settlement.voidedAt)
				)
			)
	]);
	const meals = await Promise.all(rows.map((row) => loadMeal(locals.db, meId, row)));
	return {
		date,
		meals,
		// Person to person, not netted: what I owe others and what others owe me.
		myOwe: ledger.suggestions.filter((s) => s.from === meId).reduce((a, s) => a + s.amount, 0),
		myOwed: ledger.suggestions.filter((s) => s.to === meId).reduce((a, s) => a + s.amount, 0),
		awaitingMeCount: awaitingMe.n,
		vapidPublicKey: vapidFromEnv(env)?.publicKey ?? null
	};
};

/** Shared preconditions for changing one meal's answer. */
async function openDay(db: Db, dayId: string) {
	const today = await todaysDay(db, dayId);
	if (!today || today.status !== 'open')
		return { error: fail(409, { messageKey: 'order.error.closed' as MessageKey }) };
	return { today };
}

export const actions: Actions = {
	order: async ({ locals, request }) => {
		const db = locals.db;
		const userId = locals.user!.id;
		const form = await request.formData();
		const { today, error } = await openDay(db, String(form.get('dayId') ?? ''));
		if (error) return error;

		const offered = await db
			.select({ itemId: dayItem.itemId })
			.from(dayItem)
			.where(and(eq(dayItem.dayId, today.id), eq(dayItem.available, true)));
		const allowed = new Set(offered.map((o) => o.itemId));

		const wanted = parseOrderForm(form, allowed);
		if (!wanted) return fail(400, { messageKey: 'order.error.invalid' as MessageKey });
		if (wanted.length === 0) return fail(400, { messageKey: 'order.error.empty' as MessageKey });

		await db.batch([
			db
				.insert(response)
				.values({ dayId: today.id, userId, eating: true })
				.onConflictDoUpdate({
					target: [response.dayId, response.userId],
					set: { eating: true, updatedAt: new Date(), addedBy: null }
				}),
			db.delete(orderLine).where(and(eq(orderLine.dayId, today.id), eq(orderLine.userId, userId))),
			db.insert(orderLine).values(
				wanted.map((w) => ({
					dayId: today.id,
					userId,
					itemId: w.itemId,
					quantity12ths: w.quantity
				}))
			)
		]);
		return { saved: 'order' as const };
	},

	skip: async ({ locals, request }) => {
		const db = locals.db;
		const userId = locals.user!.id;
		const form = await request.formData();
		const { today, error } = await openDay(db, String(form.get('dayId') ?? ''));
		if (error) return error;

		await db.batch([
			db
				.insert(response)
				.values({ dayId: today.id, userId, eating: false })
				.onConflictDoUpdate({
					target: [response.dayId, response.userId],
					set: { eating: false, updatedAt: new Date(), addedBy: null }
				}),
			db.delete(orderLine).where(and(eq(orderLine.dayId, today.id), eq(orderLine.userId, userId)))
		]);
		return { saved: 'skip' as const };
	}
};
