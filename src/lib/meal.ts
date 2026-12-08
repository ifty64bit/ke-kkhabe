import { bn, type MessageKey } from '#lib/i18n/bn.ts';
import { en } from '#lib/i18n/en.ts';
import type { Locale } from '#lib/i18n/index.ts';

/** Built-in meal types; a day's meal is one of these keys or a custom name. */
export const MEAL_PRESETS = ['breakfast', 'lunch', 'snacks', 'dinner'] as const;
export type MealPreset = (typeof MEAL_PRESETS)[number];

/** Longest allowed custom meal name, after trimming. */
const MAX_MEAL_LENGTH = 40;

/** Both dictionaries directly, not through `createI18n`, so this module never cycles with i18n. */
const dictionaries: Record<Locale, Record<MessageKey, string>> = { bn, en };

const isPreset = (value: string): value is MealPreset => MEAL_PRESETS.includes(value as MealPreset);

const presetLabel = (preset: MealPreset, locale: Locale) =>
	dictionaries[locale][`meal.${preset}` as MessageKey];

/**
 * Turn a manager's meal input into the value stored on `day.meal`: a preset key when the text
 * matches a key or a preset label in either language (ignoring case), else the trimmed custom
 * name. Returns null when the trimmed name is empty or longer than `MAX_MEAL_LENGTH`.
 */
export function normalizeMeal(input: string): string | null {
	const name = input.trim();
	if (!name || name.length > MAX_MEAL_LENGTH) return null;
	const lower = name.toLowerCase();
	for (const preset of MEAL_PRESETS) {
		if (lower === preset) return preset;
		if (lower === presetLabel(preset, 'bn').toLowerCase()) return preset;
		if (lower === presetLabel(preset, 'en').toLowerCase()) return preset;
	}
	return name;
}

/** The meal's display name: preset keys translate, custom names show as typed. */
export const mealLabel = (meal: string, locale: Locale): string =>
	isPreset(meal) ? presetLabel(meal, locale) : meal;
