<script lang="ts">
	import { resolve } from '$app/paths';
	import MealCard from '#lib/components/today/MealCard.svelte';
	import PushNudge from '#lib/components/today/PushNudge.svelte';
	import { Alert, Button } from '#lib/components/ui/index.ts';
	import { useI18n, type MessageKey } from '#lib/i18n/index.ts';
	import { formatTaka } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const i18n = useI18n();

	const firstName = $derived(data.user?.name.split(' ')[0] ?? '');
	const isManager = $derived(data.user?.role === 'manager');

	type Link = {
		route: '/(app)/ledger' | '/(app)/reports' | '/(app)/manage';
		label: MessageKey;
		hint: MessageKey;
		hintParams?: Record<string, string>;
	};
	type Hint = { hint: MessageKey; hintParams?: Record<string, string> };
	const ledgerHint = $derived.by((): Hint => {
		const owe = formatTaka(data.myOwe, i18n.locale);
		const owed = formatTaka(data.myOwed, i18n.locale);
		if (data.myOwe > 0 && data.myOwed > 0)
			return { hint: 'links.ledgerHintBoth', hintParams: { owe, owed } };
		if (data.myOwe > 0) return { hint: 'links.ledgerHintNeg', hintParams: { amount: owe } };
		if (data.myOwed > 0) return { hint: 'links.ledgerHintPos', hintParams: { amount: owed } };
		return { hint: 'links.ledgerHintZero' };
	});
	const links = $derived<Link[]>([
		{
			route: '/(app)/ledger',
			label: 'links.ledger',
			hint: ledgerHint.hint,
			hintParams: ledgerHint.hintParams
		},
		{ route: '/(app)/reports', label: 'links.reports', hint: 'links.reportsHint' },
		...(isManager
			? [{ route: '/(app)/manage', label: 'links.manage', hint: 'links.manageHint' } satisfies Link]
			: [])
	]);
</script>

<svelte:head><title>{i18n.t('today.headTitle')} · {i18n.t('app.name')}</title></svelte:head>

<main
	class="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-12 text-center"
>
	<p class="text-muted">{i18n.day(data.date)}</p>

	<div class="mt-8 flex w-full flex-col items-center gap-4">
		<PushNudge publicKey={data.vapidPublicKey} />
		{#if data.awaitingMeCount > 0}
			<Alert tone="info" class="w-full max-w-sm text-left">
				{i18n.t('today.awaitingApproval', { count: i18n.num(data.awaitingMeCount) })}
				<a class="font-semibold underline" href={resolve('/(app)/ledger')}>
					{i18n.t('today.awaitingApprovalCta')}
				</a>
			</Alert>
		{/if}

		{#if data.meals.length === 0}
			<h1 class="font-display text-5xl leading-[1.15] text-balance sm:text-6xl">
				{i18n.t('today.prompt', { name: firstName })}
			</h1>
			<p class="text-lg text-muted">{i18n.t('today.noMenu')}</p>
			{#if isManager}
				<Button href={resolve('/(app)/manage')}>{i18n.t('today.noMenuCta')}</Button>
			{:else}
				<p class="text-sm text-muted">{i18n.t('today.noMenuMember')}</p>
			{/if}
		{:else}
			<h1 class="sr-only">{i18n.t('today.headTitle')}</h1>
			<div class="flex w-full flex-col items-center gap-6">
				{#each data.meals as m (m.day.id)}
					<MealCard meal={m} name={firstName} />
				{/each}
			</div>
		{/if}

		{#if form?.messageKey}
			<Alert tone="danger" class="w-full max-w-sm text-left">{i18n.t(form.messageKey)}</Alert>
		{/if}
	</div>
</main>

<nav aria-label={i18n.t('links.label')} class="mx-auto w-full max-w-xl px-6 pb-10">
	<ul
		class="grid gap-2 border-t border-border pt-3"
		style:grid-template-columns="repeat({links.length}, minmax(0, 1fr))"
	>
		{#each links as link (link.route)}
			<li>
				<a
					href={resolve(link.route)}
					class="flex flex-col items-center gap-0.5 rounded-control px-2 py-3 text-center transition-colors hover:bg-surface-2"
				>
					<span class="font-semibold">{i18n.t(link.label)}</span>
					<span class="text-xs text-muted">{i18n.t(link.hint, link.hintParams)}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>
