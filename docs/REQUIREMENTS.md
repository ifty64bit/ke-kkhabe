# Ke Khabe: Requirements (v1)

Office meal ordering (breakfast, lunch, snacks and more) with a shared expense ledger. For each meal, members answer **"Aj khaben?"** by picking items. A member buys the food, the manager enters the actual prices and who paid, and everyone's balance updates. Members can see who owes whom.

## Roles

| Role        | Can do                                                                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Member**  | Order for today, edit or cancel while ordering is open, view the ledger and their own monthly report, log settlements                                                               |
| **Manager** | Everything a member can, plus: manage the item catalog, open and close days, adjust quantities, enter prices and payers, promote/demote managers, see every member's monthly report |

- There can be multiple managers. Managers order and have balances like everyone else.
- Bootstrap: emails listed in the `ADMIN_EMAILS` env var (comma-separated) become managers when they sign in.

## Auth

- Google sign-in only, through Better Auth. Any Google account can sign in, with no domain restriction or approval step. The site is not indexed (`robots.txt` disallow plus `noindex`).
- Managers can deactivate a member. Deactivated members can't order, but their ledger history stays.

## Item catalog

- Managers maintain a master list of items: name (Bangla + English), unit (e.g. piece, cup), active flag.
- Items are never hard-deleted once used. They are archived instead.
- An item has one name (no separate Bangla/English names). Units come from bilingual presets.
- Prices are not part of the catalog; they are entered per day.

## Meals

- A date can have several meals. A manager starts each one by naming it: one of the presets নাস্তা / Breakfast, দুপুরের খাবার / Lunch, বিকেলের নাস্তা / Snacks, রাতের খাবার / Dinner, or a custom name (up to 40 characters).
- Each name can be used once per date, ignoring case (typing "Lunch" or "দুপুরের খাবার" picks the Lunch preset).
- Every meal is independent: its own menu, status, orders, delivery fee, discount, payers and charges. Everything under "Daily flow" below applies to each meal on its own.
- A meal's name can't be changed after it starts; cancel it and start it again.
- The Today screen shows today's meals in the order they were started; a finalized meal collapses to one line with the member's cost.
- When starting a meal, the item checklist starts from the last earlier meal with the same name.

## Daily flow

A day moves through these states:

1. **Draft**: a manager creates today's menu by ticking items from the catalog.
2. **Open**: members see "Aj khaben?" and choose items and quantities, or "Na, aj khabo na". They can edit or cancel any number of times. Any item can be ordered by the half, so two people can share one (e.g. ½, or 1½). Each person orders their own half; nobody links up with a partner. While a half is unclaimed, the order screen offers it to everyone else ("½ বাটি ভাগের জন্য খোলা আছে [½ নিন]"). When a manager closes orders with a half still unclaimed, they see who holds a half of that item (latest first) and can close anyway; the person who ordered a half last then pays for a whole one (their final quantity starts topped up, and the manager can change it at finalize).
3. **Closed**: a manager closes ordering by hand. Members can no longer edit. The manager sees the **purchase summary** (whole pieces to buy per item, e.g. 23 paratha, 12 egg; partial orders add up and round up, with the ordered amount and the unclaimed part shown, e.g. "1⅓ ordered · ⅔ left over") and the per-person list.
4. **Finalized**: after buying, a manager enters:
   - each item's **price per piece**; the app multiplies it by the whole pieces bought (the final quantities added up and rounded up). Items nobody ate need no price. The form starts from the last price used,
   - the day's **delivery fee**, if any: one total for the day (add fees together if more than one rider came),
   - the day's **discount**, if any: one amount for the day,
   - **adjusted quantities** per member where needed (an item ran out, fewer were bought, a late add),
   - **who paid** the shop: one or more members with amounts. The amounts must add up to the day's total: all item costs plus the delivery fee minus the discount.

   Finalizing posts the day to the ledger.

