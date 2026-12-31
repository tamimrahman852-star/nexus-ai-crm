// Runs every migration in an in-memory Postgres, then checks that one account cannot reach another's data.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema extensions;
  create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select current_user::text $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub', auth.uid(), 'email', (select email from auth.users where id = auth.uid())) $$;
  create publication supabase_realtime;
  create schema storage;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(id serial primary key, bucket_id text, name text, metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated; grant all on storage.objects to authenticated; grant usage on sequence storage.objects_id_seq to authenticated;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  -- Supabase grants table access by default, so row level security is what must protect the data.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);
const dir = new URL("../supabase/migrations/", import.meta.url);
for (const file of fs.readdirSync(dir).sort()) {
  try { await db.exec(fs.readFileSync(new URL(file, dir), "utf8")); }
  catch (error) { console.error("Migration failed:", file, error.message); process.exit(1); }
}

const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b";
await db.exec(`insert into auth.users(id, email) values ('${A}', 'a@test.dev'), ('${B}', 'b@test.dev')`);
for (const user of [A, B]) {
  const found = await db.query("select workspace_id from workspace_members where user_id = $1", [user]);
  if (!found.rows.length) await db.exec(`set test.uid = '${user}'; select public.ensure_personal_workspace();`);
}
const ws = async (user) => (await db.query("select workspace_id from workspace_members where user_id = $1", [user])).rows[0].workspace_id;
const wa = await ws(A), wb = await ws(B);
const s = "10000000-0000-0000-0000-000000000001";
await db.exec(`
  set test.uid = '';
  insert into stores(id, workspace_id, platform, name) values ('${s}', '${wa}', 'woocommerce', 'A store');
  insert into products(workspace_id, store_id, source_id, name) values ('${wa}', '${s}', '1', 'A product');
  insert into store_customers(workspace_id, store_id, source_id, email) values ('${wa}', '${s}', '1', 'secret@a.dev');
  insert into orders(workspace_id, store_id, source_id, total, status, ordered_at) values ('${wa}', '${s}', '1', 50, 'completed', now());
  insert into reviews(workspace_id, store_id, source_id, content) values ('${wa}', '${s}', '1', 'private');
  insert into invoices(workspace_id, kind, number, customer_name) values ('${wa}', 'invoice', '1', 'A customer');
  insert into expenses(workspace_id, category, amount) values ('${wa}', 'ads', 5);
`);

const failures = [];
const tables = (await db.query("select tablename, rowsecurity from pg_tables where schemaname = 'public'")).rows;
for (const t of tables) if (!t.rowsecurity) failures.push(`row level security is off: ${t.tablename}`);

const columns = (await db.query("select table_name from information_schema.columns where table_schema = 'public' and column_name = 'workspace_id'")).rows;
await db.exec(`set test.uid = '${B}'; set role authenticated;`);
let checked = 0;
for (const { table_name: table } of columns) {
  const attempt = async (sql) => { try { return (await db.query(sql)).rows.length; } catch { return 0; } };
  if (await attempt(`select 1 from public.${table} where workspace_id = '${wa}'`)) failures.push(`B can read A's ${table}`);
  if (await attempt(`update public.${table} set workspace_id = workspace_id where workspace_id = '${wa}' returning 1`)) failures.push(`B can update A's ${table}`);
  if (await attempt(`delete from public.${table} where workspace_id = '${wa}' returning 1`)) failures.push(`B can delete from A's ${table}`);
  checked += 1;
}
for (const sql of [
  `select * from sales_between('${wa}', current_date - 1, current_date + 1)`,
  `select * from customer_insights('${wa}')`,
  `select * from plan_usage('${wa}') where used > 0`,
  `select * from product_insights('${wa}')`,
  `select * from inventory_list('${wa}')`,
  `select * from sales_report('${wa}', current_date - 1, current_date + 1)`,
  `select * from profit_summary('${wa}', current_date - 1, current_date + 1)`,
]) if ((await db.query(sql)).rows.length) failures.push(`B gets rows from: ${sql}`);
for (const sql of [
  `insert into expenses(workspace_id, category, amount) values ('${wa}', 'x', 1)`,
  `insert into invoices(workspace_id, kind, number, customer_name) values ('${wa}', 'invoice', '2', 'x')`,
  `insert into stores(workspace_id, platform, name) values ('${wa}', 'csv', 'x')`,
  `insert into commerce_rules(workspace_id, name, trigger, action) values ('${wa}', 'x', 'order_created', 'notify')`,
  `insert into workspace_members(workspace_id, user_id, role) values ('${wa}', '${B}', 'owner')`,
]) {
  try { await db.query(sql); failures.push(`B can write into A: ${sql.split("(")[0]}`); } catch { /* refused, as it should be */ }
}
try { await db.query("select public.apply_payment('x', 'x')"); failures.push("a signed-in user can mark payments as paid"); } catch { /* refused, as it should be */ }
try { await db.query(`select public.consume_credits('${wa}', -5, false)`); failures.push("a signed-in user can change AI credits"); } catch { /* refused */ }
for (const sql of ["select public.platform_summary(current_date, current_date)", "select public.grant_plan('b@test.dev', 'enterprise', 30)", "select * from platform_expenses", "select public.ai_gate(null, 0, 0)", "select * from platform_settings", "select * from sales_inquiries", "select * from discount_codes", "select public.run_rule_jobs()", "select * from rule_jobs", "select public.refund_payment('x')", "select public.api_hit(null)", "select public.platform_daily(current_date, current_date)"]) {
  try { await db.query(sql); failures.push(`a signed-in user can use: ${sql}`); } catch { /* refused */ }
}
await db.exec("reset role");

