// Tests supabase/schema.sql against real Postgres (PGlite) with a minimal
// stand-in for Supabase's auth schema and roles.
// Usage: PGLITE_DIR=<folder with node_modules/@electric-sql/pglite> node tools/test-db.mjs
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { PGlite } = await import(pathToFileURL(require.resolve('@electric-sql/pglite', { paths: [process.env.PGLITE_DIR || '.'] })).href);
const schema = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
  .replace(/create extension if not exists pgcrypto;/, '');

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);
// Like a Supabase project with "Grant API access to new tables automatically" turned off:
// functions are not executable by default, so the schema must grant everything it needs.
await db.exec(`alter default privileges in schema public revoke execute on functions from public;`);
await db.exec(schema);

let pass = 0, failCount = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('PASS', name); } catch (e) { failCount++; console.log('FAIL', name, '-', e.message); }
  await db.exec('reset role');
}
async function as(uid, sql, params = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  const r = await db.query(sql, params);
  await db.exec('reset role');
  return r.rows;
}
async function rejects(promise, re) {
  try { await promise; } catch (e) { if (re && !re.test(e.message)) throw new Error(`wrong error: ${e.message}`); return; }
  throw new Error('expected an error');
}
async function signup(name, email, code = 'leaside') {
  const r = await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ name, invite_code: code })]);
  return r.rows[0].id;
}

let host, a, b, c, ev;

