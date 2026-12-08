# Meal Sessions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a date hold several meals (breakfast, lunch, snacks, dinner, custom), each a full independent day, and restore 8 December's lost breakfast.

**Architecture:** `day` gains a `meal` text column with a unique (date, meal) index; everything that today looks up "the day for today's date" instead takes a `dayId` or lists today's meals. Ledger and charge math already work per day id and stay unchanged; the report keeps one cell per date and adds per-meal sections.

**Tech Stack:** SvelteKit (Svelte 5) on Cloudflare Workers, D1 + Drizzle, Vitest, Tailwind v4, Bun.

**Spec:** `docs/superpowers/specs/2026-12-08-meal-sessions-design.md`

## Global Constraints

- Money is integer poisha; charges go through `computeBreakdown` / `chargesForDay` only.
- Every user-visible string goes through `useI18n` / `translate`, in both `bn.ts` and `en.ts`.
- UI is built from `src/lib/components/ui` with semantic tokens; no sidebar (see memory: ui-primitives-and-design).
- Meal value: a preset key `breakfast` | `lunch` | `snacks` | `dinner`, or a custom name trimmed to 1–40 chars.
- Preset labels: `meal.breakfast` নাস্তা / Breakfast, `meal.lunch` দুপুরের খাবার / Lunch, `meal.snacks` বিকেলের নাস্তা / Snacks, `meal.dinner` রাতের খাবার / Dinner.
- Meals on a date are ordered by `day.createdAt`.
- No `event.platform`; push sends keep using `queueNotify` (see memory: cloudflare-no-platform).
- Deviation from spec, my call: the unique index is plain `(date, meal)`; case-insensitive duplicates are rejected in the app by `normalizeMeal` (custom text equal to a preset label or key, ignoring case, becomes that preset key).

## Review Focus

1. A stale Manage or Today form posts a `dayId` from yesterday or a different meal: every action must reject a day whose `date !== dhakaToday()` (or whose status is wrong) instead of acting on it. → tests in Task 4 and Task 6.
2. Two managers start "lunch" at the same moment: the second gets `manage.error.mealExists`, not a 500. → Task 4.
3. A manager types "Lunch" or "দুপুরের খাবার" as a custom name: it must become the `lunch` preset, so the duplicate is caught. → Task 1.
4. A person ate breakfast and skipped lunch on one date: the report cell is `ate`, its charge is breakfast's charge, and the popover shows lunch as skipped. → Task 7.
5. Breakfast is finalized while lunch is open: Today shows breakfast collapsed and lunch's prompt; ordering lunch must not touch breakfast's lines. → Task 6.

---

### Task 1: Meal names and labels

**Files:**

- Create: `src/lib/meal.ts`, `src/lib/meal.test.ts`
- Modify: `src/lib/i18n/bn.ts`, `src/lib/i18n/en.ts`, `src/lib/i18n/index.ts` (add `meal` to `createI18n`)

**Interfaces:**

- Produces: `MEAL_PRESETS = ['breakfast','lunch','snacks','dinner'] as const`, `type MealPreset`, `normalizeMeal(input: string): string | null` (null when empty or > 40 chars after trim), `mealLabel(meal: string, locale: Locale): string`, `i18n.meal(meal: string): string`.

- [ ] **Step 1: Write failing tests in `src/lib/meal.test.ts`**

```ts
expect(normalizeMeal('  lunch ')).toBe('lunch');
expect(normalizeMeal('Lunch')).toBe('lunch');
expect(normalizeMeal('দুপুরের খাবার')).toBe('lunch');
expect(normalizeMeal('Iftar')).toBe('Iftar');
expect(normalizeMeal('   ')).toBeNull();
expect(normalizeMeal('x'.repeat(41))).toBeNull();
expect(mealLabel('breakfast', 'bn')).toBe('নাস্তা');
expect(mealLabel('snacks', 'en')).toBe('Snacks');
expect(mealLabel('Iftar', 'bn')).toBe('Iftar');
```