// Credit limits: the Free plan stops after 10 in a day.
for (let i = 0; i < 10; i++) await db.query(`select public.consume_credits('${wa}', 1, true)`);
if ((await db.query(`select public.consume_credits('${wa}', 1, true) as ok`)).rows[0].ok) failures.push("the daily credit limit is not enforced");

// Purchased credits are used after the daily allowance, and limits block only when switched on.
await db.exec(`insert into credit_wallets values ('${wa}', 1)`);
if (!(await db.query(`select public.consume_credits('${wa}', 1, true) as ok`)).rows[0].ok) failures.push("purchased credits are not used");
if ((await db.query(`select public.consume_credits('${wa}', 1, true) as ok`)).rows[0].ok) failures.push("an empty wallet still allows use");
await db.exec("update platform_settings set enforce_limits = true");
try { await db.query(`insert into stores(workspace_id, platform, name) values ('${wa}', 'woocommerce', 'second')`); failures.push("the plan's connection limit is not enforced"); } catch { /* refused */ }
await db.exec("update platform_settings set enforce_limits = false");

// The kill switch stops AI, and nothing is blocked when it is off.
const gate = async () => (await db.query("select public.ai_gate(null, 1, 1) as why")).rows[0].why;
if (await gate()) failures.push("AI is blocked with no limits set");
await db.exec("update platform_settings set ai_disabled = true");
if (!(await gate())) failures.push("the AI kill switch does not work");
await db.exec("update platform_settings set ai_disabled = false, daily_requests = 0");
if (!(await gate())) failures.push("the daily request limit does not work");
await db.exec("update platform_settings set daily_requests = null");

// Nobody can pick an email address for themselves.
await db.exec(`set test.uid = '${B}'; set role authenticated;`);
try { await db.query(`insert into email_inboxes(workspace_id, local) values ('${wb}', 'support')`); failures.push("a user can choose an email address"); } catch { /* refused */ }
await db.query(`insert into email_inboxes(workspace_id) values ('${wb}')`);
await db.exec("reset role");

// Attachments: only the workspace named in the path.
await db.exec(`insert into storage.objects(bucket_id, name, metadata) values ('attachments', '${wa}/t/secret.pdf', '{"size": 10}')`);
await db.exec(`set test.uid = '${B}'; set role authenticated;`);
if ((await db.query("select 1 from storage.objects")).rows.length) failures.push("B can see A's attachments");
if ((await db.query(`select public.storage_used('${wa}') as n`)).rows[0].n !== null) failures.push("B can read A's storage use");
try { await db.query(`insert into storage.objects(bucket_id, name) values ('attachments', '${wa}/t/x')`); failures.push("B can upload into A's folder"); } catch { /* refused */ }
await db.exec("reset role");

// A workflow runs its first action at once and queues the later steps.
await db.exec(`insert into commerce_rules(workspace_id, name, trigger, number_value, action, steps, created_at)
  values ('${wa}', 'flow', 'order_created', 1, 'notify', '[{"action":"urgent_ticket","delay_hours":0},{"action":"ticket","delay_hours":24}]', now() - interval '1 day');
  insert into orders(workspace_id, store_id, source_id, total, status, ordered_at) values ('${wa}', '${s}', 'flow', 9, 'processing', now());`);
const one = async (sql) => Number((await db.query(sql)).rows[0].n);
if ((await one("select count(*) as n from rule_jobs")) !== 2) failures.push("workflow steps were not queued");
if ((await one("select public.run_rule_jobs() as n")) !== 1) failures.push("only the step that is due should run");
if ((await one(`select count(*) as n from support_tickets where workspace_id = '${wa}' and priority = 'high'`)) !== 1) failures.push("the due step did not open its ticket");

// Only the workspace's own admin can erase a customer, and a later sync cannot bring the details back.
const who = (await db.query(`select id from store_customers where workspace_id = '${wa}' limit 1`)).rows[0].id;
await db.exec(`set test.uid = '${B}'; set role authenticated;`);
if ((await db.query(`select public.erase_customer('${wa}', '${who}') as ok`)).rows[0].ok) failures.push("B can erase A's customer");
await db.exec("reset role");
await db.exec(`set test.uid = '${A}'; set role authenticated;`);
await db.query(`select public.erase_customer('${wa}', '${who}')`);
await db.exec("reset role");
await db.exec(`update store_customers set email = 'back@a.dev' where id = '${who}'`);
if ((await db.query(`select email from store_customers where id = '${who}'`)).rows[0].email !== null) failures.push("a sync can restore erased details");

// The check is only meaningful if the owner does see the data.
await db.exec(`set test.uid = '${A}'; set role authenticated;`);
if (!(await db.query(`select 1 from orders where workspace_id = '${wa}'`)).rows.length) failures.push("A cannot read A's own orders");
if ((await db.query(`select * from plan_usage('${wa}')`)).rows.length !== 5) failures.push("plan usage does not list five allowances");
await db.exec("reset role");

console.log(`Checked ${checked} workspace tables, ${tables.length} tables in total. Workspaces differ: ${wa !== wb}`);
if (failures.length) { console.error("FAILED\n" + failures.join("\n")); process.exit(1); }
console.log("ISOLATION OK");