await t('sign-up needs the invitation code', async () => {
  await rejects(signup('Nope', 'nope@x.com', 'WRONG'), /Invalid invitation code/);
  host = await signup('Jordan Host', 'host@x.com');
  a = await signup('Alex A', 'a@x.com');
  b = await signup('Bea B', 'b@x.com');
  c = await signup('Cal C', 'c@x.com');
  const rows = await as(a, 'select name, role from profiles order by name');
  assert.equal(rows.length, 4);
  assert(rows.every((r) => r.role === 'member'));
});
await t('anon can check a code but sees no data', async () => {
  assert.equal((await as(null, `select check_invite('LEASIDE') ok`))[0].ok, true);
  assert.equal((await as(null, `select check_invite('x') ok`))[0].ok, false);
  for (const tbl of ['events', 'profiles', 'registrations', 'messages', 'member_private', 'inquiries', 'notices', 'reports']) {
    let rows = [];
    try { rows = await as(null, `select * from ${tbl}`); } catch (e) { assert.match(e.message, /permission denied/); }
    assert.equal(rows.length, 0, tbl);
  }
  await rejects(as(null, 'select register_for_event(id) from events limit 1'), /permission denied/);
});
await t('starter events were created', async () => {
  const rows = await as(a, 'select title, starts_at > now() as future from events');
  assert.equal(rows.length, 4);
  assert(rows.every((r) => r.future));
});
await t('members cannot promote themselves or create events', async () => {
  await rejects(as(a, `update profiles set role = 'host' where id = $1`, [a]), /permission denied/);
  await rejects(as(a, `insert into events (title, type, starts_at, capacity) values ('x', 'walk', now() + interval '1 day', 5)`), /row-level security/);
  await as(a, `update profiles set name = 'Alex Martin' where id = $1`, [a]);
  assert.equal((await as(b, `select name from profiles where id = $1`, [a]))[0].name, 'Alex Martin');
});
await t('host can create events', async () => {
  await db.query(`update profiles set role = 'host' where id = $1`, [host]);
  ev = (await as(host, `insert into events (title, type, starts_at, capacity) values ('Tiny Walk', 'walk', now() + interval '2 days', 1) returning id, host_id`))[0];
  assert.equal(ev.host_id, host);
  ev = ev.id;
});
await t('RSVP fills capacity, then waitlist', async () => {
  assert.equal((await as(a, 'select register_for_event($1) s', [ev]))[0].s, 'confirmed');
  assert.equal((await as(b, 'select register_for_event($1) s', [ev]))[0].s, 'waitlist');
  assert.equal((await as(c, 'select register_for_event($1) s', [ev]))[0].s, 'waitlist');
  await rejects(as(a, 'select register_for_event($1)', [ev]), /already on the list/);
  await rejects(as(a, `insert into registrations (event_id, user_id, status) values ($1, $2, 'confirmed')`, [ev, b]), /permission denied/);
});
await t('chat is only for confirmed attendees and hosts', async () => {
  await as(a, `insert into messages (event_id, text) values ($1, 'Hi all')`, [ev]);
  await rejects(as(b, `insert into messages (event_id, text) values ($1, 'let me in')`, [ev]), /row-level security/);
  assert.equal((await as(b, 'select * from messages where event_id = $1', [ev])).length, 0);
  assert.equal((await as(host, 'select * from messages where event_id = $1', [ev])).length, 1);
  await rejects(as(a, `insert into messages (event_id, text, kind) values ($1, 'fake update', 'update')`, [ev]), /row-level security/);
});
await t('host update notifies confirmed attendees', async () => {
  await as(host, `insert into messages (event_id, text, kind) values ($1, 'Meet at 8:55', 'update')`, [ev]);
  const n = await as(a, 'select text from notices');
  assert(n.some((x) => /Host update for Tiny Walk/.test(x.text)));
  assert.equal((await as(b, 'select * from notices')).length, 0);
});
await t('cancelling promotes the first on the waitlist', async () => {
  await rejects(as(a, 'select cancel_registration($1, $2)', [ev, b]), /Only hosts/);
  assert.equal((await as(a, 'select cancel_registration($1) p', [ev]))[0].p, 'Bea B');
  assert.equal((await as(b, `select status from registrations where event_id = $1 and user_id = $2 and status in ('confirmed','waitlist')`, [ev, b]))[0].status, 'confirmed');
  assert((await as(b, 'select text from notices')).some((x) => /spot opened up/.test(x.text)));
  assert.equal((await as(b, 'select * from messages where event_id = $1', [ev])).length, 2);
  assert.equal((await as(a, 'select * from messages where event_id = $1', [ev])).length, 0);
});
await t('contact details are private', async () => {
  assert.equal((await as(b, 'select * from member_private')).length, 1);
  assert.equal((await as(host, 'select * from member_private')).length, 4);
  await rejects(as(b, `update member_private set email = 'x@x.com' where user_id = $1`, [b]), /permission denied/);
  await as(b, `update member_private set prefs = '{"email": false}' where user_id = $1`, [b]);
});
await t('reports and moderation', async () => {
  const msg = (await as(host, `select id from messages where event_id = $1 and kind = 'chat'`, [ev]))[0].id;
  await rejects(as(a, `insert into reports (message_id, reason) values ($1, 'Spam')`, [msg]), /row-level security/);
  await as(b, `insert into reports (message_id, reason) values ($1, 'Spam')`, [msg]);
  await rejects(as(b, `insert into reports (message_id, reason) values ($1, 'Spam')`, [msg]), /duplicate/);
  assert.equal((await as(b, `update reports set status = 'resolved' returning id`)).length, 0);
  assert.equal((await as(host, `select * from reports where status = 'open'`)).length, 1);
  await as(host, `update messages set hidden = true where id = $1`, [msg]);
  await as(host, `update reports set status = 'resolved', resolution = 'hidden'`);
  assert.equal((await as(b, 'select * from messages where id = $1', [msg])).length, 0);
  await rejects(as(b, `update messages set text = 'edited'`), /permission denied/);
});
await t('raising capacity promotes, lowering never bumps', async () => {
  await as(host, 'update events set capacity = 3 where id = $1', [ev]);
  assert.equal((await as(c, `select status from registrations where event_id = $1 and user_id = $2 and status in ('confirmed','waitlist')`, [ev, c]))[0].status, 'confirmed');
  await as(host, 'update events set capacity = 1 where id = $1', [ev]);
  assert.equal((await as(c, `select count(*)::int n from registrations where event_id = $1 and status = 'confirmed'`, [ev]))[0].n, 2);
  assert.equal((await as(a, 'select register_for_event($1) s', [ev]))[0].s, 'waitlist');
});
await t('host tools: attendance, removal, cancel event', async () => {
  const reg = (await as(host, `select id from registrations where event_id = $1 and user_id = $2 and status = 'confirmed'`, [ev, b]))[0].id;
  await rejects(as(b, 'select set_attendance($1, true)', [reg]), /Only hosts/);
  await as(host, 'select set_attendance($1, true)', [reg]);
  await rejects(as(b, 'select cancel_event($1)', [ev]), /Only hosts/);
  await as(host, `select cancel_event($1, 'Freezing rain')`, [ev]);
  assert((await as(a, 'select text from notices')).some((x) => /cancelled\. Freezing rain/.test(x.text)));
  await rejects(as(b, 'select register_for_event($1)', [ev]), /isn’t open/);
  await rejects(as(b, `insert into messages (event_id, text) values ($1, 'still on?')`, [ev]), /row-level security/);
});
await t('notices: members cannot create, can mark own read', async () => {
  await rejects(as(a, `insert into notices (user_id, text) values ($1, 'x')`, [b]), /permission denied/);
  await as(a, 'update notices set read = true');
  assert.equal((await as(a, 'select count(*)::int n from notices where not read'))[0].n, 0);
  assert((await as(b, 'select count(*)::int n from notices where not read'))[0].n > 0);
});
await t('realtor requests need consent and stay private', async () => {
  await rejects(as(a, `insert into inquiries (name, contact, contact_method, interest, timeline, consent) values ('A', 'a@x.com', 'email', 'Buying', 'Not sure', false)`), /check|row-level/);
  await as(a, `insert into inquiries (name, contact, contact_method, interest, timeline, consent) values ('A', 'a@x.com', 'email', 'Buying', 'Not sure', true)`);
  assert.equal((await as(b, 'select * from inquiries')).length, 0);
  assert.equal((await as(host, 'select * from inquiries')).length, 1);
  await as(host, `update inquiries set owner = 'Agent K', status = 'handed-off'`);
  await rejects(as(a, `update inquiries set notes = 'x'`), /permission denied/);
});
await t('invite code is for hosts only', async () => {
  assert.equal((await as(host, 'select get_invite_code() c'))[0].c, 'LEASIDE');
  await rejects(as(a, 'select get_invite_code()'), /Only hosts/);
});
await t('schema can be run twice safely', async () => {
  await db.exec(schema);
  assert.equal((await as(a, 'select count(*)::int n from events'))[0].n, 5);
});

console.log(`\n${pass} passed, ${failCount} failed`);
process.exit(failCount ? 1 : 0);
