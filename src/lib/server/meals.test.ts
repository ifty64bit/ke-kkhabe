import { describe, expect, it } from 'vitest';
import type { DayStatus } from '#lib/server/db/schema.ts';
import { lastItemsByMeal, mealTaken, pickMeal } from '#lib/server/meals.ts';

type Meal = { id: string; status: DayStatus; createdAt: Date };
const meal = (id: string, status: DayStatus, at: string): Meal => ({
	id,
	status,
	createdAt: new Date(at)
});

describe('pickMeal', () => {
	it('returns the wanted meal when it is among today’s', () => {
		const breakfast = meal('b', 'finalized', '2026-12-08T08:00:00Z');
		const lunch = meal('l', 'open', '2026-12-08T12:00:00Z');
		expect(pickMeal([breakfast, lunch], 'b')).toBe(breakfast);
	});

	it('prefers the newest unfinished meal over an older finalized one', () => {
		const breakfast = meal('b', 'finalized', '2026-12-08T08:00:00Z');
		const lunch = meal('l', 'open', '2026-12-08T12:00:00Z');
		expect(pickMeal([breakfast, lunch], null)).toBe(lunch);
	});

	it('returns the newest meal when every one is finalized', () => {
		const breakfast = meal('b', 'finalized', '2026-12-08T08:00:00Z');
		const lunch = meal('l', 'finalized', '2026-12-08T12:00:00Z');
		expect(pickMeal([breakfast, lunch], null)).toBe(lunch);
	});

	it('returns null when there are no meals', () => {
		expect(pickMeal([], null)).toBeNull();
		expect(pickMeal([], 'b')).toBeNull();
	});

	it('falls back to the default rule for an unknown wanted id', () => {
		const breakfast = meal('b', 'finalized', '2026-12-08T08:00:00Z');
		const lunch = meal('l', 'closed', '2026-12-08T12:00:00Z');
		expect(pickMeal([breakfast, lunch], 'nope')).toBe(lunch);
	});
});

describe('lastItemsByMeal', () => {
	type Row = { dayId: string; meal: string; date: string; createdAt: Date; itemId: string };
	const row = (meal: string, date: string, itemId: string, id = `${meal}-${date}`): Row => ({
		dayId: id,
		meal,
		date,
		createdAt: new Date(`${date}T08:00:00Z`),
		itemId
	});

	it('keeps only the newest day for each meal', () => {
		const rows = [
			row('breakfast', '2026-12-01', 'a', 'b1'),
			row('breakfast', '2026-12-01', 'b', 'b1'),
			row('breakfast', '2026-12-05', 'c', 'b2'),
			row('breakfast', '2026-12-05', 'd', 'b2')
		];
		expect(lastItemsByMeal(rows)).toEqual({ breakfast: ['c', 'd'] });
	});

	it('keeps breakfast and lunch on the same date separate', () => {
		const rows = [row('breakfast', '2026-12-05', 'a', 'b'), row('lunch', '2026-12-05', 'b', 'l')];
		expect(lastItemsByMeal(rows)).toEqual({ breakfast: ['a'], lunch: ['b'] });
	});

	it('returns an empty object when there are no rows', () => {
		expect(lastItemsByMeal([])).toEqual({});
	});
});

describe('mealTaken', () => {
	it('matches a name already used, ignoring case', () => {
		expect(mealTaken(['Iftar'], 'iftar')).toBe(true);
		expect(mealTaken(['lunch'], 'Lunch')).toBe(true);
	});

	it('is false when the name is new', () => {
		expect(mealTaken(['lunch'], 'snacks')).toBe(false);
		expect(mealTaken([], 'lunch')).toBe(false);
	});
});