- [ ] **Step 2: Run `bun run test src/lib/meal.test.ts`** — expect FAIL (module missing).
- [ ] **Step 3: Add the four `meal.*` keys to both dictionaries; implement `meal.ts`** (`normalizeMeal` compares lowercase input against each preset key and both locales' labels).
- [ ] **Step 4: Run the test** — expect PASS.
- [ ] **Step 5: Commit** `Meals: preset keys, labels and name normalizing`

### Task 2: Schema, migration and existing-data relabel

**Files:**

- Modify: `src/lib/server/db/schema.ts` (`day`)
- Create: `drizzle/0004_*.sql` (generated, then hand-appended), `drizzle/meta/*` (generated)

**Interfaces:**

- Produces: `day.meal: string` (not null, default `'breakfast'`), index `day_date_meal_uq` on `(date, meal)`; `day_date_uq` removed.

- [ ] **Step 1: Change `day`**: add `meal: text('meal').notNull().default('breakfast')`; replace the unique index with `uniqueIndex('day_date_meal_uq').on(t.date, t.meal)`.
- [ ] **Step 2: `bun run db:generate`**, then append to the generated SQL:

```sql
UPDATE day SET meal = 'lunch' WHERE date IN ('2026-12-01', '2026-12-08');
DELETE FROM day_item WHERE day_id IN (SELECT id FROM day WHERE date IN ('2026-12-01', '2026-12-08'))
  AND item_id IN (SELECT id FROM item WHERE name IN ('পরোটা', 'মুগডাল', 'বুটের ডাল'))
  AND NOT EXISTS (SELECT 1 FROM order_line o WHERE o.day_id = day_item.day_id AND o.item_id = day_item.item_id);
```

- [ ] **Step 3: `bun run db:migrate:local`** — expect success; `wrangler d1 execute ke-khabe --local --command "select date, meal from day"` lists every day with a meal.
- [ ] **Step 4: `bun run check`** — expect PASS (`meal` has a default, so no caller breaks yet).
- [ ] **Step 5: Commit** `Meals: day.meal column, unique per date and meal`

### Task 3: Push messages name the meal

**Files:**

- Modify: `src/lib/server/push/events.ts`, `messages.ts`, `recipients.ts`, their tests; `bn.ts`/`en.ts` (`push.dayOpened.body`, `push.dayFinalized.title`, `push.foodArrived.title` gain `{meal}`)

**Interfaces:**

- Produces: `PushData.dayOpened = { dayId: string; meal: string }`, `dayFinalized = { dayId: string; meal: string; charge: number }`, `foodArrived = { dayId: string; meal: string }`; `finalizedRecipients(charges: Map<string, number>, d: { id: string; meal: string })`, `arrivedRecipients(responses, d: { id: string; meal: string })`.

- [ ] **Step 1: Update tests**: `buildMessage('dayOpened', { dayId: 'd1', meal: 'lunch' }, 'bn')` has `tag === 'day-d1'` and body containing `দুপুরের খাবার`; `foodArrived` tag `arrived-d1`, title contains the meal label; `dayFinalized` tag `bill-d1`; a custom meal `'Iftar'` appears verbatim.
- [ ] **Step 2: Run `bun run test src/lib/server/push`** — expect FAIL.
- [ ] **Step 3: Implement** using `mealLabel(d.meal, locale)` as the `{meal}` param.
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: Commit** `Push: name the meal, one tag per meal`

### Task 4: Manage server works per meal

**Files:**

- Modify: `src/routes/(app)/manage/+page.server.ts`
- Create: `src/lib/server/meals.ts`, `src/lib/server/meals.test.ts`

**Interfaces:**

- Consumes: `normalizeMeal` (Task 1), `day.meal` (Task 2), push signatures (Task 3).
- Produces: `pickMeal<T extends { id: string; status: DayStatus; createdAt: Date }>(meals: T[], wanted: string | null): T | null` (wanted id if present, else newest non-finalized, else newest); `todaysDay(db, dayId: string): Promise<Day | null>` (row only if `date === dhakaToday()`). Load returns `meals: { id, meal, status }[]` (creation order) and `day` = the picked meal (adds `meal`). Every action reads `dayId` from the form. `start` reads `meal` and returns `manage.error.mealExists` (409) on a duplicate.

- [ ] **Step 1: Write `meals.test.ts`** for `pickMeal`: wanted id wins; without it, newest open beats an older finalized; all finalized → newest; empty → null; unknown wanted id falls back to the default rule.
- [ ] **Step 2: Run** — expect FAIL. **Step 3: Implement** `pickMeal` and `todaysDay`.
- [ ] **Step 4: Rework the page server**: load reads `url.searchParams.get('day')`; `todayFor` is replaced by `todaysDay(db, String(form.get('dayId')))` in `setItems`, `close`, `foodArrived`, `reopenOrders`, `cancelDay`, `saveMemberOrder`, `finalize`, `reopenDay` (missing/stale → `manage.error.status`, 409). `start`: `normalizeMeal(form.get('meal'))` null → `manage.start.error.meal` (400); existing (date, meal) or a UNIQUE error matching `day_date_meal_uq` → `manage.error.mealExists`; on success it returns `{ saved: true, dayId }` and the page navigates to `?day=<dayId>`. `lastDayItems` comes from the newest day with the same `meal`, excluding today's. "Food arrived" check stays per `dayId`. Add the three new message keys in both locales.
- [ ] **Step 5: `bun run test && bun run check`** — expect PASS.
- [ ] **Step 6: Commit** `Manage: every action targets one meal`

### Task 5: Manage UI: meal switcher and start form

**Files:**

- Modify: `src/routes/(app)/manage/+page.svelte`, `src/lib/components/manage/{MenuDialog,MemberOrderDialog,FinalizeDialog}.svelte`, `bn.ts`/`en.ts`

**Interfaces:**

- Consumes: load data from Task 4 (`meals`, `day.id`, `day.meal`).

- [ ] **Step 1: Switcher**: `SegmentedControl` of `data.meals` (label `i18n.meal(m.meal)` + status badge) plus "+ নতুন খাবার" / "+ New meal"; selecting navigates to `?day=<id>`; "new" shows the start form. Hidden when there are no meals (the start form shows directly).
- [ ] **Step 2: Start form**: radio list of presets not used today, plus "অন্য…" / "Other…" with an `Input name="meal"` (maxlength 40); the item checklist is unchanged.
- [ ] **Step 3: Every form** (`setItems`, `close`, `foodArrived`, `reopenOrders`, `cancelDay`, `saveMemberOrder`, `finalize`, `reopenDay`) gets `<input type="hidden" name="dayId" value={data.day.id}>`.
- [ ] **Step 4: Run `bun run dev`**, as a manager: start breakfast, start lunch, switch between them, close/finalize lunch while breakfast stays open; start "lunch" again → error shown.
- [ ] **Step 5: `bun run check && bun run lint`**, commit `Manage: meal switcher and meal picker`

### Task 6: Today shows every meal

**Files:**

- Modify: `src/routes/(app)/+page.server.ts`, `src/routes/(app)/+page.svelte`, `src/lib/components/today/OrderDialog.svelte`
- Create: `src/lib/components/today/MealCard.svelte`

**Interfaces:**

- Consumes: `todaysDay` (Task 4), `i18n.meal` (Task 1).
- Produces: load returns `meals: MealToday[]` in creation order, where `MealToday` is today's current per-day payload (`day`, `items`, `response`, `lines`, `openShares`, `charge`, `receipt`) plus `meal`; drafts excluded. `order`/`skip` read `dayId` from the form.

- [ ] **Step 1: Server**: move `loadToday`'s per-day body into `loadMeal(db, userId, dayRow)`; load all today's non-draft days ordered by `createdAt` and map them. `openDay(db, dayId)` uses `todaysDay` and still requires `open`; `order`/`skip` filter by that `dayId` only.
- [ ] **Step 2: `MealCard.svelte`**: the current status body from `+page.svelte` (prompt / order / closed / receipt) for one meal, with the meal name as heading. A finalized meal renders as one collapsed row (`{meal} · চূড়ান্ত · আপনার খরচ {amount} ›`) expanding to the `Receipt`. The prompt uses `today.prompt` as now.
- [ ] **Step 3: Page**: no meals → the current no-menu state; otherwise `{#each data.meals as m (m.day.id)}<MealCard … />`. Forms and `OrderDialog` post a hidden `dayId`.
- [ ] **Step 4: Run `bun run dev`**: with breakfast finalized and lunch open, order lunch, then confirm in the database that breakfast's `order_line` rows are unchanged. Post `?/order` with a yesterday `dayId` → `order.error.closed`.
- [ ] **Step 5: `bun run check && bun run lint`**, commit `Today: one card per meal`

### Task 7: Monthly report per meal

**Files:**

- Modify: `src/lib/report.ts`, `src/lib/report.test.ts`, `src/lib/server/report.ts` (select `day.meal`, `day.createdAt`), `src/lib/components/reports/{DaySquare,DayDetail,Legend,MonthCalendar,TeamGrid}.svelte`, `src/routes/(app)/reports/+page.svelte`, `bn.ts`/`en.ts`

**Interfaces:**

- Produces: `MonthDayInput` gains `meal: string; createdAt: Date`. `CellState` `'noBreakfast'` → `'noMeal'`. New `MealCell = { dayId: string; meal: string; state: Exclude<CellState,'noMeal'>; final; lines; deliveryShare; discountShare; charge; paid }`. `Cell` keeps its fields as date totals and adds `meals: MealCell[]` (creation order). `Cell.final` = every meal final; `Cell.charge` = sum of finalized meals' charges, or null when none are final. `MonthReport.totals.breakfastDays` → `mealDays` (distinct dates). `days` entries gain nothing; the list is distinct dates.

- [ ] **Step 1: Add failing tests**: two meals on 2026-11-05 (breakfast finalized, Ayesha ate, charge X; lunch finalized, Ayesha skipped) → cell `state 'ate'`, `charge X`, `meals.length 2`, `meals[1].state 'skipped'`; both skipped → `'skipped'`; one skipped and one unanswered → `'noAnswer'`; `totals.mealDays === 1` and `daysEaten === 1` for that date; fee of one meal isn't shared with the other meal's eaters (compare to `computeBreakdown` per meal). Update existing fixtures to pass `meal: 'breakfast', createdAt`.
- [ ] **Step 2: Run `bun run test src/lib/report.test.ts`** — expect FAIL.
- [ ] **Step 3: Implement**: build a `MealCell` per day exactly as today's per-day cell, then group by date into a `Cell` (state rule: any `ate` → `ate`; else all answered meals `skipped` and none `noAnswer` → `skipped`; else `noAnswer`).
- [ ] **Step 4: Run tests** — expect PASS.
- [ ] **Step 5: UI**: `DayDetail` renders one section per `meals` entry with `i18n.meal(m.meal)` as heading, using the existing lines/shares/charge markup; rename legend/aria keys to `reports.legend.noMeal`, `reports.cell.noMeal` (খাবার ছিল না / No meal); `reports.totals.breakfastDays` → `reports.totals.mealDays` (খাবারের দিন / Meal days).
- [ ] **Step 6: `bun run check && bun run lint`**, commit `Report: meals within each date`

### Task 8: Ledger lists meals

**Files:**

- Modify: `src/lib/ledger.ts` (`LedgerDay`, `TransferDay`), `src/lib/ledger.test.ts`, `src/lib/server/ledger.ts`, `src/routes/(app)/ledger/+page.server.ts`, `src/lib/components/ledger/TransferDays.svelte`

**Interfaces:**

- Produces: `LedgerDay.meal: string`; `TransferDay` gains `meal: string`; same-date days sort by date then `dayId` order of input (server selects days ordered by `date, createdAt`).

- [ ] **Step 1: Test**: two finalized days on one date, both owed to the same payer → the suggestion lists two `days` entries with distinct `dayId` and their own `meal`.
- [ ] **Step 2: Run** — expect FAIL. **Step 3: Implement**, and in `TransferDays.svelte` key `{#each}` by `d.dayId` and show `{i18n.day(d.date)} · {i18n.meal(d.meal)}`.
- [ ] **Step 4: `bun run test && bun run check`**, commit `Ledger: show the meal behind each day`

### Task 9: Wording and requirements

**Files:**

- Modify: `src/lib/i18n/bn.ts`, `src/lib/i18n/en.ts`, `docs/REQUIREMENTS.md`, `README.md` (first line)

- [ ] **Step 1**: `grep -n "নাস্তা\|[Bb]reakfast" src/lib/i18n/*.ts` and change each general-meaning string to খাবার / meal (e.g. `today.closedNote`, `ledger.emptyBody`, `reports.emptyTitle`, `login.tagline`, `notifications.prefs.*`, `manage.today.empty*`, `manage.arrived.*` → `{meal} চলে এসেছে`); `meal.breakfast` keeps নাস্তা.
- [ ] **Step 2**: REQUIREMENTS.md: add a "Meals" section (presets, custom name, one per name per date, independent flow) and make "breakfast" generic in Daily flow, Notifications and Reports.
- [ ] **Step 3**: `bun run check && bun run lint && bun run test`, commit `Copy: meal instead of breakfast`

### Task 10: Restore 8 December breakfast

**Files:**

- Create: `scripts/restore-2026-12-08-breakfast.ts` (pattern of `scripts/reset-orders.ts`: `--local`/`--remote`, confirmation and Time Travel bookmark on remote)

**Interfaces:**

- Consumes: Task 2's migration must be applied first; the script aborts if a `breakfast` day already exists for 2026-12-08.

- [ ] **Step 1: Write the script**. It looks up Rafi (`jbc.ahamed@gmail.com`), Ifty (`efte404@gmail.com`), পরোটা and মুগডাল by name, then in one `d1 execute` batch inserts:
  - `day`: date `2026-12-08`, meal `breakfast`, status `finalized`, delivery_fee 1700, discount 2500, created_by Rafi, created_at `2026-12-08T09:10:46+06:00`, finalized_at `2026-12-08T11:54:05+06:00`, finalized_by Rafi;
  - `day_item`: পরোটা total_cost 6400, মুগডাল total_cost 9600, both available;
  - `response` eating = 1 for both; `order_line` পরোটা 24/24 and মুগডাল 12/12 for both;
  - `bill_payment` Rafi 15200;
  - `audit_log` action `day.restore`, actor Ifty (who runs it), data `{"reason":"breakfast overwritten by lunch on the same day; rebuilt from audit log","itemsTotal":16000,"deliveryFee":1700,"discount":2500,"grandTotal":15200}`.
- [ ] **Step 2: Run `--local`** against a local DB that has a matching 2026-12-08 lunch, then verify with a query that `chargesForDay` gives 7600 to each of the two.
- [ ] **Step 3: Commit** `Script: restore 8 December breakfast`
- [ ] **Step 4 (production, only after the user confirms the deploy):** `bun run db:migrate:remote`, deploy, `bun scripts/restore-2026-12-08-breakfast.ts --remote`, then query the breakfast day's charges (7600 each) and that the lunch day is unchanged (11 Tehari lines, Rafi paid 191400).
