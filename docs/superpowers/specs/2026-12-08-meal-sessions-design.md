# Meal sessions (breakfast, lunch, snacks…): design

Date: 2026-12-08 · Status: approach A chosen in chat; this doc awaits approval

## Why

The office now orders lunch too, not just breakfast. The app allows one `day` per date
(`day_date_uq`), so on 8 December the manager reopened the finalized breakfast, marked its
items unavailable, added Tehari and ran lunch on the same row. Lunch replaced the breakfast
orders, prices and bill payment: Ifty and Rafi's breakfast (৳152, paid by Rafi) vanished from
the ledger. 1 December was run the same way (no breakfast orders were lost that day).

People want several meals a day (breakfast, lunch, snacks, and so on), each with the same
flow as breakfast today: open a menu → everyone is notified → people order → close →
finalize → the bill is paid.

## Goals

- Any number of meals on a date, each a full, independent day: own menu, status, orders,
  delivery fee, discount, payers, charges.
- Every screen that shows "today" or "a day" shows the meal too.
- Restore 8 December's breakfast as its own finalized meal.

## Non-goals

- Per-meal notification preferences (the five event toggles stay as they are).
- Default menus or times per meal type; a managed list of meal types (approach B).
- Automatic scheduling or cutoffs (still out of scope).

## Anti-goals

- A member must never again lose an order because a manager started another meal.
- The ledger and reports must not count one meal's fee or discount against another meal's eaters.

## Approaches

- **A. A meal label on each day (chosen).** `day.meal` plus a unique index on (date, meal).
  The ledger, charges and finalize already work per day id, so they barely change.
- B. Meal types as a managed catalog (table + Manage screen). More flexible (default menus,
  times) but one more catalog to maintain. Rejected for now; A can grow into it.
- C. Unnamed "session 1, 2…" per date. Least work, but notifications and reports can't
  say which meal, so people can't tell orders apart. Rejected.

## Data model

- `day.meal` text, not null. The value is a preset key (`breakfast`, `lunch`, `snacks`,
  `dinner`) or a custom name a manager typed (trimmed, 1–40 chars).
