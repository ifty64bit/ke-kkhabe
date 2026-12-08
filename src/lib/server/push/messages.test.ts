import { describe, expect, it } from 'vitest';
import { formatTaka } from '#lib/money.ts';
import { buildMessage } from './messages.ts';

describe('buildMessage', () => {
	it('dayOpened names the meal, links home, tagged by day', () => {
		const bn = buildMessage('dayOpened', { dayId: 'd1', meal: 'lunch' }, 'bn');
		expect(bn).toMatchObject({ title: 'আজ খাবেন?', url: '/', tag: 'day-d1' });
		expect(bn.body).toContain('দুপুরের খাবার');

		const en = buildMessage('dayOpened', { dayId: 'd1', meal: 'lunch' }, 'en');
		expect(en).toMatchObject({ url: '/', tag: 'day-d1' });
		expect(en.body).toContain('Lunch');
	});

	it('dayFinalized names the meal and formats the charge per locale', () => {
		const en = buildMessage('dayFinalized', { dayId: 'd1', meal: 'lunch', charge: 8500 }, 'en');
		expect(en).toMatchObject({ url: '/ledger', tag: 'bill-d1' });
		expect(en.title).toContain('Lunch');
		expect(en.body).toBe(`Your charge: ${formatTaka(8500, 'en')}`);

		const bn = buildMessage('dayFinalized', { dayId: 'd1', meal: 'lunch', charge: 8500 }, 'bn');
		expect(bn.tag).toBe('bill-d1');
		expect(bn.title).toContain('দুপুরের খাবার');
		expect(bn.body).toBe(`আপনার খরচ: ${formatTaka(8500, 'bn')}`);
	});

	it('settlementPending names the payer and links to the ledger', () => {
		expect(
			buildMessage('settlementPending', { id: 's1', fromName: 'Rahim', amount: 20000 }, 'en')
		).toMatchObject({
			url: '/ledger',
			tag: 'settlement-s1',
			body: `Rahim → you ${formatTaka(20000, 'en')}, waiting for your approval`
		});
	});

	it('settlementDecided approved / rejected with and without reason', () => {
		const approved = buildMessage(
			'settlementDecided',
			{ id: 's1', deciderName: 'Karim', amount: 20000, approved: true, reason: null },
			'en'
		);
		expect(approved).toEqual({
			title: 'Settlement approved',
			body: `Karim approved ${formatTaka(20000, 'en')}`,
			url: '/ledger',
			tag: 'settlement-s1'
		});

		const rejected = buildMessage(
			'settlementDecided',
			{ id: 's1', deciderName: 'Karim', amount: 20000, approved: false, reason: null },
			'en'
		);
		expect(rejected).toEqual({
			title: 'Settlement rejected',
			body: `Karim rejected ${formatTaka(20000, 'en')}`,
			url: '/ledger',
			tag: 'settlement-s1'
		});

		const withReason = buildMessage(
			'settlementDecided',
			{ id: 's1', deciderName: 'Karim', amount: 20000, approved: false, reason: 'not yet' },
			'en'
		);
		expect(withReason.body).toBe(`Karim rejected ${formatTaka(20000, 'en')}: not yet`);
		expect(withReason.url).toBe('/ledger');
		expect(withReason.tag).toBe('settlement-s1');
	});

	it('foodArrived names the meal, opens home, tagged per day, in both locales', () => {
		const en = buildMessage('foodArrived', { dayId: 'd1', meal: 'lunch' }, 'en');
		expect(en).toMatchObject({ body: 'Come and get it', url: '/', tag: 'arrived-d1' });
		expect(en.title).toContain('Lunch');

		const bn = buildMessage('foodArrived', { dayId: 'd1', meal: 'lunch' }, 'bn');
		expect(bn).toMatchObject({ body: 'এসে নিয়ে যান', url: '/', tag: 'arrived-d1' });
		expect(bn.title).toContain('দুপুরের খাবার');
	});

	it('shows a custom meal name verbatim', () => {
		expect(buildMessage('dayOpened', { dayId: 'd2', meal: 'Iftar' }, 'en').body).toContain('Iftar');
		expect(buildMessage('foodArrived', { dayId: 'd2', meal: 'Iftar' }, 'bn').title).toContain(
			'Iftar'
		);
		expect(
			buildMessage('dayFinalized', { dayId: 'd2', meal: 'Iftar', charge: 100 }, 'bn').title
		).toContain('Iftar');
	});
});
