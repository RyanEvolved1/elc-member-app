/*
 * Evolved Life Co. — member app prototype
 * Data layer. Everything the UI does goes through these functions, so the
 * private beta can swap localStorage for a real database + server checks
 * without rewriting the screens. Rules that must be enforced on the server
 * in the beta (chat access, host-only actions, waitlist promotion) are
 * enforced here too, marked "SERVER RULE".
 */
const Store = (() => {
  const KEY = 'elc-proto-v1';
  const SESSION_KEY = 'elc-proto-session';
  const INVITE_CODE = 'LEASIDE';
  const listeners = new Set();
  let state;

  // Storage can be unavailable (private mode, sandboxed previews): fall back to memory.
  function safeStorage(name) {
    const mem = {};
    const memStore = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
    try {
      const s = window[name];
      const probe = '__elc_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch (e) {
      return memStore;
    }
  }
  const localStorage = safeStorage('localStorage');
  const sessionStorage = safeStorage('sessionStorage');

  const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 10);
  const now = () => new Date().toISOString();

  // ---------- seed data ----------
  function dayAt(offsetDays, h, m = 0) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  }
  // days until the next given weekday (0 = Sun … 6 = Sat), never today
  function nextDow(dow, weeksLater = 0) {
    const today = new Date().getDay();
    const diff = ((dow - today + 7) % 7) || 7;
    return diff + 7 * weeksLater;
  }

  // days back to the most recent given weekday, never today
  function prevDow(dow, weeksEarlier = 0) {
    const today = new Date().getDay();
    return -(((today - dow + 7) % 7) || 7) - 7 * weeksEarlier;
  }

  function seed() {
    const users = [
      { id: 'u_host', name: 'Jordan Lee', email: 'jordan@evolvedlife.example', role: 'host' },
      { id: 'u_alex', name: 'Alex Martin', email: 'alex@example.com', role: 'member' },
      ...['Priya Shah', 'Sam Okafor', 'Elena Rossi', 'Chris Tam', 'Noor Haddad', 'Ben Carter',
        'Aiko Mori', 'Luis Romero', 'Grace Kim', 'Tom Walsh', 'Dana Brooks', 'Ravi Patel', 'Mei Chen', 'Owen Price']
        .map((name, i) => ({ id: 'u_m' + i, name, email: name.split(' ')[0].toLowerCase() + '@example.com', role: 'member' })),
    ].map((u) => ({
      ...u,
      joinedAt: dayAt(-30, 10),
      prefs: { email: true, sms: false, reminders: true, chatDigest: false },
    }));
    const m = (i) => 'u_m' + i;

    const STORE_LOC = { location: 'Evolved Life Co. storefront', address: '225 McRae Drive, Leaside' };
    const walk = {
      type: 'walk', title: 'Walk & Coffee', durationMin: 75, capacity: 20, ...STORE_LOC,
      description: 'An easy-paced 45-minute loop through Leaside, then coffee back at the front lounge. All paces welcome — nobody gets left behind.',
    };

    const events = [
      { id: 'e_past2', ...walk, start: dayAt(prevDow(6, 1), 9) },
      { id: 'e_past1', ...walk, start: dayAt(prevDow(6), 9) },
      { id: 'e_walk1', ...walk, start: dayAt(nextDow(6), 9) },
      {
        id: 'e_run1', type: 'run', title: 'Sunday Social 5K', durationMin: 60, capacity: 8,
        location: 'Meet at the storefront', address: '225 McRae Drive, Leaside',
        description: 'A conversational-pace 5K out to Sunnybrook Park and back. Capped at 8 so the group stays together. Coffee after.',
        start: dayAt(nextDow(0), 8, 30),
      },
      {
        id: 'e_social1', type: 'social', title: 'Holiday Neighbours Social', durationMin: 120, capacity: 25,
        ...STORE_LOC,
        description: 'Warm drinks and snacks in the front lounge. Bring a neighbour. No workout required.',
        start: dayAt(nextDow(4, 1), 18, 30),
      },
      { id: 'e_walk2', ...walk, start: dayAt(nextDow(6, 1), 9) },
      {
        id: 'e_ride1', type: 'ride', title: 'Don Valley Easy Ride', durationMin: 90, capacity: 10,
        location: 'Meet at the storefront', address: '225 McRae Drive, Leaside',
        description: 'A relaxed group ride down to the Don Valley trails. Helmets required; weather call posted in the event chat by 7 a.m.',
        start: dayAt(nextDow(0, 1), 9),
      },
      { id: 'e_walk3', ...walk, start: dayAt(nextDow(6, 2), 9) },
    ].map((e) => ({ hostId: 'u_host', status: 'scheduled', cancelReason: '', createdAt: dayAt(-20, 12), ...e }));

    const registrations = [];
    let t = 0;
    const reg = (eventId, userId, status = 'confirmed', attended = null) =>
      registrations.push({
        id: uid('r'), eventId, userId, status, attended,
        createdAt: new Date(Date.now() - 86400000 * 10 + (t++) * 60000).toISOString(), updatedAt: now(),
      });

    // past events (attendance recorded) — gives the host repeat-visit numbers
    ['u_alex', m(0), m(1), m(2), m(3), m(5), m(8)].forEach((u, i) => reg('e_past2', u, 'confirmed', i !== 6));
    ['u_alex', m(0), m(1), m(3), m(4), m(6), m(9), m(10), m(11)].forEach((u, i) => reg('e_past1', u, 'confirmed', i !== 8));
    // upcoming
    ['u_alex', m(0), m(1), m(2), m(3), m(4), m(5), m(6), m(7)].forEach((u) => reg('e_walk1', u));
    [m(0), m(1), m(2), m(3), m(4), m(5), m(6), m(7)].forEach((u) => reg('e_run1', u)); // full (8/8)
    [m(8), m(9)].forEach((u) => reg('e_run1', u, 'waitlist'));
    [m(2), m(5), m(10), m(11), m(12), m(13)].forEach((u) => reg('e_social1', u));
    [m(0), m(3), m(9), m(11)].forEach((u) => reg('e_walk2', u));
    [m(1), m(4), m(13)].forEach((u) => reg('e_ride1', u));
    [m(0)].forEach((u) => reg('e_walk3', u));

    const msg = (eventId, userId, text, minsAgo, kind = 'chat') =>
      ({ id: uid('msg'), eventId, userId, text, kind, hidden: false, createdAt: new Date(Date.now() - minsAgo * 60000).toISOString() });
    const messages = [
      msg('e_walk1', 'u_host', 'Welcome! We meet in the front lounge at 8:55 and head out at 9:00 sharp. Coffee is on us afterwards.', 600, 'update'),
      msg('e_walk1', m(0), 'Looking forward to it — first time joining!', 420),
      msg('e_walk1', m(3), 'Is the route stroller-friendly?', 300),
      msg('e_walk1', 'u_host', 'Yes — sidewalks the whole way, about 3.5 km.', 290),
      msg('e_walk1', m(6), 'Great, I’ll bring the little one.', 120),
      msg('e_run1', 'u_host', 'Route: storefront → Sunnybrook Park → back. ~5 km at chatting pace.', 900, 'update'),
      msg('e_run1', m(2), 'Anyone want to carpool from Bayview? Selling my bike too if anyone wants it, DM me.', 200),
      msg('e_past1', 'u_host', 'Thanks for coming out, everyone! Photos are up on the lounge TV.', 9000, 'update'),
    ];
    const reports = [
      { id: uid('rep'), messageId: messages[6].id, eventId: 'e_run1', reporterId: m(5), reason: 'Selling / promotion', createdAt: now(), status: 'open', resolution: '' },
    ];

    const inquiries = [
      {
        id: uid('inq'), userId: m(10), name: 'Dana Brooks', contact: 'dana@example.com', contactMethod: 'email',
        interest: 'Selling', timeline: '3–6 months', notes: 'Thinking about downsizing in the spring.',
        consent: true, createdAt: dayAt(-2, 14), source: 'Member app — Leaside pilot',
        owner: '', nextAction: '', status: 'new',
      },
    ];

    return {
      version: 1,
      seededAt: now(),
      users, events, registrations, messages, reports, inquiries,
      notices: [],
    };
  }

  // ---------- persistence ----------
  function load() {
    try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) { state = null; }
    if (!state || state.version !== 1) { state = seed(); persist(); }
  }
  function persist() { localStorage.setItem(KEY, JSON.stringify(state)); }
  function commit() { persist(); listeners.forEach((f) => f()); }
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { load(); listeners.forEach((f) => f()); }
  });

  // ---------- session ----------
  function currentUserId() {
    return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || null;
  }
  function me() {
    const id = currentUserId();
    return state.users.find((u) => u.id === id) || null;
  }
  function requireUser() {
    const u = me();
    if (!u) throw new Error('Please sign in first.');
    return u;
  }
  function requireHost() {
    const u = requireUser();
    if (u.role !== 'host') throw new Error('Only hosts can do that.'); // SERVER RULE
    return u;
  }
  function signIn(userId) {
    sessionStorage.setItem(SESSION_KEY, userId);
    localStorage.setItem(SESSION_KEY, userId);
    listeners.forEach((f) => f());
  }
  function signInWithEmail(email) {
    const u = state.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u) throw new Error('No account with that email yet. Use your invitation to create one.');
    signIn(u.id);
    return u;
  }
  function signOut() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    listeners.forEach((f) => f());
  }
  function createAccount({ name, email, code }) {
    if ((code || '').trim().toUpperCase() !== INVITE_CODE) throw new Error('That invitation code isn’t valid.');
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Please enter your name and a valid email.');
    if (state.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) throw new Error('An account with that email already exists — sign in instead.');
    const u = {
      id: uid('u'), name: name.trim(), email: email.trim(), role: 'member', joinedAt: now(),
      prefs: { email: true, sms: false, reminders: true, chatDigest: false },
    };
    state.users.push(u);
    persist();
    signIn(u.id);
    return u;
  }
  function updateProfile(patch) {
    const u = requireUser();
    Object.assign(u, { name: patch.name ?? u.name, prefs: { ...u.prefs, ...(patch.prefs || {}) } });
    commit();
  }

  // ---------- lookups ----------
  const user = (id) => state.users.find((u) => u.id === id);
  const event = (id) => state.events.find((e) => e.id === id);
  const isPast = (e) => new Date(e.start).getTime() + e.durationMin * 60000 < Date.now();
  const hasStarted = (e) => new Date(e.start).getTime() <= Date.now();
  const regsFor = (eventId) => state.registrations.filter((r) => r.eventId === eventId);
  const confirmed = (eventId) => regsFor(eventId).filter((r) => r.status === 'confirmed');
  const waitlist = (eventId) =>
    regsFor(eventId).filter((r) => r.status === 'waitlist').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const myReg = (eventId, userId = currentUserId()) =>
    regsFor(eventId).find((r) => r.userId === userId && (r.status === 'confirmed' || r.status === 'waitlist')) || null;
  const waitlistPosition = (eventId, userId = currentUserId()) =>
    waitlist(eventId).findIndex((r) => r.userId === userId) + 1;
  const spotsLeft = (e) => Math.max(0, e.capacity - confirmed(e.id).length);

  function listEvents({ includePast = false, includeCancelled = true } = {}) {
    return state.events
      .filter((e) => (includePast || !isPast(e)) && (includeCancelled || e.status !== 'cancelled'))
      .sort((a, b) => a.start.localeCompare(b.start));
  }

  // ---------- notices (in-app notifications) ----------
  function notify(userId, text, eventId = null) {
    state.notices.push({ id: uid('n'), userId, text, eventId, createdAt: now(), read: false });
  }
  const noticesFor = (userId = currentUserId()) =>
    state.notices.filter((n) => n.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  function markNoticesRead() {
    const id = currentUserId();
    state.notices.forEach((n) => { if (n.userId === id) n.read = true; });
    commit();
  }

  // ---------- RSVP + waitlist ----------
  // Waitlist policy (agree on this before the beta):
  //  1. First come, first served — the earliest waitlisted member is promoted.
  //  2. Promotion is automatic the moment a confirmed spot opens, and the member is notified.
  //  3. RSVPs and cancellations close when the event starts.
  //  4. Lowering capacity never bumps confirmed members; it just stops new confirmations.
  function promote(eventId) {
    const e = event(eventId);
    const promoted = [];
    while (e.status === 'scheduled' && confirmed(eventId).length < e.capacity && waitlist(eventId).length) {
      const next = waitlist(eventId)[0];
      next.status = 'confirmed';
      next.updatedAt = now();
      promoted.push(next);
      notify(next.userId, `A spot opened up — you’re now confirmed for ${e.title} on ${fmtShort(e.start)}. The event chat is unlocked.`, eventId);
    }
    return promoted;
  }

  function register(eventId) {
    const u = requireUser();
    const e = event(eventId);
    if (!e || e.status !== 'scheduled') throw new Error('This event isn’t open for RSVPs.');
    if (hasStarted(e)) throw new Error('RSVPs close when the event starts.');
    if (myReg(eventId, u.id)) throw new Error('You’re already on the list.');
    const status = confirmed(eventId).length < e.capacity ? 'confirmed' : 'waitlist';
    state.registrations.push({ id: uid('r'), eventId, userId: u.id, status, attended: null, createdAt: now(), updatedAt: now() });
    commit();
    return status;
  }

  // member cancels own RSVP, or host removes someone
  function cancelRegistration(eventId, userId) {
    const actor = requireUser();
    const targetId = userId || actor.id;
    if (targetId !== actor.id && actor.role !== 'host') throw new Error('Only hosts can remove other members.'); // SERVER RULE
    const e = event(eventId);
    if (hasStarted(e) && actor.role !== 'host') throw new Error('Cancellations close when the event starts.');
    const r = myReg(eventId, targetId);
    if (!r) throw new Error('No active RSVP found.');
    const wasConfirmed = r.status === 'confirmed';
    r.status = targetId === actor.id ? 'cancelled' : 'removed';
    r.updatedAt = now();
    if (targetId !== actor.id) notify(targetId, `A host removed your RSVP for ${e.title} on ${fmtShort(e.start)}.`, eventId);
    const promoted = wasConfirmed ? promote(eventId) : [];
    commit();
    return promoted.map((p) => user(p.userId).name);
  }

  function setAttendance(regId, attended) {
    requireHost();
    const r = state.registrations.find((x) => x.id === regId);
    r.attended = attended;
    commit();
  }

  // ---------- events (host) ----------
  function saveEvent(data) {
    const host = requireHost();
    const capacity = Math.max(1, parseInt(data.capacity, 10) || 1);
    if (!data.title.trim()) throw new Error('Give the event a title.');
    if (!data.start || isNaN(new Date(data.start))) throw new Error('Pick a date and time.');
    let e;
    if (data.id) {
      e = event(data.id);
      Object.assign(e, {
        title: data.title.trim(), type: data.type, start: new Date(data.start).toISOString(),
        durationMin: parseInt(data.durationMin, 10) || 60, capacity, location: data.location.trim(),
        address: data.address.trim(), description: data.description.trim(),
      });
      promote(e.id); // capacity may have gone up
    } else {
      e = {
        id: uid('e'), hostId: host.id, status: 'scheduled', cancelReason: '', createdAt: now(),
        title: data.title.trim(), type: data.type, start: new Date(data.start).toISOString(),
        durationMin: parseInt(data.durationMin, 10) || 60, capacity, location: data.location.trim(),
        address: data.address.trim(), description: data.description.trim(),
      };
      state.events.push(e);
    }
    commit();
    return e;
  }

  function cancelEvent(eventId, reason) {
    requireHost();
    const e = event(eventId);
    e.status = 'cancelled';
    e.cancelReason = reason || '';
    regsFor(eventId).filter((r) => r.status === 'confirmed' || r.status === 'waitlist').forEach((r) =>
      notify(r.userId, `${e.title} on ${fmtShort(e.start)} has been cancelled.${reason ? ' ' + reason : ''}`, eventId));
    state.messages.push({ id: uid('msg'), eventId, userId: currentUserId(), kind: 'update', hidden: false, createdAt: now(),
      text: `This event has been cancelled.${reason ? ' ' + reason : ''}` });
    commit();
  }

  // ---------- chat ----------
  // SERVER RULE: only confirmed attendees and hosts can read or post.
  function canAccessChat(eventId, u = me()) {
    if (!u) return false;
    if (u.role === 'host') return true;
    const r = myReg(eventId, u.id);
    return !!r && r.status === 'confirmed';
  }
  function messagesFor(eventId) {
    if (!canAccessChat(eventId)) throw new Error('Chat is only open to confirmed attendees.');
    return state.messages.filter((m) => m.eventId === eventId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  function postMessage(eventId, text, asUpdate = false) {
    const u = requireUser();
    if (!canAccessChat(eventId, u)) throw new Error('Chat is only open to confirmed attendees.');
    const e = event(eventId);
    if (e.status === 'cancelled' && u.role !== 'host') throw new Error('This event was cancelled, so the chat is read-only.');
    const clean = text.trim().slice(0, 1000);
    if (!clean) return;
    const kind = asUpdate && u.role === 'host' ? 'update' : 'chat';
    state.messages.push({ id: uid('msg'), eventId, userId: u.id, text: clean, kind, hidden: false, createdAt: now() });
    if (kind === 'update') {
      confirmed(eventId).forEach((r) => notify(r.userId, `Host update for ${e.title}: “${clean.slice(0, 80)}${clean.length > 80 ? '…' : ''}”`, eventId));
    }
    commit();
  }
  function reportMessage(messageId, reason) {
    const u = requireUser();
    const m = state.messages.find((x) => x.id === messageId);
    if (!m || !canAccessChat(m.eventId, u)) throw new Error('Message not found.');
    if (state.reports.some((r) => r.messageId === messageId && r.reporterId === u.id && r.status === 'open')) throw new Error('You’ve already reported this message.');
    state.reports.push({ id: uid('rep'), messageId, eventId: m.eventId, reporterId: u.id, reason, createdAt: now(), status: 'open', resolution: '' });
    commit();
  }
  function setMessageHidden(messageId, hidden) {
    requireHost();
    const m = state.messages.find((x) => x.id === messageId);
    m.hidden = hidden;
    commit();
  }
  function resolveReport(reportId, resolution) {
    requireHost();
    const r = state.reports.find((x) => x.id === reportId);
    r.status = 'resolved';
    r.resolution = resolution;
    if (resolution === 'hidden') {
      const m = state.messages.find((x) => x.id === r.messageId);
      if (m) m.hidden = true;
    }
    commit();
  }
  const message = (id) => state.messages.find((m) => m.id === id);
  const openReports = () => state.reports.filter((r) => r.status === 'open');

  // ---------- realtor inquiries (manual EVIA handoff) ----------
  function submitInquiry(data) {
    const u = requireUser();
    if (!data.consent) throw new Error('Please confirm we may share these details with an Evolved Realty agent.');
    state.inquiries.push({
      id: uid('inq'), userId: u.id, name: u.name, contact: data.contact.trim(), contactMethod: data.contactMethod,
      interest: data.interest, timeline: data.timeline, notes: data.notes.trim().slice(0, 500), consent: true,
      createdAt: now(), source: 'Member app — Leaside pilot', owner: '', nextAction: '', status: 'new',
    });
    commit();
  }
  function updateInquiry(id, patch) {
    requireHost();
    Object.assign(state.inquiries.find((i) => i.id === id), patch);
    commit();
  }

  // ---------- host stats ----------
  function stats() {
    const members = state.users.filter((u) => u.role === 'member');
    const past = state.events.filter((e) => isPast(e) && e.status === 'scheduled');
    const attendedBy = {};
    state.registrations.filter((r) => r.attended && past.some((e) => e.id === r.eventId))
      .forEach((r) => { attendedBy[r.userId] = (attendedBy[r.userId] || 0) + 1; });
    const attendees = Object.keys(attendedBy).length;
    const repeat = Object.values(attendedBy).filter((n) => n >= 2).length;
    const upcoming = listEvents({ includeCancelled: false });
    return {
      members: members.length,
      upcoming: upcoming.length,
      rsvps: upcoming.reduce((n, e) => n + confirmed(e.id).length, 0),
      waitlisted: upcoming.reduce((n, e) => n + waitlist(e.id).length, 0),
      attendees, repeat,
      repeatRate: attendees ? Math.round((repeat / attendees) * 100) : 0,
      openReports: openReports().length,
      newInquiries: state.inquiries.filter((i) => i.status === 'new').length,
    };
  }

  // ---------- misc ----------
  function fmtShort(iso) {
    return new Date(iso).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function reset() {
    state = seed();
    persist();
    listeners.forEach((f) => f());
  }

  load();

  return {
    MODE: 'demo',
    configured: true,
    ready: true,
    recovery: false,
    INVITE_CODE,
    get state() { return state; },
    subscribe: (f) => listeners.add(f),
    me, user, event, signIn, signInWithEmail, signOut, createAccount, updateProfile,
    listEvents, regsFor, confirmed, waitlist, myReg, waitlistPosition, spotsLeft, isPast, hasStarted,
    register, cancelRegistration, setAttendance, saveEvent, cancelEvent,
    canAccessChat, messagesFor, postMessage, reportMessage, setMessageHidden, resolveReport, message, openReports,
    noticesFor, markNoticesRead, submitInquiry, updateInquiry, stats, reset,
  };
})();
