/*
 * Evolved Life Co. — live data layer (Supabase).
 * Same interface as js/store.js (the offline prototype), but data is shared,
 * accounts are real, and every rule is enforced by the database
 * (see supabase/schema.sql). Reads come from an in-memory copy that is kept
 * current with Supabase Realtime; writes go to the server, then refresh.
 */
const Store = (() => {
  const cfg = window.ELC_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f());

  let sb = null;
  let session = null;
  let ready = false;
  let recovery = false;
  let inviteCode = '';
  let channel = null;
  let state = empty();

  function empty() {
    return { users: [], events: [], registrations: [], messages: [], reports: [], inquiries: [], notices: [] };
  }

  // ---------- mapping rows -> app shapes ----------
  const mapEvent = (r) => ({
    id: r.id, title: r.title, type: r.type, start: r.starts_at, durationMin: r.duration_min, capacity: r.capacity,
    location: r.location, address: r.address, description: r.description, hostId: r.host_id,
    status: r.status, cancelReason: r.cancel_reason, createdAt: r.created_at,
  });
  const mapReg = (r) => ({ id: r.id, eventId: r.event_id, userId: r.user_id, status: r.status, attended: r.attended, createdAt: r.created_at, updatedAt: r.updated_at });
  const mapMsg = (r) => ({ id: r.id, eventId: r.event_id, userId: r.user_id, text: r.text, kind: r.kind, hidden: r.hidden, createdAt: r.created_at });
  const mapReport = (r) => ({ id: r.id, messageId: r.message_id, reporterId: r.reporter_id, reason: r.reason, status: r.status, resolution: r.resolution, createdAt: r.created_at });
  const mapInquiry = (r) => ({
    id: r.id, userId: r.user_id, name: r.name, contact: r.contact, contactMethod: r.contact_method, interest: r.interest,
    timeline: r.timeline, notes: r.notes, consent: r.consent, source: r.source, owner: r.owner, nextAction: r.next_action,
    status: r.status, createdAt: r.created_at,
  });
  const mapNotice = (r) => ({ id: r.id, userId: r.user_id, text: r.text, eventId: r.event_id, read: r.read, createdAt: r.created_at });

  function fail(error) {
    if (!error) return;
    const m = error.message || String(error);
    if (/duplicate key|unique/i.test(m)) throw new Error('You’ve already done that.');
    if (/row-level security|permission denied/i.test(m)) throw new Error('You don’t have access to do that.');
    if (/Invalid login credentials/i.test(m)) throw new Error('That email and password don’t match.');
    if (/Email not confirmed/i.test(m)) throw new Error('Please confirm your email first. Check your inbox for the link.');
    if (/rate limit/i.test(m)) throw new Error('Too many attempts. Please wait a few minutes and try again.');
    throw new Error(m.replace(/^.*exception:\s*/i, ''));
  }

  // ---------- loading ----------
  async function refresh() {
    if (!session) { state = empty(); emit(); return; }
    const q = (t, sel = '*') => sb.from(t).select(sel);
    const [profiles, privates, events, regs, msgs, reports, inquiries, notices] = await Promise.all([
      q('profiles'), q('member_private'), q('events').order('starts_at'), q('registrations'),
      q('messages').order('created_at').limit(2000), q('reports'), q('inquiries'),
      q('notices').order('created_at', { ascending: false }).limit(100),
    ]);
    for (const r of [profiles, privates, events, regs, msgs, reports, inquiries, notices]) if (r.error) { console.error(r.error); }
    const priv = Object.fromEntries((privates.data || []).map((p) => [p.user_id, p]));
    state = {
      users: (profiles.data || []).map((p) => ({
        id: p.id, name: p.name, role: p.role, joinedAt: p.created_at,
        email: priv[p.id]?.email, prefs: priv[p.id]?.prefs || {},
      })),
      events: (events.data || []).map(mapEvent),
      registrations: (regs.data || []).map(mapReg),
      messages: (msgs.data || []).map(mapMsg),
      reports: (reports.data || []).map(mapReport),
      inquiries: (inquiries.data || []).map(mapInquiry),
      notices: (notices.data || []).map(mapNotice),
    };
    if (me()?.role === 'host' && !inviteCode) {
      const { data } = await sb.rpc('get_invite_code');
      inviteCode = data || '';
    }
    emit();
  }

  let refreshTimer = null;
  const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 250); };

  function subscribe() {
    if (channel) sb.removeChannel(channel);
    channel = sb.channel('elc-live');
    ['events', 'registrations', 'messages', 'notices', 'reports', 'inquiries', 'profiles'].forEach((table) =>
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, refreshSoon));
    channel.subscribe();
  }

  async function init() {
    if (!configured) { ready = true; emit(); return; }
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    sb.auth.onAuthStateChange((evt, s) => {
      const changedUser = (s?.user?.id || null) !== (session?.user?.id || null);
      session = s;
      if (evt === 'PASSWORD_RECOVERY') recovery = true;
      if (changedUser) {
        inviteCode = '';
        // run outside the auth callback: calling Supabase inside it can deadlock
        if (s) setTimeout(() => { subscribe(); refresh().finally(() => { ready = true; emit(); }); }, 0);
        else { if (channel) sb.removeChannel(channel); channel = null; state = empty(); ready = true; emit(); }
      } else emit();
    });
    const { data } = await sb.auth.getSession();
    if (!data.session) { ready = true; emit(); }
    // refresh when the tab comes back, in case realtime dropped while asleep
    document.addEventListener('visibilitychange', () => { if (!document.hidden && session) refresh(); });
    // safety net: catch anything a dropped realtime connection missed
    setInterval(() => { if (!document.hidden && session) refresh(); }, 30000);
  }

  // ---------- session ----------
  const me = () => (session ? state.users.find((u) => u.id === session.user.id) || null : null);
  const requireUser = () => { const u = me(); if (!u) throw new Error('Please sign in first.'); return u; };

  async function signInWithPassword(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    fail(error);
  }
  async function createAccount({ name, email, password, code }) {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Please enter your name and a valid email.');
    if ((password || '').length < 8) throw new Error('Choose a password of at least 8 characters.');
    const ok = await sb.rpc('check_invite', { code });
    fail(ok.error);
    if (!ok.data) throw new Error('That invitation code isn’t valid.');
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { data: { name: name.trim(), invite_code: code.trim() }, emailRedirectTo: location.href.split('#')[0] },
    });
    fail(error);
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with that email already exists — sign in instead.');
    }
    return { needsConfirmation: !data.session };
  }
  async function sendPasswordReset(email) {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Enter your email first.');
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.href.split('#')[0] });
    fail(error);
  }
  async function setNewPassword(password) {
    if ((password || '').length < 8) throw new Error('Choose a password of at least 8 characters.');
    const { error } = await sb.auth.updateUser({ password });
    fail(error);
    recovery = false;
    emit();
  }
  async function signOut() { await sb.auth.signOut(); }
  async function updateProfile(patch) {
    const u = requireUser();
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new Error('Name can’t be empty.');
      fail((await sb.from('profiles').update({ name }).eq('id', u.id)).error);
    }
    if (patch.prefs) fail((await sb.from('member_private').update({ prefs: { ...u.prefs, ...patch.prefs } }).eq('user_id', u.id)).error);
    await refresh();
  }

  // ---------- lookups (same as the prototype) ----------
  const user = (id) => state.users.find((u) => u.id === id);
  const event = (id) => state.events.find((e) => e.id === id);
  const message = (id) => state.messages.find((m) => m.id === id);
  const isPast = (e) => new Date(e.start).getTime() + e.durationMin * 60000 < Date.now();
  const hasStarted = (e) => new Date(e.start).getTime() <= Date.now();
  const regsFor = (eventId) => state.registrations.filter((r) => r.eventId === eventId);
  const confirmed = (eventId) => regsFor(eventId).filter((r) => r.status === 'confirmed');
  const waitlist = (eventId) => regsFor(eventId).filter((r) => r.status === 'waitlist').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const myReg = (eventId, userId = session?.user.id) =>
    regsFor(eventId).find((r) => r.userId === userId && (r.status === 'confirmed' || r.status === 'waitlist')) || null;
  const waitlistPosition = (eventId, userId = session?.user.id) => waitlist(eventId).findIndex((r) => r.userId === userId) + 1;
  const spotsLeft = (e) => Math.max(0, e.capacity - confirmed(e.id).length);
  const listEvents = ({ includePast = false, includeCancelled = true } = {}) =>
    state.events.filter((e) => (includePast || !isPast(e)) && (includeCancelled || e.status !== 'cancelled'))
      .sort((a, b) => a.start.localeCompare(b.start));
  function canAccessChat(eventId, u = me()) {
    if (!u) return false;
    if (u.role === 'host') return true;
    return myReg(eventId, u.id)?.status === 'confirmed';
  }
  const messagesFor = (eventId) => state.messages.filter((m) => m.eventId === eventId);
  const openReports = () => state.reports.filter((r) => r.status === 'open');
  const noticesFor = () => state.notices.filter((n) => n.userId === session?.user.id);

  // ---------- writes ----------
  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, args);
    fail(error);
    await refresh();
    return data;
  }
  const register = (eventId) => rpc('register_for_event', { eid: eventId });
  async function cancelRegistration(eventId, userId) {
    const name = await rpc('cancel_registration', { eid: eventId, target: userId || null });
    return name ? [name] : [];
  }
  const setAttendance = (regId, attended) => rpc('set_attendance', { reg_id: regId, came: attended });
  const cancelEvent = (eventId, reason) => rpc('cancel_event', { eid: eventId, reason: reason || '' });

  async function saveEvent(d) {
    if (!d.title.trim()) throw new Error('Give the event a title.');
    if (!d.start || isNaN(new Date(d.start))) throw new Error('Pick a date and time.');
    const row = {
      title: d.title.trim(), type: d.type, starts_at: new Date(d.start).toISOString(),
      duration_min: Math.max(15, parseInt(d.durationMin, 10) || 60), capacity: Math.max(1, parseInt(d.capacity, 10) || 1),
      location: d.location.trim(), address: d.address.trim(), description: d.description.trim(),
    };
    const res = d.id
      ? await sb.from('events').update(row).eq('id', d.id).select().single()
      : await sb.from('events').insert(row).select().single();
    fail(res.error);
    await refresh();
    return mapEvent(res.data);
  }

  async function postMessage(eventId, text, asUpdate = false) {
    const u = requireUser();
    const clean = text.trim().slice(0, 1000);
    if (!clean) return;
    const e = event(eventId);
    if (e?.status === 'cancelled' && u.role !== 'host') throw new Error('This event was cancelled, so the chat is read-only.');
    fail((await sb.from('messages').insert({ event_id: eventId, user_id: u.id, text: clean, kind: asUpdate && u.role === 'host' ? 'update' : 'chat' })).error);
    await refresh();
  }
  async function reportMessage(messageId, reason) {
    const { error } = await sb.from('reports').insert({ message_id: messageId, reason });
    if (error && /duplicate|unique/i.test(error.message)) throw new Error('You’ve already reported this message.');
    fail(error);
    await refresh();
  }
  async function setMessageHidden(messageId, hidden) {
    fail((await sb.from('messages').update({ hidden }).eq('id', messageId)).error);
    await refresh();
  }
  async function resolveReport(reportId, resolution) {
    const r = state.reports.find((x) => x.id === reportId);
    fail((await sb.from('reports').update({ status: 'resolved', resolution }).eq('id', reportId)).error);
    if (resolution === 'hidden' && r) fail((await sb.from('messages').update({ hidden: true }).eq('id', r.messageId)).error);
    await refresh();
  }
  async function markNoticesRead() {
    if (!session) return;
    await sb.from('notices').update({ read: true }).eq('user_id', session.user.id).eq('read', false);
    await refresh();
  }
  async function submitInquiry(d) {
    const u = requireUser();
    if (!d.consent) throw new Error('Please confirm we may share these details with an Evolved Realty agent.');
    fail((await sb.from('inquiries').insert({
      user_id: u.id, name: u.name, contact: d.contact.trim(), contact_method: d.contactMethod, interest: d.interest,
      timeline: d.timeline, notes: (d.notes || '').trim().slice(0, 500), consent: true,
    })).error);
    await refresh();
  }
  async function updateInquiry(id, p) {
    fail((await sb.from('inquiries').update({ owner: p.owner, next_action: p.nextAction, status: p.status }).eq('id', id)).error);
    await refresh();
  }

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
      members: members.length, upcoming: upcoming.length,
      rsvps: upcoming.reduce((n, e) => n + confirmed(e.id).length, 0),
      waitlisted: upcoming.reduce((n, e) => n + waitlist(e.id).length, 0),
      attendees, repeat, repeatRate: attendees ? Math.round((repeat / attendees) * 100) : 0,
      openReports: openReports().length,
      newInquiries: state.inquiries.filter((i) => i.status === 'new').length,
    };
  }

  init();

  return {
    MODE: 'live',
    get configured() { return configured; },
    get ready() { return ready; },
    get recovery() { return recovery; },
    get INVITE_CODE() { return inviteCode; },
    get state() { return state; },
    subscribe: (f) => listeners.add(f),
    me, user, event, message, signInWithPassword, createAccount, sendPasswordReset, setNewPassword, signOut, updateProfile,
    listEvents, regsFor, confirmed, waitlist, myReg, waitlistPosition, spotsLeft, isPast, hasStarted,
    register, cancelRegistration, setAttendance, saveEvent, cancelEvent,
    canAccessChat, messagesFor, postMessage, reportMessage, setMessageHidden, resolveReport, openReports,
    noticesFor, markNoticesRead, submitInquiry, updateInquiry, stats,
  };
})();