- Days with no menu (weekends, holidays) simply don't exist. Nothing is scheduled automatically.
- A manager can reopen a closed or finalized day. Every change after finalizing is recorded in an audit log (who changed what, when).
- A manager can add an order for a member while the day is Closed.

## Money and ledger

- Currency is BDT, stored as integer poisha (no floats). The timezone is Asia/Dhaka, and the "day" and "month" boundaries use it.
- Ledger entries:
  - **Charge**: for each item, its total cost (price per piece × whole pieces bought) is split across what each person actually ate (final quantities, fractions included), so everyone pays the same price per amount eaten for that item that day; an unclaimed part of the last piece is shared by that item's eaters in proportion. Shares are whole poisha that add up exactly to the total; leftover poisha go to the largest fractional shares in a fixed order. The day's delivery fee is split equally among everyone who ate that day (members who skipped pay none of it), again in whole poisha that add up exactly. The day's discount is taken off in equal shares among everyone who ate, the same way. A member's charge for the day is the sum over items, plus their share of the delivery fee, minus their share of the discount. Finalizing is blocked if a discount would push anyone's charge below zero. Finalizing is blocked if there is a delivery fee but nobody ate. This reduces the member's balance.
  - **Bill payment**: a member paid the shop X on a day. This increases their balance.
  - **Settlement**: A paid B X (cash or bKash, outside the app). **Anyone** (A, B, or a manager) can log it, and it records who logged it. The receiver's own entry counts at once; the payer's or a manager's entry stays pending until the receiver approves ("পেয়েছি") or rejects it ("পাইনি", with an optional reason). Only approved settlements change balances (A's up, B's down). Rejected entries are final: they can't be approved, voided or reopened. The logger or a manager can cancel a pending entry, or void an approved one (soft-delete, audited).
- **Net balance** per member = bill payments + settlements sent − charges − settlements received. Positive means others owe you, negative means you owe.
- **Settle-up suggestions**: a simplified set of transfers (fewest payments) that would bring every balance to zero, Splitwise-style.

## Reports

- **Balances**: every member's current net balance plus suggested settle-up transfers.
- **Monthly report** per member: a calendar of the month's days. Each day shows whether the member ate, skipped or did not answer; opening a day shows its items, quantities, charge and any bill payment. A member sees only their own report; a manager can switch between their own and everyone's.
- **Monthly overview** (managers): every member's days eaten and charges for the month, with office totals for days with any meal, charged and paid. A date with several meals is one square; opening it shows each meal separately.

## UI

- Mobile-first and installable as a PWA (manifest + icons; offline support not required).
- Bangla by default, with an English toggle. Numbers and currency are formatted to match the locale (৳).
- The home screen for a member is today's "Aj khaben?" card, showing either the order form or their order and the day's status.

## Notifications

- Browser/PWA push notifications for five events:
  - a meal is open for today ("আজ খাবেন?", naming the meal),
  - today is finalized, with that member's own charge,
  - a settlement where they are the receiver is waiting for their approval,
  - a settlement they recorded is approved or rejected,
  - the food has arrived: a manager taps "{meal} চলে এসেছে" once the meal is closed or finalized, and everyone eating that meal is told. It can be sent once per meal.
- Each member chooses per event whether to receive it. The choice applies to all of their devices.
- Each device is turned on or off on its own from the Notifications page.
- Works on Android and desktop browsers. On iPhone, notifications require the app to be installed to the home screen (iOS 16.4+).
- A failed push never fails or delays the action that caused it.

## Out of scope (v1)

- Online payment integration (bKash/Nagad APIs)
- Email or SMS notifications
- Multiple offices or groups
- Automatic daily scheduling or cutoff times

## Open points (defaults chosen; change if needed)

- A member who doesn't respond on an open day is treated as "not eating".
- Settlement suggestions are only suggestions. Balances change only when a settlement is approved.
- Rounding: no rounding needed because prices are per unit and charges are integer poisha.
