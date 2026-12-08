<script lang="ts">
	import { enhance } from '$app/forms';
	import OrderDialog from './OrderDialog.svelte';
	import Receipt from './Receipt.svelte';
	import { Button } from '#lib/components/ui/index.ts';
	import { useI18n } from '#lib/i18n/index.ts';
	import { formatTaka, type Poisha } from '#lib/money.ts';
	import { formatQty } from '#lib/quantity.ts';

	type Item = {
		id: string;
		name: string;
		unitBn: string;
		unitEn: string;
		available: boolean;
		totalCost: number | null;
	};

	type ReceiptData = {
		lines: { itemId: string; quantity: number; unitPrice: Poisha; amount: Poisha }[];
		deliveryShare: Poisha;
		discountShare: Poisha;
		total: Poisha;
	};

	type Meal = {
		meal: string;
		day: { id: string; status: 'draft' | 'open' | 'closed' | 'finalized' };
		items: Item[];
		response: { eating: boolean } | null;
		lines: Record<string, number>;
		openShares: Record<string, number>;
		charge: Poisha | null;
		receipt: ReceiptData | null;
	};

	let {
		meal,
		name
	}: {
		meal: Meal;
		/** The viewer's first name, for the prompt. */
		name: string;
	} = $props();

	const i18n = useI18n();

	let ordering = $state(false);
	let skipping = $state(false);

	const status = $derived(meal.day.status);
	const mealName = $derived(i18n.meal(meal.meal));
	const orderSummary = $derived(
		meal.items
			.filter((i) => (meal.lines[i.id] ?? 0) > 0)
			.map(
				(i) =>
					`${i.name} ${formatQty(meal.lines[i.id], i18n.locale)} ${i18n.pick(i.unitBn, i.unitEn)}`
			)
			.join(', ')
	);
	const answered = $derived(meal.response !== null);
	const eating = $derived(meal.response?.eating === true && orderSummary.length > 0);
	const receiptLines = $derived(
		meal.receipt
			? meal.receipt.lines.map((l) => {
					const item = meal.items.find((i) => i.id === l.itemId);
					return {
						...l,
						name: item?.name ?? '',
						unitBn: item?.unitBn ?? '',
						unitEn: item?.unitEn ?? ''
					};
				})
			: []
	);

	const skipEnhance = () => {
		skipping = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			skipping = false;
			await update();
		};
	};
</script>

{#if status === 'finalized'}
	{#if meal.receipt}
		<details class="group w-full max-w-sm border-b border-border text-left">
			<summary
				class="flex cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden"
			>
				<span>
					{i18n.t('today.mealFinalized', {
						meal: mealName,
						amount: formatTaka(meal.charge ?? 0, i18n.locale)
					})}
				</span>
				<svg
					viewBox="0 0 24 24"
					class="size-4 shrink-0 text-muted transition-transform group-open:rotate-90"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg
				>
			</summary>
			<div class="pb-4">
				<Receipt
					lines={receiptLines}
					deliveryShare={meal.receipt.deliveryShare}
					discountShare={meal.receipt.discountShare}
					total={meal.receipt.total}
				/>
			</div>
		</details>
	{:else}
		<p class="w-full max-w-sm border-b border-border py-3 text-left">
			{i18n.t('today.mealFinalizedNone', { meal: mealName })}
		</p>
	{/if}
{:else}
	<section class="flex w-full max-w-sm flex-col items-center gap-3">
		<h2 class="font-display text-2xl leading-tight">{mealName}</h2>
		{#if status === 'open'}
			<p class="font-display text-3xl leading-tight text-balance">
				{i18n.t('today.prompt', { name })}
			</p>
			{#if eating}
				<p class="text-lg">
					{i18n.t('today.yourOrder')} <span class="font-semibold">{orderSummary}</span>
				</p>
				<div class="flex flex-wrap justify-center gap-2">
					<Button variant="secondary" onclick={() => (ordering = true)}>
						{i18n.t('today.change')}
					</Button>
					<form method="POST" action="?/skip" use:enhance={skipEnhance}>
						<input type="hidden" name="dayId" value={meal.day.id} />
						<Button type="submit" variant="ghost" loading={skipping}>
							{i18n.t('today.skipToday')}
						</Button>
					</form>
				</div>
			{:else}
				{#if answered}
					<p class="text-lg text-muted">{i18n.t('today.saidNo')}</p>
				{/if}
				<div class="flex w-full flex-col gap-2 sm:flex-row">
					<Button size="lg" class="sm:flex-1" onclick={() => (ordering = true)}>
						{i18n.t('today.yes')}
					</Button>
					{#if !answered}
						<form
							method="POST"
							action="?/skip"
							class="flex flex-col sm:flex-1 sm:flex-row"
							use:enhance={skipEnhance}
						>
							<input type="hidden" name="dayId" value={meal.day.id} />
							<Button
								type="submit"
								size="lg"
								variant="secondary"
								class="sm:flex-1"
								loading={skipping}
							>
								{i18n.t('today.no')}
							</Button>
						</form>
					{/if}
				</div>
				<p class="text-sm text-muted">{i18n.t('today.editUntilClose')}</p>
			{/if}
		{:else if status === 'closed'}
			<p class="text-lg">
				{#if eating}
					{i18n.t('today.yourOrder')} <span class="font-semibold">{orderSummary}</span>
				{:else}
					{i18n.t('today.closedNone')}
				{/if}
			</p>
			<p class="text-sm text-muted">{i18n.t('today.closedNote')}</p>
		{/if}
	</section>

	{#if status === 'open'}
		<OrderDialog
			bind:open={ordering}
			dayId={meal.day.id}
			items={meal.items}
			initial={meal.lines}
			openShares={meal.openShares}
		/>
	{/if}
{/if}
