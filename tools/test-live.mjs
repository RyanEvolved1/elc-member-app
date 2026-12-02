// End-to-end test against the LIVE Supabase project, as two real member accounts.
// Needs two events titled 'ZZ TEST waitlist (delete me)' (capacity 1) and
// 'ZZ TEST chat (delete me)' (capacity 5). Delete the test users and events afterwards.
// Usage: PGLITE_DIR=<folder with node_modules/@supabase/supabase-js> node tools/test-live.mjs
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { createClient } = await import(pathToFileURL(require.resolve('@supabase/supabase-js', { paths: [process.env.PGLITE_DIR || '.'] })).href);
const cfgText = fs.readFileSync(new URL('../js/config.js', import.meta.url), 'utf8');
const URL_ = cfgText.match(/supabaseUrl: '([^']+)'/)[1];
const KEY = cfgText.match(/supabaseAnonKey: '([^']+)'/)[1];
const RUN = Date.now().toString(36);
const PASSWORD = 'Test-' + Math.random().toString(36).slice(2) + '-A1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}
const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

function client() { return createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } }); }
const c1 = client(), c2 = client(), anon = client();
let u1, u2, wait, chat;

await t('wrong invitation code is refused', async () => {
  const r = await anon.auth.signUp({ email: `test3+${RUN}@example.com`, password: PASSWORD, options: { data: { name: 'No Code', invite_code: 'WRONG' } } });
  assert(r.error, 'sign-up should fail');
});
await t('two members sign up with the code and are signed in immediately', async () => {
  const a = ok(await c1.auth.signUp({ email: `test1+${RUN}@example.com`, password: PASSWORD, options: { data: { name: 'Test One', invite_code: 'LEASIDE' } } }));
  const b = ok(await c2.auth.signUp({ email: `test2+${RUN}@example.com`, password: PASSWORD, options: { data: { name: 'Test Two', invite_code: 'leaside' } } }));
  assert(a.session && b.session, 'no session: is email confirmation still on?');
  u1 = a.user.id; u2 = b.user.id;
  const me = ok(await c1.from('profiles').select('name, role').eq('id', u1).single());
  assert.equal(me.role, 'member');
});
await t('members see events, including the test events', async () => {
  const evs = ok(await c1.from('events').select('id, title, capacity'));
  wait = evs.find((e) => e.title.startsWith('ZZ TEST waitlist'));
  chat = evs.find((e) => e.title.startsWith('ZZ TEST chat'));
  assert(wait && chat, 'test events missing');
  assert(evs.length >= 6);
});
await t('members cannot see each other’s email', async () => {
  const rows = ok(await c1.from('member_private').select('user_id'));
  assert.deepEqual(rows.map((r) => r.user_id), [u1]);
});
await t('RSVP: first gets the only spot, second goes on the waitlist', async () => {
  assert.equal(ok(await c1.rpc('register_for_event', { eid: wait.id })), 'confirmed');
  assert.equal(ok(await c2.rpc('register_for_event', { eid: wait.id })), 'waitlist');
});
await t('waitlisted member is locked out of the chat', async () => {
  ok(await c1.from('messages').insert({ event_id: wait.id, text: 'Test message from confirmed member' }));
  assert.equal(ok(await c2.from('messages').select('id').eq('event_id', wait.id)).length, 0);
  const r = await c2.from('messages').insert({ event_id: wait.id, text: 'should be blocked' });
  assert(r.error, 'waitlisted insert should fail');
});
await t('cancelling promotes the waitlisted member, who is notified and can now chat', async () => {
  assert.equal(ok(await c1.rpc('cancel_registration', { eid: wait.id, target: null })), 'Test Two');
  const n = ok(await c2.from('notices').select('text'));
  assert(n.some((x) => /spot opened up/.test(x.text)), 'no promotion notice');
  assert.equal(ok(await c2.from('messages').select('id').eq('event_id', wait.id)).length, 1);
  assert.equal(ok(await c1.from('messages').select('id').eq('event_id', wait.id)).length, 0);
});
await t('a member cannot remove someone else', async () => {
  const r = await c1.rpc('cancel_registration', { eid: wait.id, target: u2 });
  assert(r.error && /Only hosts/.test(r.error.message));
});
await t('live chat: messages arrive in real time both ways', async () => {
  assert.equal(ok(await c1.rpc('register_for_event', { eid: chat.id })), 'confirmed');
  assert.equal(ok(await c2.rpc('register_for_event', { eid: chat.id })), 'confirmed');
  const got = { 1: [], 2: [] };
  const sub = (c, k) => new Promise((resolve) => {
    c.channel('t' + k).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' },
      (p) => got[k].push(p.new.text))
      // ready once Realtime confirms the database subscription, not just the socket
      .on('system', {}, (p) => { if (p.extension === 'postgres_changes' && p.status === 'ok') resolve(); })
      .subscribe();
  });
  await Promise.all([sub(c1, 1), sub(c2, 2)]);
  // Realtime confirms in two steps; give the database subscription a moment to finish
  await sleep(4000);
  ok(await c2.from('messages').insert({ event_id: chat.id, text: 'Hello from Test Two' }));
  ok(await c1.from('messages').insert({ event_id: chat.id, text: 'Hi Test Two, see you there' }));
  for (let i = 0; i < 20 && (got[1].length < 2 || got[2].length < 2); i++) await sleep(500);
  console.log('    received:', JSON.stringify(got));
  assert(got[1].includes('Hello from Test Two'), 'Test One did not receive the message live');
  assert(got[2].includes('Hi Test Two, see you there'), 'Test Two did not receive the message live');
});
await t('members can report a message but not hide it or post host updates', async () => {
  const m = ok(await c1.from('messages').select('id').eq('event_id', chat.id).eq('user_id', u2).single());
  ok(await c1.from('reports').insert({ message_id: m.id, reason: 'Off-topic' }));
  const dup = await c1.from('reports').insert({ message_id: m.id, reason: 'Off-topic' });
  assert(dup.error, 'duplicate report should fail');
  const hid = await c1.from('messages').update({ hidden: true }).eq('id', m.id).select();
  assert(hid.error || hid.data.length === 0, 'member should not hide messages');
  const upd = await c1.from('messages').insert({ event_id: chat.id, text: 'fake update', kind: 'update' });
  assert(upd.error, 'member host update should fail');
});
await t('signed-out visitors see nothing', async () => {
  const r = await anon.from('events').select('id');
  assert(r.error || r.data.length === 0);
});

console.log(`\n${pass} passed, ${fail} failed`);
await Promise.all([c1.removeAllChannels(), c2.removeAllChannels()]);
process.exit(fail ? 1 : 0);