- Drop `day_date_uq`; add `day_date_meal_uq` on `(date, meal)`; the app treats names case-insensitively (presets via `normalizeMeal`, custom names by comparing lowercased against today's meals). Starting a meal that
  already exists today fails with "this meal is already open today".
- Display: preset keys translate through i18n (`meal.breakfast` = নাস্তা / Breakfast,
  `meal.lunch` = দুপুরের খাবার / Lunch, `meal.snacks` = বিকেলের নাস্তা / Snacks,
  `meal.dinner` = রাতের খাবার / Dinner); a custom name shows as typed. One helper,
  `mealLabel(meal, locale)`, used everywhere.
- Meals on a date are ordered by `day.createdAt`.

### Migration of existing rows

- Every existing day gets `meal = 'breakfast'`, except 2026-12-01 and 2026-12-08, which
  were lunches: they get `lunch`.
- On those two lunch days, delete the leftover breakfast `day_item` rows (পরোটা, মুগডাল,
  বুটের ডাল: unavailable, cost 0, no order lines).

## Restoring 8 December breakfast

Run once against production, after the migration and in the same release, as a reviewed
SQL script in `scripts/` (not a migration):

- New `day`: date 2026-12-08, meal `breakfast`, status `finalized`, delivery fee ৳17,
  discount ৳25, created by Rafi at 09:10, finalized by Rafi at 11:54 (times from the audit log).
- `day_item`: পরোটা total ৳64 (4 × ৳16), মুগডাল total ৳96 (2 × ৳48). Item total ৳160,
  matching the audit log. (Ifty recalled পরোটা ৳15 and মুগডাল ৳48, which give ৳156; the
  finalized total was ৳160, so পরোটা is entered at ৳16 to keep Rafi's ৳152 payment intact.
  Decided by Ifty, 2026-12-08.)
- Ifty and Rafi: `response.eating = true`, order lines পরোটা 2 + মুগডাল 1 (24 and 12 twelfths,
  final quantities the same).
- `bill_payment`: Rafi ৳152.
- One `audit_log` row, `day.restore`, recording that the breakfast was rebuilt from the audit log.
- Expected result: each is charged ৳76 (৳80 items + ৳8.50 delivery − ৳12.50 discount);
  Ifty owes Rafi ৳76 more than before. Check this with a query after running it.

## Screens

### Today (`/`)

Today's non-draft meals stack top to bottom in creation order, each with its own heading
(the meal name) and the current prompt/order/receipt card for that meal's status. A finalized
meal collapses to a one-line summary ("নাস্তা · ৳76 ›") that expands to the receipt, so the
open meal stays first in attention. No meals: the current "no menu yet" state.

`order` and `skip` take a `dayId` from the form. The server checks that the day is today's
and `open`. The order dialog and share offers work per meal.

```
নাস্তা · চূড়ান্ত · আপনার খরচ ৳৭৬              ›
─────────────────────────────────────────────
দুপুরের খাবার
আজ খাবেন, Ifty?
[ হ্যাঁ, খাবো ]   [ আজ না ]
```

### Manage (`/manage`)

- A meal switcher at the top (`SegmentedControl`): one segment per meal today, plus
  "+ নতুন খাবার". The selected meal is in the URL (`?day=<id>`); default is the newest
  meal that is not finalized, else the newest.
- "+ নতুন খাবার" opens the start form with a meal picker: the four presets as choices plus
  "অন্য…" with a text field. Presets already used today are disabled. The item checklist
  starts from the last day with the **same meal**, not the last day overall.
- Every action (`setItems`, `close`, `foodArrived`, `reopenOrders`, `cancelDay`,
  `saveMemberOrder`, `finalize`, `reopenDay`) takes `dayId` from the form instead of looking
  up "today's day". It checks that the day is dated today, plus the same status rules as now.
  (My call: renaming a meal after it starts is not supported; cancel it and start again.)
- "Food arrived" is once per meal.

### Ledger and settlement days

Wherever a day is listed (transfer days, `TransferDays.svelte`, ledger history), show
"৮ ডিসেম্বর · দুপুরের খাবার". Two meals on one date are two lines. Keys use `dayId`, not date.

### Monthly report

- A calendar cell is still one date. Its state is `ate` if the person ate at any meal that
  date, `skipped` if every meal they answered was a no, else `noAnswer`. Charge and paid
  are summed over the date's meals.
- The popover lists each meal as its own section (heading, lines, fee/discount shares, charge).
- `aria-label` gives the date total ("৮ ডিসেম্বর: খেয়েছেন, ৳…").
- Totals: "নাস্তার দিন" becomes "খাবারের দিন" (dates with any meal). `noBreakfast` is
  renamed `noMeal` ("খাবার ছিল না").
- `cells` stays keyed by date; `Cell` gains `meals: MealCell[]` and its top-level fields
  become the date's totals.

### Notifications

- `dayOpened`, `dayFinalized` and `foodArrived` carry `meal`. Titles and bodies name the meal
  ("দুপুরের খাবার অর্ডার চলছে, এখনই জানান"; "নাস্তা চলে এসেছে" → "{meal} চলে এসেছে").
- Tags include the day id (`day-${dayId}`, `bill-${dayId}`, `arrived-${dayId}`), so one meal's
  notification doesn't replace another's.

## Wording

Text that means "the meal" in general moves from নাস্তা to খাবার (for example
`today.closedNote`, `ledger.emptyBody`, `reports.emptyTitle`, the login tagline,
notification preference labels). Text about a specific meal uses `{meal}`. English as well.
`docs/REQUIREMENTS.md` gets a "Meals" section and "breakfast" in general text becomes "meal".

## Constraints

- Cloudflare D1 + Drizzle migrations; the unique-index change is one generated migration
  plus the data `UPDATE`s.
- All money stays integer poisha; charges keep using the shared `computeBreakdown`.
- All copy goes through `useI18n`, in Bangla and English; UI is built from `src/lib/components/ui`.

## Left to the builder

- Exact component split for the per-meal Today card (extract the current body into a
  `MealCard.svelte`).
- Whether the report popover sections need a divider or just headings.
- Test coverage: unit tests for the report model with two meals on one date, the meal-label
  helper, the uniqueness error, and push messages with a meal.
