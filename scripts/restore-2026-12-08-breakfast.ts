/**
 * One-off: put back the breakfast of 8 December 2026.
 *
 * That morning Rafi finalized breakfast (Ifty and Rafi: 2 পরোটা + 1 মুগডাল each; items ৳160,
 * delivery ৳17, discount ৳25, Rafi paid ৳152). Before meals existed, lunch was then run on the
 * same day row, which replaced the breakfast orders, prices and payment. Item prices were not
 * recorded; Ifty recalled পরোটা ৳15 and মুগডাল ৳48 (৳156), so পরোটা is entered at ৳16 to keep
 * the finalized ৳160 total and Rafi's ৳152 payment. Each is charged ৳76.
 *
 * Run after the meal migration (0004). Refuses to run if a breakfast already exists that date.
 *
 *   bun scripts/restore-2026-12-08-breakfast.ts --local
 *   bun scripts/restore-2026-12-08-breakfast.ts --remote          # asks, saves a Time Travel bookmark
 *   bun scripts/restore-2026-12-08-breakfast.ts --remote --yes    # skip the question (e.g. from `!`)
 */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const DB = 'ke-khabe';
const DATE = '2026-12-08';
const RAFI = 'jbc.ahamed@gmail.com';
const IFTY = 'efte404@gmail.com';
// Times from the audit log (Asia/Dhaka). Created 1 ms before the lunch row so breakfast sorts first.
const LUNCH_ROW_CREATED_AT = 1796699446546;
const CREATED_AT = LUNCH_ROW_CREATED_AT - 1;
const FINALIZED_AT = Date.parse('2026-12-08T11:54:05+06:00');
const ITEMS = [
	{ name: 'পরোটা', totalCost: 6400, quantity12ths: 24 }, // 4 × ৳16
	{ name: 'মুগডাল', totalCost: 9600, quantity12ths: 12 } // 2 × ৳48
];
const DELIVERY_FEE = 1700;
const DISCOUNT = 2500;
const PAID = 15200;

const args = process.argv.slice(2);
const target = args.includes('--remote') ? '--remote' : args.includes('--local') ? '--local' : null;
if (!target) {
	console.error('Pass --local or --remote');
	process.exit(1);
}
const remote = target === '--remote';

function wrangler(cmd: string[]) {
	const res = spawnSync('bunx', ['wrangler', ...cmd], { encoding: 'utf8' });
	if (res.status !== 0) {
		console.error(res.stderr || res.stdout);
		process.exit(res.status ?? 1);
	}
	return res.stdout;
}

function query<T = Record<string, unknown>>(sql: string): T[] {
	const out = wrangler(['d1', 'execute', DB, target!, '--json', '--command', sql]);
	return (JSON.parse(out) as { results: T[] }[]).flatMap((r) => r.results);
}

const q = (v: string) => `'${v.replace(/'/g, "''")}'`;

function one<T>(rows: T[], what: string): T {
	if (rows.length !== 1) {
		console.error(`Expected exactly one ${what}, found ${rows.length}.`);
		process.exit(1);
	}
	return rows[0];
}

const rafi = one(query<{ id: string }>(`SELECT id FROM user WHERE email = ${q(RAFI)}`), 'Rafi');
const ifty = one(query<{ id: string }>(`SELECT id FROM user WHERE email = ${q(IFTY)}`), 'Ifty');
const items = ITEMS.map((it) => ({
	...it,
	id: one(query<{ id: string }>(`SELECT id FROM item WHERE name = ${q(it.name)}`), it.name).id
}));

const existing = query(`SELECT id FROM day WHERE date = ${q(DATE)} AND meal = 'breakfast'`);
if (existing.length > 0) {
	console.log(`A breakfast already exists on ${DATE}; nothing to do.`);
	process.exit(0);
}
const lunch = one(
	query<{ id: string; status: string }>(
		`SELECT id, status FROM day WHERE date = ${q(DATE)} AND meal = 'lunch'`
	),
	'lunch on that date (run the meal migration first)'
);

if (remote && !args.includes('--yes')) {
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await rl.question(
		`\nRestore ${DATE} breakfast in production (lunch ${lunch.id} stays as is)? Type "restore": `
	);
	rl.close();
	if (answer.trim() !== 'restore') {
		console.log('Cancelled.');
		process.exit(1);
	}
}
if (remote) {
	const info = wrangler(['d1', 'time-travel', 'info', DB, '--json']);
	let bookmark: string | undefined;
	try {
		bookmark = (JSON.parse(info) as { bookmark?: string }).bookmark;
	} catch {
		// fall through and print the raw output
	}
	console.log(`\nRestore point: ${bookmark ?? info.trim()}`);
	if (bookmark)
		console.log(`  undo with: bunx wrangler d1 time-travel restore ${DB} --bookmark=${bookmark}`);
}

const dayId = crypto.randomUUID();
const eaters = [rafi.id, ifty.id];
const statements = [
	`INSERT INTO day (id, date, meal, status, delivery_fee, discount, created_by, created_at, finalized_at, finalized_by)
	 VALUES (${q(dayId)}, ${q(DATE)}, 'breakfast', 'finalized', ${DELIVERY_FEE}, ${DISCOUNT}, ${q(rafi.id)}, ${CREATED_AT}, ${FINALIZED_AT}, ${q(rafi.id)})`,
	...items.map(
		(it) =>
			`INSERT INTO day_item (day_id, item_id, total_cost, available) VALUES (${q(dayId)}, ${q(it.id)}, ${it.totalCost}, 1)`
	),
	...eaters.map(
		(u) =>
			`INSERT INTO response (day_id, user_id, eating, updated_at) VALUES (${q(dayId)}, ${q(u)}, 1, ${CREATED_AT})`
	),
	...eaters.flatMap((u) =>
		items.map(
			(it) =>
				`INSERT INTO order_line (day_id, user_id, item_id, quantity_12ths, final_quantity_12ths)
				 VALUES (${q(dayId)}, ${q(u)}, ${q(it.id)}, ${it.quantity12ths}, ${it.quantity12ths})`
		)
	),
	`INSERT INTO bill_payment (id, day_id, user_id, amount) VALUES (${q(crypto.randomUUID())}, ${q(dayId)}, ${q(rafi.id)}, ${PAID})`,
	`INSERT INTO audit_log (id, actor_id, action, entity, entity_id, data, created_at)
	 VALUES (${q(crypto.randomUUID())}, ${q(ifty.id)}, 'day.restore', 'day', ${q(dayId)}, ${q(
			JSON.stringify({
				reason: 'breakfast overwritten by lunch on the same day; rebuilt from audit log',
				itemsTotal: 16000,
				deliveryFee: DELIVERY_FEE,
				discount: DISCOUNT,
				grandTotal: PAID
			})
		)}, ${Date.now()})`
];
query(statements.map((s) => s.replace(/\s+/g, ' ')).join('; '));

const check = query<{ lines: number; payments: number; items: number }>(
	`SELECT
		(SELECT count(*) FROM order_line WHERE day_id = ${q(dayId)}) AS lines,
		(SELECT coalesce(sum(amount), 0) FROM bill_payment WHERE day_id = ${q(dayId)}) AS payments,
		(SELECT coalesce(sum(total_cost), 0) FROM day_item WHERE day_id = ${q(dayId)}) AS items`
)[0];
if (check.lines !== 4 || check.payments !== PAID || check.items !== 16000) {
	console.error('Restore looks incomplete:', check);
	process.exit(1);
}
console.log(`\n✔ Breakfast ${DATE} restored as day ${dayId} (each charged ৳76; Rafi paid ৳152).`);
