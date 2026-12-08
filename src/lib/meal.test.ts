import { describe, expect, it } from 'vitest';
import { createI18n } from '#lib/i18n/index.ts';
import { MEAL_PRESETS, mealLabel, normalizeMeal } from '#lib/meal.ts';

describe('normalizeMeal', () => {
	it('trims and matches preset keys and labels, ignoring case', () => {
		expect(normalizeMeal('  lunch ')).toBe('lunch');
		expect(normalizeMeal('Lunch')).toBe('lunch');
		expect(normalizeMeal('দুপুরের খাবার')).toBe('lunch');
	});

	it('keeps a custom name as typed', () => {
		expect(normalizeMeal('Iftar')).toBe('Iftar');
	});

	it('rejects empty and overly long names', () => {
		expect(normalizeMeal('   ')).toBeNull();
		expect(normalizeMeal('x'.repeat(41))).toBeNull();
	});
});

describe('mealLabel', () => {
	it('translates preset keys', () => {
		expect(mealLabel('breakfast', 'bn')).toBe('নাস্তা');
		expect(mealLabel('snacks', 'en')).toBe('Snacks');
	});

	it('shows a custom name as typed', () => {
		expect(mealLabel('Iftar', 'bn')).toBe('Iftar');
	});
});

describe('i18n meal helper', () => {
	it('labels a meal in the current locale', () => {
		expect(createI18n(() => 'bn').meal(MEAL_PRESETS[1])).toBe('দুপুরের খাবার');
		expect(createI18n(() => 'en').meal('Iftar')).toBe('Iftar');
	});
});
