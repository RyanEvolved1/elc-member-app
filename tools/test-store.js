// Logic tests for the offline prototype data layer (js/store.js).
// Usage: node tools/test-store.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
const ctx = { localStorage: mem(), sessionStorage: mem(), console };
ctx.window = { addEventListener() {}, localStorage: ctx.localStorage, sessionStorage: ctx.sessionStorage };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/store.js'), 'utf8') + ';this.Store=Store;', ctx);
const S = ctx.Store;
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); } };

t('past events are Saturdays and in the past', () => {
  ['e_past1', 'e_past2'].forEach((id) => { const e = S.event(id); assert.equal(new Date(e.start).getDay(), 6); assert(S.isPast(e)); });
});
t('signed-out users cannot RSVP', () => assert.throws(() => S.register('e_walk1'), /sign in/));
t('joining a full event puts you on the waitlist', () => {
  S.signIn('u_alex');
  assert.equal(S.register('e_run1'), 'waitlist');
  assert.equal(S.waitlistPosition('e_run1'), 3);
  assert.equal(S.canAccessChat('e_run1'), false);
  assert.throws(() => S.postMessage('e_run1', 'hi'), /confirmed/);
});
t('cancelling promotes the first waitlisted member', () => {
  S.signIn('u_m0');
  assert.deepEqual([...S.cancelRegistration('e_run1')], ['Grace Kim']);
  S.signIn('u_alex');
  assert.equal(S.waitlistPosition('e_run1'), 2);
});
t('host-only actions are blocked for members', () => {
  assert.throws(() => S.cancelRegistration('e_run1', 'u_m1'), /hosts/);
  assert.throws(() => S.cancelEvent('e_run1'), /hosts/);
});
t('raising capacity promotes', () => {
  S.signIn('u_host');
  S.saveEvent({ ...S.event('e_run1'), capacity: 10 });
  assert.equal(S.waitlist('e_run1').length, 0);
});
t('reports and hiding', () => {
  S.signIn('u_alex');
  const m = S.messagesFor('e_run1').find((x) => x.userId === 'u_m2');
  S.reportMessage(m.id, 'Spam');
  S.signIn('u_host');
  S.resolveReport(S.openReports().find((x) => x.messageId === m.id).id, 'hidden');
  assert.equal(S.message(m.id).hidden, true);
});
t('invitation code required', () => {
  assert.throws(() => S.createAccount({ name: 'Zed', email: 'z@x.com', code: 'NOPE' }), /invitation/);
  S.createAccount({ name: 'Zed Q', email: 'z@x.com', code: 'leaside' });
});
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
