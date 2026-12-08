import { describe, expect, it } from 'vitest';
import type { DayStatus } from '#lib/server/db/schema.ts';
import { mealTaken, pickMeal } from '#lib/server/meals.ts';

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
