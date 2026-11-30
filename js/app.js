/* Evolved Life Co. — member app prototype: screens, routing, interactions. */
(() => {
  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal-root');
  const $toast = document.getElementById('toast');

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const AV_BG = ['#E3E8DA', '#F3E1D8', '#DFE6EC', '#EEE1E6', '#EBE2D2', '#F4E7CC'];
  const avatar = (u) => !u ? '' : u.role === 'host'
    ? `<span class="avatar host" title="${esc(u.name)} (host)">${esc(initials(u.name))}</span>`
    : `<span class="avatar" style="background:${AV_BG[hash(u.id) % AV_BG.length]}" title="${esc(u.name)}">${esc(initials(u.name))}</span>`;
  const TYPES = { walk: 'Walk', run: 'Run', ride: 'Ride', social: 'Social' };
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

  const fmt = {
    dayLong: (iso) => new Date(iso).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }),
    dayShort: (iso) => new Date(iso).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }),
    time: (iso) => new Date(iso).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }),
    rel(iso) {
      const m = Math.round((Date.now() - new Date(iso)) / 60000);
      if (m < 1) return 'just now';
      if (m < 60) return `${m} min ago`;
      if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
      return fmt.dayShort(iso);
    },
  };
  const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const toLocalInput = (iso) => { const d = new Date(iso); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const endOf = (e) => new Date(new Date(e.start).getTime() + e.durationMin * 60000).toISOString();

  const ICONS = {
    calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.5 2.5L16 9.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .6 3.5 2.6 3.5 6"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
    send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
    megaphone: '<path d="M3 10v4h4l8 4V6L7 10z"/><path d="M18 9a4 4 0 0 1 0 6"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  };
  const icon = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => $toast.classList.remove('show'), 2800);
  }
  function openModal(html) {
    $modal.innerHTML = `<div class="modal-backdrop" data-act="close-modal-bg"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
    const first = $modal.querySelector('input, textarea, select, button');
    if (first) first.focus();
  }
  const closeModal = () => { $modal.innerHTML = ''; };
  // Set by the claude.ai share build: hides features that sandbox blocks (downloads, invite URL).
  const SANDBOX = !!window.ELC_SANDBOX;
  // Routing works from an in-memory route, mirrored to the URL hash when the browser allows it.
  let currentRoute = location.hash || '#/';
  const go = (h) => {
    currentRoute = h;
    try { if (location.hash !== h) { location.hash = h; return; } } catch (e) { /* hash not writable */ }
    render();
  };
  // Runs an action that may be sync (prototype) or async (live), showing errors as a toast.
  let busy = false;
  async function attempt(fn) {
    if (busy) return undefined;
    busy = true;
    document.body.classList.add('busy');
    try { return await fn(); } catch (err) { toast(err.message); return undefined; } finally {
      busy = false;
      document.body.classList.remove('busy');
    }
  }
  const LIVE = Store.MODE === 'live';

  // UI-only state (not saved)
  const ui = {
    filter: 'all',
    selectedDay: null,
    calMonth: (() => { const d = new Date(); d.setDate(1); return d; })(),
    authMode: 'create',
    inquirySent: false,
    joinCode: null,
    authNote: '',
  };

  // ---------- routing ----------
  const parts = () => currentRoute.replace(/^#\/?/, '').split('/').filter(Boolean);
  let lastHash = null;

  function render() {
    const routeChanged = currentRoute !== lastHash;
    lastHash = currentRoute;
    const keep = routeChanged ? null : captureForm();
    const chatState = captureChat();
    const me = Store.me();
    const [r, a, b] = parts();
    if (routeChanged && r !== 'realtor') ui.inquirySent = false;

    if (r === 'join' && a) ui.joinCode = a;
    let html;
    if (!Store.configured) {
      html = viewNotConfigured();
    } else if (!Store.ready) {
      html = `<div class="center-screen"><p class="muted">Loading…</p></div>`;
    } else if (Store.recovery) {
      html = viewSetPassword();
    } else if (!me) {
      html = viewWelcome(r === 'join' ? a : ui.joinCode);
    } else if (r === 'join' || r === 'signin' || !r) {
      go('#/events');
      return;
    } else {
      const view = {
        events: viewEvents,
        event: () => viewEvent(a, b),
        my: viewMy,
        notices: viewNotices,
        profile: viewProfile,
        realtor: viewRealtor,
        host: () => (me.role !== 'host' ? viewNoAccess() : !a ? viewHost() : a === 'new' ? viewHostEvent(null) : viewHostEvent(b)),
      }[r];
      html = shell(view ? view() : viewNotFound(), r);
    }
    $app.innerHTML = html + protoFab(!me);
    if (routeChanged) window.scrollTo(0, 0);
    restoreForm(keep);
    restoreChat(chatState);
    if (r === 'notices' && Store.noticesFor().some((n) => !n.read)) setTimeout(() => Store.markNoticesRead(), 1200);
  }

  function captureForm() {
    const vals = {};
    $app.querySelectorAll('[data-persist][id]').forEach((el) => { vals[el.id] = el.type === 'checkbox' ? el.checked : el.value; });
    const a = document.activeElement;
    return { vals, focus: a && a.id && $app.contains(a) ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null };
  }
  function restoreForm(k) {
    if (!k) return;
    Object.entries(k.vals).forEach(([id, v]) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = v; else el.value = v;
    });
    if (k.focus) {
      const el = document.getElementById(k.focus.id);
      if (el) { el.focus(); try { el.setSelectionRange(k.focus.s, k.focus.e); } catch (e) { /* not a text field */ } }
    }
  }
  function captureChat() {
    const log = $app.querySelector('.chat-log');
    if (!log) return null;
    return { top: log.scrollTop, atBottom: log.scrollHeight - log.scrollTop - log.clientHeight < 60 };
  }
  function restoreChat(s) {
    const log = $app.querySelector('.chat-log');
    if (!log) return;
    log.scrollTop = !s || s.atBottom ? log.scrollHeight : s.top;
  }

  // ---------- shell ----------
  function shell(content, r) {
    const me = Store.me();
    const unread = Store.noticesFor().filter((n) => !n.read).length;
    const hostBadge = me.role === 'host' ? Store.openReports().length + Store.state.inquiries.filter((i) => i.status === 'new').length : 0;
    const nav = [
      ['events', 'Events', 'calendar', 0],
      ['my', 'My RSVPs', 'checkCircle', 0],
      ...(me.role === 'host' ? [['host', 'Host', 'shield', hostBadge]] : []),
      ['profile', 'Profile', 'user', 0],
    ];
    const link = ([key, label, ic, badge], side) =>
      `<a href="#/${key}" class="${r === key || (key === 'events' && r === 'event') ? 'active' : ''}">${icon(ic, side ? 19 : 22)}<span>${label}</span>${badge ? `<span class="badge-dot">${badge}</span>` : ''}</a>`;
    return `
      <div class="shell">
        <nav class="sidenav" aria-label="Main">
          <a class="wordmark" href="#/events">Evolved Life Co.<small>Leaside community club</small></a>
          ${nav.map((n) => link(n, true)).join('')}
          ${link(['notices', 'Notifications', 'bell', unread], true)}
          <div class="who row">${avatar(me)}<div><div style="color:#fff;font-weight:600">${esc(me.name)}</div><div class="small">${me.role === 'host' ? 'Event host' : 'Member'}</div></div></div>
        </nav>
        <header class="topbar">
          <a class="wordmark" href="#/events">Evolved Life Co.<small>Leaside community club</small></a>
          <span class="spacer"></span>
          <a class="icon-btn" href="#/notices" aria-label="Notifications${unread ? `, ${unread} unread` : ''}">${icon('bell', 22)}${unread ? `<span class="badge-dot">${unread}</span>` : ''}</a>
        </header>
        <main class="main" id="main">${content}</main>
        <nav class="tabbar" aria-label="Main">${nav.map((n) => link(n, false)).join('')}</nav>
      </div>`;
  }

  function protoFab(signedOut) {
    if (LIVE) return '';
    return `<button class="proto-fab ${signedOut ? 'no-tabs' : ''}" data-act="proto">PROTOTYPE ▸</button>`;
  }

  // ---------- welcome / invitation ----------
  function viewWelcome(code) {
    const invite = (code || Store.INVITE_CODE || '').toUpperCase();
    const mode = ui.authMode;
    const demo = LIVE ? [] : [Store.user('u_alex'), Store.user('u_host')].filter(Boolean);
    return `
      <div class="welcome">
        <div class="welcome-hero" role="img" aria-label="The Evolved Life Co. storefront at 225 McRae Drive"></div>
        <div class="welcome-body">
          <p class="eyebrow">225 McRae Drive · Leaside</p>
          <h1 style="margin-top:6px">Evolved Life Co.</h1>
          <p class="italic muted">Presented by Evolved Realty</p>
          <p class="tagline">WALK &nbsp; RUN &nbsp; CONNECT</p>
          <p class="muted">Your Leaside community club. A weekly Walk &amp; Coffee, social runs and rides, and an easy way to meet your neighbours.</p>
          ${invite ? `<div class="invite-banner">${icon('checkCircle', 22)}<div>You’ve been invited to join as a <b>founding member</b>. Code <span class="code-tag">${esc(invite)}</span></div></div>` : '<div style="height:20px"></div>'}

          <div class="tabs" role="tablist">
            <button role="tab" class="${mode === 'create' ? 'active' : ''}" data-act="auth-mode" data-mode="create">Create account</button>
            <button role="tab" class="${mode === 'signin' ? 'active' : ''}" data-act="auth-mode" data-mode="signin">Sign in</button>
          </div>
          ${mode === 'create' ? `
          <form data-form="create" class="stack" novalidate>
            <label class="field"><span>Your name</span><input class="input" id="c-name" data-persist name="name" autocomplete="name" required></label>
            <label class="field"><span>Email</span><input class="input" id="c-email" data-persist name="email" type="email" autocomplete="email" required></label>
            <label class="field"><span>Invitation code</span><input class="input" id="c-code" data-persist name="code" value="${esc(invite)}" placeholder="From your link or the storefront QR code" style="text-transform:uppercase"></label>
            ${LIVE ? '<label class="field"><span>Password</span><input class="input" id="c-pass" name="password" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters" required></label>' : ''}
            <label class="check"><input type="checkbox" name="agree" id="c-agree" data-persist> <span>I’ll follow the community guidelines: be kind, keep event chats about the event, and no selling.</span></label>
            <p class="form-error" id="c-err"></p>
            <button class="btn block">Join the club</button>
          </form>` : `
          <form data-form="signin" class="stack" novalidate>
            <label class="field"><span>Email</span><input class="input" id="s-email" data-persist name="email" type="email" autocomplete="email" required></label>
            ${LIVE ? `<label class="field"><span>Password</span><input class="input" id="s-pass" name="password" type="password" autocomplete="current-password" required></label>
            <button type="button" class="btn ghost sm" data-act="forgot" style="align-self:flex-start;padding:0">Forgot your password?</button>`
              : '<p class="small muted">In the beta we’ll email you a secure one-time sign-in link. In this prototype you’re signed in straight away.</p>'}
            <p class="form-error" id="s-err"></p>
            <button class="btn block">Sign in</button>
          </form>`}
          ${ui.authNote ? `<div class="notice sage" style="margin-top:14px">${esc(ui.authNote)}</div>` : ''}

          ${LIVE ? `<p class="small muted section">Leaside pilot, private beta. Be kind in event chats, and please report anything that doesn’t feel right.</p>` : `
          <div class="section">
            <p class="eyebrow" style="margin-bottom:8px">Prototype shortcuts</p>
            <div class="demo-accounts">
              ${demo.map((u) => `<button class="demo-account" data-act="switch-user" data-id="${u.id}">${avatar(u)}<span><b>${esc(u.name)}</b><br><span class="small muted">${u.role === 'host' ? 'Event host — sees host controls' : 'Member — RSVPs, waitlist, chat'}</span></span></button>`).join('')}
            </div>
            ${!invite ? `<p class="small muted" style="margin-top:12px">Try the invitation link: <a href="#/join/${Store.INVITE_CODE}">#/join/${Store.INVITE_CODE}</a></p>` : ''}
            <p class="small muted" style="margin-top:12px">Prototype for testing. The people, events and messages are samples, and anything you enter stays in this browser. Nothing is emailed or sent to anyone.</p>
          </div>`}
        </div>
      </div>`;
  }

  // ---------- events list ----------
  function capacityLine(e) {
    const c = Store.confirmed(e.id).length;
    const w = Store.waitlist(e.id).length;
    if (e.status === 'cancelled') return 'Cancelled';
    if (c >= e.capacity) return `Full · ${w ? `${w} on waitlist` : 'waitlist open'}`;
    return `${c} going · ${plural(e.capacity - c, 'spot')} left`;
  }
  function myStatusPill(e) {
    if (e.status === 'cancelled') return '<span class="pill bad">Cancelled</span>';
    const r = Store.myReg(e.id);
    if (!r) return '';
    if (r.status === 'confirmed') return `<span class="pill ok">${icon('check', 13)} Going</span>`;
    return `<span class="pill wait">Waitlist #${Store.waitlistPosition(e.id)}</span>`;
  }
  function eventCard(e) {
    const c = Store.confirmed(e.id).length;
    const pct = Math.min(100, Math.round((c / e.capacity) * 100));
    const [t, ...suffix] = fmt.time(e.start).split(' ');
    return `
      <a class="card event-card ${e.status === 'cancelled' ? 'cancelled' : ''}" href="#/event/${e.id}">
        <div class="time-block"><b>${esc(t)}</b><span>${esc(suffix.join(' '))}</span></div>
        <div>
          <div class="row wrap" style="gap:6px"><span class="pill ${e.type}">${TYPES[e.type]}</span>${myStatusPill(e)}</div>
          <h3 style="margin-top:6px">${esc(e.title)}</h3>
          <div class="event-meta">
            <span>${icon('pin', 14)} ${esc(e.location)}</span>
            <span>${icon('users', 14)} ${capacityLine(e)}</span>
          </div>
          ${e.status === 'cancelled' ? '' : `<div class="capacity-bar" aria-hidden="true"><i class="${pct >= 100 ? 'full' : ''}" style="width:${pct}%"></i></div>`}
        </div>
      </a>`;
  }

  function viewEvents() {
    const me = Store.me();
    let events = Store.listEvents();
    const eventDays = new Set(events.filter((e) => e.status !== 'cancelled').map((e) => dayKey(e.start)));
    if (ui.filter !== 'all') events = events.filter((e) => e.type === ui.filter);
    if (ui.selectedDay) events = events.filter((e) => dayKey(e.start) === ui.selectedDay);

    const groups = [];
    events.forEach((e) => {
      const k = dayKey(e.start);
      const g = groups.find((x) => x.k === k);
      if (g) g.items.push(e); else groups.push({ k, items: [e] });
    });

    const next = Store.listEvents({ includeCancelled: false }).find((e) => Store.myReg(e.id)?.status === 'confirmed');

    return `
      <div class="page-head">
        <div>
          <p class="eyebrow">Leaside community calendar</p>
          <h1>Upcoming events</h1>
        </div>
        ${me.role === 'host' ? `<a class="btn sm" href="#/host/new">${icon('plus', 16)} New event</a>` : ''}
      </div>
      ${next ? `
        <a class="card row" href="#/event/${next.id}" style="text-decoration:none;margin-bottom:18px;background:var(--ink);color:var(--cream);border:0">
          ${icon('checkCircle', 26)}
          <div class="grow" style="flex:1"><div class="small" style="color:#B6AEA0">Your next event</div><b>${esc(next.title)}</b> · ${fmt.dayShort(next.start)}, ${fmt.time(next.start)}</div>
          ${icon('right')}
        </a>` : ''}
      <div class="events-layout">
        <div>
          <div class="chips" role="group" aria-label="Filter by type">
            ${[['all', 'All'], ...Object.entries(TYPES)].map(([k, l]) => `<button class="chip ${ui.filter === k ? 'active' : ''}" data-act="filter" data-v="${k}" aria-pressed="${ui.filter === k}">${l}</button>`).join('')}
          </div>
          ${ui.selectedDay ? `<div class="notice" style="margin-top:12px">Showing ${fmt.dayLong(ui.selectedDay + 'T12:00')}<span class="spacer"></span><button class="btn ghost sm" data-act="clear-day">Show all dates</button></div>` : ''}
          <div style="margin-top:16px">
            ${groups.length ? groups.map((g) => `
              <section class="day-group">
                <div class="day-label"><b>${fmt.dayLong(g.items[0].start)}</b></div>
                <div class="stack" style="--gap:10px">${g.items.map(eventCard).join('')}</div>
              </section>`).join('') : `<div class="empty card flat"><h3>No events here yet</h3><p>Try another filter or date.</p></div>`}
          </div>
        </div>
        <aside class="stack">
          ${miniCalendar(eventDays)}
          <div class="card flat">
            <h3>How the waitlist works</h3>
            <ul class="small muted" style="padding-left:18px;margin:8px 0 0">
              <li>If an event is full, join the waitlist — first come, first served.</li>
              <li>When someone cancels, the next person is confirmed automatically and notified.</li>
              <li>RSVPs and cancellations close when the event starts.</li>
              <li>The event chat unlocks once you’re confirmed.</li>
            </ul>
          </div>
        </aside>
      </div>`;
  }

  function miniCalendar(eventDays) {
    const m = ui.calMonth;
    const first = new Date(m.getFullYear(), m.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    const today = dayKey(new Date());
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (i >= 35 && d.getMonth() !== m.getMonth()) break;
      const k = dayKey(d);
      const has = eventDays.has(k);
      cells.push(`<button class="cal-day ${d.getMonth() !== m.getMonth() ? 'other' : ''} ${k === today ? 'today' : ''} ${has ? 'has' : ''} ${ui.selectedDay === k ? 'selected' : ''}"
        ${has ? `data-act="pick-day" data-day="${k}" aria-label="Events on ${fmt.dayLong(k + 'T12:00')}"` : 'disabled tabindex="-1"'}>${d.getDate()}</button>`);
    }
    return `
      <div class="card cal">
        <div class="cal-head">
          <button class="icon-btn" data-act="cal" data-d="-1" aria-label="Previous month">${icon('left', 18)}</button>
          <b style="font-family:var(--serif)">${m.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })}</b>
          <button class="icon-btn" data-act="cal" data-d="1" aria-label="Next month">${icon('right', 18)}</button>
        </div>
        <div class="cal-grid">
          ${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<div class="dow">${d}</div>`).join('')}
          ${cells.join('')}
        </div>
      </div>`;
  }

  // ---------- event detail ----------
  function viewEvent(id, tab) {
    const e = Store.event(id);
    if (!e) return viewNotFound();
    const me = Store.me();
    const host = Store.user(e.hostId);
    const going = Store.confirmed(e.id).map((r) => Store.user(r.userId));
    const wl = Store.waitlist(e.id);
    const activeTab = tab === 'chat' ? 'chat' : 'details';

    return `
      <a class="back" href="#/events">${icon('left', 16)} All events</a>
      <div class="tabs mobile-tabs" role="tablist">
        <button role="tab" class="${activeTab === 'details' ? 'active' : ''}" data-act="nav" data-href="#/event/${e.id}">Details</button>
        <button role="tab" class="${activeTab === 'chat' ? 'active' : ''}" data-act="nav" data-href="#/event/${e.id}/chat">${Store.canAccessChat(e.id) ? 'Event chat' : `${icon('lock', 14)} Event chat`}</button>
      </div>
      <div class="detail-layout" data-tab="${activeTab}">
        <div class="col-details stack">
          <div class="card detail-hero">
            <div class="row wrap" style="gap:6px"><span class="pill ${e.type}">${TYPES[e.type]}</span>${myStatusPill(e)}</div>
            <h1>${esc(e.title)}</h1>
            <p class="muted">Hosted by ${esc(host?.name || 'Evolved Life Co.')}</p>
            <div class="facts">
              <div class="fact">${icon('calendar')}<div>${fmt.dayLong(e.start)}</div></div>
              <div class="fact">${icon('clock')}<div>${fmt.time(e.start)} – ${fmt.time(endOf(e))}</div></div>
              <div class="fact">${icon('pin')}<div>${esc(e.location)}<div class="muted small">${esc(e.address)}</div></div></div>
              <div class="fact">${icon('users')}<div>${capacityLine(e)}<div class="muted small">Capacity ${e.capacity}</div></div></div>
            </div>
          </div>
          <div class="rsvp-box">${rsvpBox(e)}</div>
          <div class="card">
            <h3>About</h3>
            <p style="margin-top:6px;white-space:pre-line">${esc(e.description)}</p>
          </div>
          <div class="card">
            <div class="section-head" style="margin:0 0 10px"><h3>Who’s going</h3><span class="small muted">${going.length} of ${e.capacity}${wl.length ? ` · ${wl.length} waitlisted` : ''}</span></div>
            ${going.length ? `<div class="avatars">${going.slice(0, 14).map(avatar).join('')}${going.length > 14 ? `<span class="avatar">+${going.length - 14}</span>` : ''}</div>` : '<p class="muted small">Be the first to RSVP.</p>'}
          </div>
          ${me.role === 'host' ? `<a class="btn secondary block" href="#/host/event/${e.id}">${icon('shield', 18)} Manage event &amp; registrations</a>` : ''}
        </div>
        <div class="col-chat">${chatPanel(e)}</div>
      </div>
      <style>
        @media (min-width: 1000px) { .mobile-tabs { display: none; } }
        @media (max-width: 999px) {
          .detail-layout[data-tab="details"] .col-chat { display: none; }
          .detail-layout[data-tab="chat"] .col-details { display: none; }
        }
      </style>`;
  }

  function rsvpBox(e) {
    const r = Store.myReg(e.id);
    const c = Store.confirmed(e.id).length;
    const full = c >= e.capacity;
    if (e.status === 'cancelled') {
      return `<div class="notice bad">${icon('calendar')}<div><b>This event was cancelled.</b>${e.cancelReason ? `<br>${esc(e.cancelReason)}` : ''}</div></div>`;
    }
    if (Store.isPast(e)) {
      const att = r?.attended;
      return `<div class="notice">${icon('clock')}<div><b>This event has ended.</b>${att ? '<br>Thanks for coming out!' : ''}</div></div>`;
    }
    if (Store.hasStarted(e)) {
      return `<div class="notice">${icon('clock')}<div><b>Happening now.</b> RSVPs are closed.</div></div>`;
    }
    if (r?.status === 'confirmed') {
      return `
        <div class="card" style="border-color:var(--sage)">
          <div class="row"><span class="pill ok">${icon('check', 13)} You’re going</span><span class="spacer"></span>
            ${SANDBOX ? '' : `<button class="btn ghost sm" data-act="ics" data-id="${e.id}">${icon('download', 15)} Add to calendar</button>`}</div>
          <p class="small muted" style="margin:10px 0">The event chat is open to you. Can’t make it? Cancel so the next person on the waitlist gets your spot.</p>
          <button class="btn danger sm" data-act="cancel-rsvp" data-id="${e.id}">Cancel my RSVP</button>
        </div>`;
    }
    if (r?.status === 'waitlist') {
      const pos = Store.waitlistPosition(e.id);
      return `
        <div class="card" style="border-color:#E2C98F">
          <span class="pill wait">You’re #${pos} on the waitlist</span>
          <p class="small muted" style="margin:10px 0">If a spot opens, you’ll be confirmed automatically and we’ll let you know. The event chat unlocks then.</p>
          <button class="btn danger sm" data-act="cancel-rsvp" data-id="${e.id}">Leave the waitlist</button>
        </div>`;
    }
    return `
      <div class="card">
        <button class="btn block ${full ? 'oak' : ''}" data-act="rsvp" data-id="${e.id}">
          ${full ? `Join the waitlist (you’d be #${Store.waitlist(e.id).length + 1})` : `RSVP — ${plural(e.capacity - c, 'spot')} left`}
        </button>
        <p class="small muted" style="margin-top:8px;text-align:center">Free for members · Cancel any time before it starts</p>
      </div>`;
  }

  function chatPanel(e) {
    const me = Store.me();
    if (!Store.canAccessChat(e.id)) {
      const r = Store.myReg(e.id);
      return `
        <div class="card locked">
          ${icon('lock', 34)}
          <h3>Event chat is for confirmed attendees</h3>
          <p class="muted small" style="margin-top:6px">${r?.status === 'waitlist' ? 'You’re on the waitlist. The chat unlocks automatically if a spot opens for you.' : 'RSVP to this event to see host updates and chat with the group.'}</p>
        </div>`;
    }
    const msgs = Store.messagesFor(e.id);
    const isHost = me.role === 'host';
    const readOnly = e.status === 'cancelled' && !isHost;
    return `
      <div class="card chat">
        <div class="chat-head">${icon('chat')}<div><b>Event chat</b><div class="small muted">${plural(Store.confirmed(e.id).length, 'attendee')} + host · private to this event</div></div></div>
        <div class="chat-log" aria-live="polite">
          ${msgs.length ? msgs.map((m) => messageRow(m, me)).join('') : '<p class="muted small" style="text-align:center;margin:auto">No messages yet. Say hello!</p>'}
        </div>
        ${readOnly ? '<div class="chat-opts" style="padding:12px">This event was cancelled, so the chat is read-only.</div>' : `
        <form class="chat-form" data-form="chat" data-id="${e.id}">
          <label class="sr-only" for="chat-input">Message</label>
          <textarea class="input" id="chat-input" data-persist name="text" rows="1" maxlength="1000" placeholder="${isHost ? 'Message the group…' : 'Message attendees…'}"></textarea>
          <button class="btn" aria-label="Send">${icon('send', 18)}</button>
        </form>
        ${isHost ? '<label class="check chat-opts"><input type="checkbox" id="as-update" data-persist name="asUpdate"> <span>Post as a <b>host update</b> (highlighted and sent as a notification)</span></label>' : ''}`}
      </div>`;
  }

  function messageRow(m, me) {
    const u = Store.user(m.userId) || { name: 'Former member', id: 'x', role: 'member' };
    const mine = m.userId === me.id;
    const isHost = me.role === 'host';
    const reportCount = Store.state.reports.filter((r) => r.messageId === m.id && r.status === 'open').length;
    if (m.hidden && !isHost) {
      return `<div class="msg hidden-msg"><span class="avatar" aria-hidden="true">·</span><div><div class="bubble">Message hidden by a host</div></div></div>`;
    }
    const tools = [];
    if (isHost) tools.push(`<button data-act="hide-msg" data-id="${m.id}" data-v="${m.hidden ? '0' : '1'}">${m.hidden ? 'Unhide' : 'Hide'}</button>`);
    else if (!mine) tools.push(`<button data-act="report-msg" data-id="${m.id}">Report</button>`);
    return `
      <div class="msg ${mine && m.kind !== 'update' ? 'mine' : ''} ${m.kind === 'update' ? 'update' : ''} ${m.hidden ? 'hidden-msg host-view' : ''}">
        ${mine && m.kind !== 'update' ? '' : avatar(u)}
        <div style="min-width:0;${m.kind === 'update' ? 'flex:1' : ''}">
          <div class="who">${m.kind === 'update' ? `${icon('megaphone', 14)} <b>Host update</b> · ` : ''}${mine ? 'You' : esc(u.name)}${u.role === 'host' && m.kind !== 'update' ? ' <span class="pill dark" style="height:18px;font-size:10.5px">Host</span>' : ''} · ${fmt.rel(m.createdAt)}
            ${isHost && reportCount ? `<span class="pill bad" style="height:18px;font-size:10.5px">${plural(reportCount, 'report')}</span>` : ''}
            ${m.hidden ? '<span class="pill" style="height:18px;font-size:10.5px">Hidden</span>' : ''}
            <span class="tools">${tools.join('')}</span></div>
          <div class="bubble">${esc(m.text)}</div>
        </div>
      </div>`;
  }

  // ---------- my RSVPs ----------
  function viewMy() {
    const me = Store.me();
    const mine = Store.state.registrations.filter((r) => r.userId === me.id && (r.status === 'confirmed' || r.status === 'waitlist'));
    const withEvent = mine.map((r) => ({ r, e: Store.event(r.eventId) })).filter((x) => x.e).sort((a, b) => a.e.start.localeCompare(b.e.start));
    const upcoming = withEvent.filter((x) => !Store.isPast(x.e));
    const going = upcoming.filter((x) => x.r.status === 'confirmed');
    const waiting = upcoming.filter((x) => x.r.status === 'waitlist');
    const past = withEvent.filter((x) => Store.isPast(x.e) && x.r.status === 'confirmed').reverse();
    const attended = past.filter((x) => x.r.attended).length;

    const block = (title, items, empty) => `
      <section class="section">
        <div class="section-head"><h2>${title}</h2><span class="small muted">${items.length}</span></div>
        ${items.length ? `<div class="stack" style="--gap:10px">${items.map((x) => eventCard(x.e)).join('')}</div>` : `<p class="muted small">${empty}</p>`}
      </section>`;

    return `
      <div class="page-head"><div><p class="eyebrow">Your plans</p><h1>My RSVPs</h1>
        ${attended ? `<p class="muted">You’ve come out to ${plural(attended, 'event')} so far. Nice work.</p>` : ''}</div></div>
      ${!upcoming.length ? `<div class="empty card flat"><h3>Nothing booked yet</h3><p>Saturday Walk &amp; Coffee is a great first one.</p><a class="btn" style="margin-top:14px" href="#/events">Browse events</a></div>` : ''}
      ${going.length ? block('Going', going, '') : ''}
      ${waiting.length ? block('On the waitlist', waiting, '') : ''}
      ${past.length ? block('Past events', past, '') : ''}`;
  }

  // ---------- notifications ----------
  function viewNotices() {
    const list = Store.noticesFor();
    return `
      <div class="page-head"><div><p class="eyebrow">Updates</p><h1>Notifications</h1></div></div>
      ${list.length ? `<div class="card"><div class="list">${list.map((n) => `
        <a class="list-item" href="${n.eventId ? `#/event/${n.eventId}` : '#/events'}" style="text-decoration:none">
          <span class="avatar" style="background:${n.read ? 'var(--sand)' : 'var(--oak)'};color:${n.read ? 'inherit' : '#fff'}">${icon('bell', 16)}</span>
          <div class="grow"><div style="${n.read ? '' : 'font-weight:600'}">${esc(n.text)}</div><div class="small muted">${fmt.rel(n.createdAt)}</div></div>
        </a>`).join('')}</div></div>`
        : '<div class="empty card flat"><h3>You’re all caught up</h3><p>Waitlist promotions, host updates and cancellations show up here.</p></div>'}
      <p class="small muted" style="margin-top:14px">In the beta these can also arrive by email or text, depending on your <a href="#/profile">notification preferences</a>.</p>`;
  }

  // ---------- profile ----------
  function viewProfile() {
    const me = Store.me();
    const p = me.prefs;
    const pref = (k, label, hint) => `<label class="check"><input type="checkbox" name="${k}" id="pref-${k}" data-persist ${p[k] ? 'checked' : ''}><span>${label}<br><span class="small muted">${hint}</span></span></label>`;
    return `
      <div class="page-head"><div><p class="eyebrow">Account</p><h1>Profile</h1></div></div>
      <div class="host-grid">
        <div class="stack">
          <div class="card row">${avatar(me)}<div class="grow" style="flex:1"><b>${esc(me.name)}</b><div class="small muted">${esc(me.email)}</div></div><span class="pill ${me.role === 'host' ? 'dark' : ''}">${me.role === 'host' ? 'Host' : 'Member'}</span></div>
          <form class="card stack" data-form="profile">
            <h3>Your details</h3>
            <label class="field"><span>Display name</span><input class="input" id="p-name" data-persist name="name" value="${esc(me.name)}"></label>
            <h3 style="margin-top:18px">Notifications</h3>
            ${pref('email', 'Email me about my RSVPs', 'Confirmations, waitlist promotions and cancellations')}
            ${pref('reminders', 'Day-before reminder', 'A short note the evening before each event')}
            ${pref('sms', 'Text message updates', 'Same-day changes such as weather calls')}
            ${pref('chatDigest', 'Daily chat digest', 'One email a day instead of every message')}
            <div><button class="btn">Save changes</button></div>
          </form>
        </div>
        <div class="stack">
          <div class="card" style="background:var(--ink);color:var(--cream);border:0">
            <p class="eyebrow" style="color:#B6AEA0">Optional</p>
            <h3 style="margin:4px 0 6px">Thinking about a move?</h3>
            <p class="small" style="color:#D9D2C4">Evolved Life Co. is presented by Evolved Realty. If you’d ever like real estate help, you can ask an agent to reach out. It’s separate from your membership, and nothing is shared unless you ask.</p>
            <a class="btn secondary sm" href="#/realtor" style="margin-top:12px;color:var(--cream);border-color:#6B655B">${icon('home', 16)} Talk to a Realtor</a>
          </div>
          <div class="card">
            <h3>Community guidelines</h3>
            <ul class="small muted" style="padding-left:18px;margin:8px 0 0">
              <li>Be kind and welcoming. All paces, all neighbours.</li>
              <li>Keep event chats about the event.</li>
              <li>No selling or promotion in chats.</li>
              <li>Use “Report” on anything that doesn’t feel right. A host will review it.</li>
            </ul>
          </div>
          <div class="card">
            <h3>Your data</h3>
            <p class="small muted" style="margin-top:6px">We keep your account, RSVPs, attendance and event chat messages so the club can run. Hosts only see what they need to run events. Retention periods will be confirmed before the beta.</p>
          </div>
          <button class="btn secondary" data-act="signout">${icon('logout', 18)} Sign out</button>
        </div>
      </div>`;
  }

  // ---------- realtor request ----------
  function viewRealtor() {
    const me = Store.me();
    const mine = Store.state.inquiries.filter((i) => i.userId === me.id);
    if (ui.inquirySent) {
      return `
        <a class="back" href="#/profile">${icon('left', 16)} Profile</a>
        <div class="card empty" style="max-width:560px">
          ${icon('checkCircle', 40)}
          <h2 style="margin:10px 0 6px">Request saved</h2>
          <p>${LIVE ? 'A pilot host will pass it to an Evolved Realty agent, who will follow up the way you asked. Your club membership doesn’t change.' : 'In this prototype the request is only saved in your browser, where a host can see it on the Host dashboard. Nothing is sent to an agent.'}</p>
          <a class="btn" style="margin-top:16px" href="#/events">Back to events</a>
        </div>`;
    }
    const opt = (arr) => arr.map((v) => `<option>${v}</option>`).join('');
    return `
      <a class="back" href="#/profile">${icon('left', 16)} Profile</a>
      <div style="max-width:620px">
        <p class="eyebrow">Optional · Evolved Realty Brokerage Inc.</p>
        <h1 style="margin:4px 0 8px">Talk to a Realtor</h1>
        <p class="muted">Ask an agent to get in touch about buying, selling or the Leaside market. This is separate from the community club. We only record what’s needed to follow up.</p>
        ${mine.length ? `<div class="notice sage" style="margin-top:16px">${icon('checkCircle')}<div>You sent a request on ${fmt.dayShort(mine[mine.length - 1].createdAt)}. An agent will be in touch.</div></div>` : ''}
        <form class="card stack" data-form="realtor" style="margin-top:18px" novalidate>
          <div class="grid-2">
            <label class="field"><span>I’m interested in</span><select class="input" id="i-interest" data-persist name="interest">${opt(['Buying', 'Selling', 'Buying and selling', 'Renting', 'Just curious about the market'])}</select></label>
            <label class="field"><span>Timeline</span><select class="input" id="i-timeline" data-persist name="timeline">${opt(['0–3 months', '3–6 months', '6–12 months', '12+ months', 'Not sure yet'])}</select></label>
          </div>
          <div class="grid-2">
            <label class="field"><span>Best way to reach you</span><select class="input" id="i-method" data-persist name="contactMethod"><option value="email">Email</option><option value="phone">Phone</option></select></label>
            <label class="field"><span>Email or phone</span><input class="input" id="i-contact" data-persist name="contact" value="${esc(me.email)}"></label>
          </div>
          <label class="field"><span>Anything helpful to know? <span class="muted">(optional)</span></span><textarea class="input" id="i-notes" data-persist name="notes" maxlength="500"></textarea></label>
          <label class="check"><input type="checkbox" name="consent" id="i-consent" data-persist> <span>I agree that Evolved Realty may use these details to contact me about this request.</span></label>
          ${LIVE ? '<p class="small muted">Only pilot hosts see this request.</p>' : '<p class="small muted">Prototype: this form doesn’t send anything. Use sample details rather than your real phone number.</p>'}
          <div><button class="btn">Send request</button></div>
        </form>
      </div>`;
  }

  // ---------- host dashboard ----------
  function viewHost() {
    const s = Store.stats();
    const upcoming = Store.listEvents();
    const past = Store.state.events.filter((e) => Store.isPast(e)).sort((a, b) => b.start.localeCompare(a.start));
    const reports = Store.openReports();
    const inquiries = [...Store.state.inquiries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const inviteUrl = `${location.href.split('#')[0]}#/join/${Store.INVITE_CODE}`;

    const evRow = (e) => {
      const c = Store.confirmed(e.id).length;
      const w = Store.waitlist(e.id).length;
      const attended = Store.regsFor(e.id).filter((r) => r.attended).length;
      return `
        <a class="list-item" href="#/host/event/${e.id}" style="text-decoration:none">
          <span class="pill ${e.type}" style="width:58px;justify-content:center">${TYPES[e.type]}</span>
          <div class="grow"><div class="name">${esc(e.title)}</div><div class="small muted">${fmt.dayShort(e.start)} · ${fmt.time(e.start)}</div></div>
          ${e.status === 'cancelled' ? '<span class="pill bad">Cancelled</span>'
            : Store.isPast(e) ? `<span class="small muted">${attended}/${c} attended</span>`
            : `<span class="small" style="text-align:right">${c}/${e.capacity}${w ? `<br><span class="muted">+${w} waitlist</span>` : ''}</span>`}
          ${icon('right', 16)}
        </a>`;
    };

    return `
      <div class="page-head">
        <div><p class="eyebrow">Leaside pilot</p><h1>Host dashboard</h1></div>
        <a class="btn sm" href="#/host/new">${icon('plus', 16)} New event</a>
      </div>
      <div class="stats">
        <div class="card stat"><b>${s.members}</b><span>Members</span></div>
        <div class="card stat"><b>${s.rsvps}</b><span>Upcoming RSVPs across ${plural(s.upcoming, 'event')}</span></div>
        <div class="card stat"><b>${s.waitlisted}</b><span>On waitlists</span></div>
        <div class="card stat"><b>${s.repeatRate}%</b><span>Repeat attendees (${s.repeat} of ${s.attendees} came 2+ times)</span></div>
      </div>

      <div class="host-grid section">
        <div class="stack">
          <div class="card">
            <div class="section-head"><h2>Upcoming events</h2></div>
            <div class="list">${upcoming.map(evRow).join('') || '<p class="muted small">No upcoming events.</p>'}</div>
          </div>
          <div class="card">
            <div class="section-head"><h2>Past events</h2><span class="small muted">Record attendance after each one</span></div>
            <div class="list">${past.map(evRow).join('') || '<p class="muted small">None yet.</p>'}</div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="section-head"><h2>Reported messages</h2>${reports.length ? `<span class="pill bad">${reports.length} open</span>` : ''}</div>
            ${reports.length ? reports.map((r) => {
              const m = Store.message(r.messageId);
              const ev = Store.event(r.eventId);
              return `
                <div class="list-item" style="display:block">
                  <div class="small muted">${esc(Store.user(r.reporterId)?.name)} reported <b>${esc(Store.user(m?.userId)?.name)}</b> in <a href="#/event/${r.eventId}/chat">${esc(ev?.title)}</a> · ${esc(r.reason)}</div>
                  <div class="report-quote">${esc(m?.text || '(message deleted)')}</div>
                  <div class="row"><button class="btn sm" data-act="resolve" data-id="${r.id}" data-v="hidden">Hide message</button><button class="btn secondary sm" data-act="resolve" data-id="${r.id}" data-v="kept">Keep it</button></div>
                </div>`;
            }).join('') : '<p class="muted small">No open reports. Members can report any chat message, and reports land here.</p>'}
          </div>

          <div class="card">
            <div class="section-head"><h2>Realtor requests</h2><span class="small muted">Manual EVIA handoff</span></div>
            ${inquiries.length ? inquiries.map((i) => `
              <form class="list-item stack" style="display:block" data-form="inquiry" data-id="${i.id}">
                <div class="row"><b>${esc(i.name)}</b><span class="spacer"></span><span class="pill ${i.status === 'new' ? 'wait' : 'ok'}">${esc(i.status)}</span></div>
                <div class="small muted">${esc(i.interest)} · ${esc(i.timeline)} · ${esc(i.contactMethod)}: ${esc(i.contact)} · ${fmt.dayShort(i.createdAt)}</div>
                ${i.notes ? `<div class="report-quote">${esc(i.notes)}</div>` : ''}
                <div class="small muted">Source: ${esc(i.source)} · consent given</div>
                <div class="grid-2">
                  <label class="field"><span>Owner</span><input class="input" name="owner" value="${esc(i.owner)}" placeholder="Agent name"></label>
                  <label class="field"><span>Status</span><select class="input" name="status">${[['new', 'New'], ['handed-off', 'Logged in EVIA'], ['contacted', 'Contacted'], ['closed', 'Closed']].map(([v, l]) => `<option value="${v}" ${i.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
                </div>
                <label class="field"><span>Next action</span><input class="input" name="nextAction" value="${esc(i.nextAction)}" placeholder="e.g. Call Tue to book a consult"></label>
                <div><button class="btn sm secondary">Save</button></div>
              </form>`).join('') : '<p class="muted small">No requests yet.</p>'}
          </div>

          <div class="card">
            <h2>Invite members</h2>
            <p class="small muted" style="margin:6px 0 10px">Share this link with founding members, or print it as a QR code for the storefront window. Invitation code: <b>${Store.INVITE_CODE}</b></p>
            ${SANDBOX ? '<p class="small muted">In the beta this will be a personal link plus a printable QR code.</p>' : `<div class="invite-link"><input class="input" readonly value="${esc(inviteUrl)}" id="invite-url"><button class="btn sm" data-act="copy-invite">Copy</button></div>`}
          </div>
        </div>
      </div>`;
  }

  function viewHostEvent(id) {
    const e = id ? Store.event(id) : null;
    if (id && !e) return viewNotFound();
    const d = e || (() => {
      const s = new Date(); s.setDate(s.getDate() + ((6 - s.getDay() + 7) % 7 || 7)); s.setHours(9, 0, 0, 0);
      return { title: 'Walk & Coffee', type: 'walk', start: s.toISOString(), durationMin: 75, capacity: 20, location: 'Evolved Life Co. storefront', address: '225 McRae Drive, Leaside', description: '' };
    })();
    const regs = e ? Store.regsFor(e.id) : [];
    const conf = e ? Store.confirmed(e.id) : [];
    const wl = e ? Store.waitlist(e.id) : [];
    const gone = regs.filter((r) => r.status === 'cancelled' || r.status === 'removed');
    const started = e && Store.hasStarted(e);

    const person = (r, extra) => {
      const u = Store.user(r.userId);
      return `<div class="list-item">${avatar(u)}<div class="grow"><div class="name">${esc(u?.name)}</div><div class="small muted">${esc(u?.email)} · RSVP’d ${fmt.dayShort(r.createdAt)}</div></div>${extra}</div>`;
    };

    return `
      <a class="back" href="#/host">${icon('left', 16)} Host dashboard</a>
      <div class="page-head"><div><p class="eyebrow">${e ? 'Manage event' : 'New event'}</p><h1>${e ? esc(e.title) : 'Create an event'}</h1>
        ${e ? `<p class="muted">${fmt.dayLong(e.start)} · ${fmt.time(e.start)}${e.status === 'cancelled' ? ' · <b style="color:var(--danger)">Cancelled</b>' : ''}</p>` : ''}</div>
        ${e ? `<a class="btn secondary sm" href="#/event/${e.id}/chat">${icon('chat', 16)} Open chat</a>` : ''}
      </div>
      <div class="host-grid">
        <form class="card stack" data-form="event" data-id="${e ? e.id : ''}" novalidate>
          <h2>Details</h2>
          <label class="field"><span>Title</span><input class="input" id="ev-title" data-persist name="title" value="${esc(d.title)}" required></label>
          <div class="grid-2">
            <label class="field"><span>Type</span><select class="input" id="ev-type" data-persist name="type">${Object.entries(TYPES).map(([k, l]) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="field"><span>Starts</span><input class="input" id="ev-start" data-persist type="datetime-local" name="start" value="${toLocalInput(d.start)}"></label>
          </div>
          <div class="grid-2">
            <label class="field"><span>Length (minutes)</span><input class="input" id="ev-dur" data-persist type="number" min="15" step="15" name="durationMin" value="${d.durationMin}"></label>
            <label class="field"><span>Capacity</span><input class="input" id="ev-cap" data-persist type="number" min="1" name="capacity" value="${d.capacity}"></label>
          </div>
          <label class="field"><span>Location</span><input class="input" id="ev-loc" data-persist name="location" value="${esc(d.location)}"></label>
          <label class="field"><span>Address</span><input class="input" id="ev-addr" data-persist name="address" value="${esc(d.address)}"></label>
          <label class="field"><span>Description</span><textarea class="input" id="ev-desc" data-persist name="description" rows="4">${esc(d.description)}</textarea></label>
          <p class="small muted">Raising capacity confirms people from the waitlist straight away. Lowering it never bumps anyone already confirmed. Check the room’s safe capacity for storefront events.</p>
          <div class="row"><button class="btn">${e ? 'Save changes' : 'Publish event'}</button>${e ? '' : '<a class="btn ghost" href="#/host">Cancel</a>'}</div>
        </form>

        ${e ? `
        <div class="stack">
          <div class="card">
            <div class="section-head"><h2>Confirmed</h2><span class="small muted">${conf.length}/${e.capacity}</span></div>
            <div class="list">${conf.length ? conf.map((r) => person(r, started
              ? `<div class="seg" role="group" aria-label="Attendance"><button class="${r.attended === true ? 'on-yes' : ''}" data-act="attend" data-id="${r.id}" data-v="1">Came</button><button class="${r.attended === false ? 'on-no' : ''}" data-act="attend" data-id="${r.id}" data-v="0">No-show</button></div>`
              : `<button class="btn ghost sm" data-act="remove-reg" data-event="${e.id}" data-user="${r.userId}">Remove</button>`)).join('') : '<p class="muted small">No one yet.</p>'}</div>
          </div>
          <div class="card">
            <div class="section-head"><h2>Waitlist</h2><span class="small muted">First come, first served</span></div>
            <div class="list">${wl.length ? wl.map((r, i) => person(r, `<span class="pill wait">#${i + 1}</span>${started ? '' : `<button class="btn ghost sm" data-act="remove-reg" data-event="${e.id}" data-user="${r.userId}">Remove</button>`}`)).join('') : '<p class="muted small">Empty.</p>'}</div>
          </div>
          ${gone.length ? `<div class="card flat"><h3>Cancelled or removed (${gone.length})</h3><p class="small muted" style="margin-top:6px">${gone.map((r) => `${esc(Store.user(r.userId)?.name)} (${r.status})`).join(', ')}</p></div>` : ''}
          ${e.status !== 'cancelled' && !Store.isPast(e) ? `
          <div class="card flat" style="border-color:#D9B3AB">
            <h3>Cancel this event</h3>
            <p class="small muted" style="margin:6px 0 10px">Everyone confirmed or waitlisted is notified and the chat becomes read-only.</p>
            <button class="btn danger sm" data-act="cancel-event" data-id="${e.id}">Cancel event…</button>
          </div>` : ''}
        </div>` : `
        <div class="card flat">
          <h3>Tips for the pilot</h3>
          <ul class="small muted" style="padding-left:18px;margin:8px 0 0">
            <li>Keep the weekly Walk &amp; Coffee at the same time so it becomes a habit.</li>
            <li>Post a host update the morning of the event with the weather call.</li>
            <li>Record attendance afterwards. It feeds the repeat-visit numbers for the 90-day review.</li>
          </ul>
        </div>`}
      </div>`;
  }

  const viewNoAccess = () => `<div class="empty card flat"><h3>Hosts only</h3><p>This area is for event hosts.</p><a class="btn" style="margin-top:14px" href="#/events">Back to events</a></div>`;
  const viewNotConfigured = () => `
    <div class="center-screen">
      <div class="card" style="max-width:480px">
        <p class="eyebrow">Evolved Life Co.</p>
        <h2 style="margin:6px 0 8px">The live app isn’t connected yet</h2>
        <p class="muted">Add the Supabase project address and public key to <code>js/config.js</code> (see <code>SETUP.md</code>). Until then you can try the offline prototype.</p>
        <a class="btn" style="margin-top:16px" href="prototype/">Open the prototype</a>
      </div>
    </div>`;

  const viewSetPassword = () => `
    <div class="center-screen">
      <form class="card stack" data-form="set-password" style="max-width:420px;width:100%">
        <p class="eyebrow">Evolved Life Co.</p>
        <h2>Choose a new password</h2>
        <label class="field"><span>New password</span><input class="input" type="password" name="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters" required></label>
        <button class="btn block">Save password</button>
      </form>
    </div>`;

  const viewNotFound = () => `<div class="empty card flat"><h3>Page not found</h3><p>That page doesn’t exist or the event was removed.</p><a class="btn" style="margin-top:14px" href="#/events">Back to events</a></div>`;

  // ---------- .ics ----------
  function downloadIcs(e) {
    const f = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Evolved Life Co.//Members//EN', 'BEGIN:VEVENT',
      `UID:${e.id}@evolvedlife.example`, `DTSTAMP:${f(new Date().toISOString())}`, `DTSTART:${f(e.start)}`, `DTEND:${f(endOf(e))}`,
      `SUMMARY:${e.title} — Evolved Life Co.`, `LOCATION:${e.location}\\, ${e.address}`,
      `DESCRIPTION:${e.description.replace(/\n/g, '\\n').replace(/,/g, '\\,')}`, 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = e.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- prototype panel ----------
  function openProtoPanel() {
    const me = Store.me();
    const users = Store.state.users;
    openModal(`
      <p class="eyebrow">Prototype tools</p>
      <h2 style="margin:4px 0 6px">Switch person</h2>
      <p class="small muted">Walk through the app as different people. Tip: open a second browser tab and switch it to someone else. Chat and waitlist changes show up live in both tabs.</p>
      <div class="list" style="margin-top:10px;max-height:320px;overflow:auto">
        ${users.map((u) => `
          <button class="list-item" data-act="switch-user" data-id="${u.id}" style="border:0;border-bottom:1px solid var(--line);background:${me?.id === u.id ? 'var(--sand)' : 'none'};width:100%;text-align:left;cursor:pointer;padding:9px 6px">
            ${avatar(u)}<span class="grow"><span class="name">${esc(u.name)}</span><br><span class="small muted">${u.role === 'host' ? 'Host' : 'Member'}</span></span>${me?.id === u.id ? icon('check', 18) : ''}
          </button>`).join('')}
      </div>
      <div class="row" style="margin-top:16px">
        ${me ? '<button class="btn secondary sm" data-act="signout">Sign out</button>' : ''}
        <button class="btn danger sm" data-act="reset">Reset demo data</button>
        <span class="spacer"></span>
        <button class="btn sm" data-act="close-modal">Done</button>
      </div>`);
  }

  // ---------- interactions ----------
  const actions = {
    'close-modal': closeModal,
    'close-modal-bg': (el, ev) => { if (ev.target === el) closeModal(); },
    proto: openProtoPanel,
    nav: (el) => go(el.dataset.href),
    'auth-mode': (el) => { ui.authMode = el.dataset.mode; render(); },
    'switch-user': (el) => {
      closeModal();
      Store.signIn(el.dataset.id);
      const u = Store.me();
      toast(`Now viewing as ${u.name}`);
      if (u.role !== 'host' && location.hash.startsWith('#/host')) go('#/events');
    },
    signout: async () => { closeModal(); ui.authMode = 'signin'; ui.authNote = ''; await Store.signOut(); go('#/'); },
    reset: () => { closeModal(); Store.reset(); ui.selectedDay = null; ui.filter = 'all'; toast('Demo data reset'); },
    forgot: () => attempt(async () => {
      const email = document.getElementById('s-email')?.value || '';
      await Store.sendPasswordReset(email);
      ui.authNote = 'If that email has an account, a reset link is on its way. Open it on this device.';
      render();
    }),
    filter: (el) => { ui.filter = el.dataset.v; render(); },
    'pick-day': (el) => { ui.selectedDay = ui.selectedDay === el.dataset.day ? null : el.dataset.day; render(); },
    'clear-day': () => { ui.selectedDay = null; render(); },
    cal: (el) => { ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + Number(el.dataset.d), 1); render(); },
    rsvp: (el) => attempt(async () => {
      const status = await Store.register(el.dataset.id);
      toast(status === 'confirmed' ? 'You’re going! The event chat is now open.' : `You’re #${Store.waitlistPosition(el.dataset.id)} on the waitlist`);
    }),
    'cancel-rsvp': (el) => {
      const e = Store.event(el.dataset.id);
      const r = Store.myReg(e.id);
      confirmModal(r.status === 'waitlist' ? 'Leave the waitlist?' : 'Cancel your RSVP?',
        r.status === 'waitlist' ? 'You’ll lose your place in line.' : 'Your spot goes to the next person on the waitlist, and you’ll lose access to the event chat.',
        r.status === 'waitlist' ? 'Leave waitlist' : 'Cancel RSVP',
        () => attempt(async () => {
          const promoted = await Store.cancelRegistration(e.id);
          toast(promoted.length ? `Cancelled. ${promoted[0]} got your spot.` : 'Cancelled');
        }));
    },
    'remove-reg': (el) => {
      const u = Store.user(el.dataset.user);
      confirmModal(`Remove ${u.name}?`, 'They’ll be notified. If they were confirmed, the next person on the waitlist is promoted.', 'Remove',
        () => attempt(async () => {
          const promoted = await Store.cancelRegistration(el.dataset.event, el.dataset.user);
          toast(promoted.length ? `Removed. ${promoted[0]} promoted from the waitlist.` : 'Removed');
        }));
    },
    attend: (el) => attempt(async () => Store.setAttendance(el.dataset.id, el.dataset.v === '1')),
    'cancel-event': (el) => {
      openModal(`
        <form data-form="cancel-event" data-id="${el.dataset.id}" class="stack">
          <h2>Cancel this event?</h2>
          <p class="small muted">Everyone confirmed or waitlisted will be notified. This can’t be undone.</p>
          <label class="field"><span>Reason (shared with members)</span><input class="input" name="reason" placeholder="e.g. Freezing rain. See you next Saturday!"></label>
          <div class="row"><button class="btn danger">Cancel event</button><button type="button" class="btn ghost" data-act="close-modal">Keep it</button></div>
        </form>`);
    },
    'hide-msg': (el) => attempt(async () => { await Store.setMessageHidden(el.dataset.id, el.dataset.v === '1'); toast(el.dataset.v === '1' ? 'Message hidden from members' : 'Message visible again'); }),
    'report-msg': (el) => {
      openModal(`
        <form data-form="report" data-id="${el.dataset.id}" class="stack">
          <h2>Report this message</h2>
          <p class="small muted">A host will review it. The person won’t see who reported it.</p>
          ${['Unkind or harassing', 'Spam', 'Selling / promotion', 'Off-topic', 'Something else'].map((r, i) => `<label class="check"><input type="radio" name="reason" value="${r}" ${i === 0 ? 'checked' : ''}> <span>${r}</span></label>`).join('')}
          <div class="row"><button class="btn">Send report</button><button type="button" class="btn ghost" data-act="close-modal">Cancel</button></div>
        </form>`);
    },
    resolve: (el) => attempt(async () => { await Store.resolveReport(el.dataset.id, el.dataset.v); toast(el.dataset.v === 'hidden' ? 'Message hidden and report closed' : 'Report closed, message kept'); }),
    ics: (el) => downloadIcs(Store.event(el.dataset.id)),
    'copy-invite': () => {
      const input = document.getElementById('invite-url');
      (navigator.clipboard ? navigator.clipboard.writeText(input.value) : Promise.reject())
        .then(() => toast('Invitation link copied'))
        .catch(() => { input.select(); document.execCommand('copy'); toast('Invitation link copied'); });
    },
  };

  function confirmModal(title, body, cta, onYes) {
    openModal(`
      <h2>${esc(title)}</h2>
      <p class="muted" style="margin:8px 0 18px">${esc(body)}</p>
      <div class="row"><button class="btn danger" data-act="confirm-yes">${esc(cta)}</button><button class="btn ghost" data-act="close-modal">Never mind</button></div>`);
    actions['confirm-yes'] = () => { closeModal(); onYes(); };
  }

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const fn = actions[el.dataset.act];
    if (!fn) return;
    if (el.tagName === 'A' || el.tagName === 'BUTTON') ev.preventDefault();
    fn(el, ev);
  });

  const forms = {
    async create(f, data) {
      const err = f.querySelector('#c-err');
      if (!data.get('agree')) { err.textContent = 'Please agree to the community guidelines to join.'; return; }
      if (busy) return;
      busy = true;
      err.textContent = '';
      try {
        const res = await Store.createAccount({ name: data.get('name'), email: data.get('email'), password: data.get('password'), code: data.get('code') });
        if (res && res.needsConfirmation) {
          ui.authMode = 'signin';
          ui.authNote = 'Almost there. We emailed you a link to confirm your address. Open it, then sign in here.';
          render();
        } else {
          go('#/events');
          toast(`Welcome to the club, ${String(data.get('name')).trim().split(' ')[0]}!`);
        }
      } catch (e) { err.textContent = e.message; } finally { busy = false; }
    },
    async signin(f, data) {
      const err = f.querySelector('#s-err');
      if (busy) return;
      busy = true;
      err.textContent = '';
      try {
        if (LIVE) await Store.signInWithPassword(data.get('email'), data.get('password'));
        else Store.signInWithEmail(data.get('email'));
        ui.authNote = '';
        go('#/events');
        const u = Store.me();
        if (u) toast(`Welcome back, ${u.name.split(' ')[0]}`);
      } catch (e) { err.textContent = e.message; } finally { busy = false; }
    },
    'set-password'(f, data) {
      attempt(async () => { await Store.setNewPassword(data.get('password')); toast('Password updated'); go('#/events'); });
    },
    chat(f, data) {
      const ta = f.querySelector('textarea');
      const text = data.get('text') || '';
      if (!text.trim()) return;
      const asUpdate = !!document.getElementById('as-update')?.checked;
      ta.value = '';
      const box = document.getElementById('as-update');
      if (box) box.checked = false;
      attempt(async () => {
        try { await Store.postMessage(f.dataset.id, text, asUpdate); } catch (e) {
          const t = document.getElementById('chat-input');
          if (t && !t.value) t.value = text; // give the text back if sending failed
          throw e;
        }
      });
      document.getElementById('chat-input')?.focus();
    },
    profile(f, data) {
      attempt(async () => {
        await Store.updateProfile({ name: data.get('name'), prefs: { email: !!data.get('email'), reminders: !!data.get('reminders'), sms: !!data.get('sms'), chatDigest: !!data.get('chatDigest') } });
        toast('Saved');
      });
    },
    realtor(f, data) {
      attempt(async () => {
        await Store.submitInquiry({ interest: data.get('interest'), timeline: data.get('timeline'), contactMethod: data.get('contactMethod'), contact: data.get('contact'), notes: data.get('notes'), consent: !!data.get('consent') });
        ui.inquirySent = true;
        render();
      });
    },
    inquiry(f, data) {
      attempt(async () => { await Store.updateInquiry(f.dataset.id, { owner: data.get('owner'), status: data.get('status'), nextAction: data.get('nextAction') }); toast('Request updated'); });
    },
    event(f, data) {
      attempt(async () => {
        const isNew = !f.dataset.id;
        const e = await Store.saveEvent({
          id: f.dataset.id || null, title: data.get('title'), type: data.get('type'), start: data.get('start'),
          durationMin: data.get('durationMin'), capacity: data.get('capacity'), location: data.get('location'),
          address: data.get('address'), description: data.get('description'),
        });
        toast(isNew ? 'Event published' : 'Changes saved');
        if (isNew) go(`#/host/event/${e.id}`);
      });
    },
    'cancel-event'(f, data) {
      closeModal();
      attempt(async () => { await Store.cancelEvent(f.dataset.id, data.get('reason').trim()); toast('Event cancelled and members notified'); });
    },
    report(f, data) {
      closeModal();
      attempt(async () => { await Store.reportMessage(f.dataset.id, data.get('reason')); toast('Thanks. A host will take a look.'); });
    },
  };

  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-form]');
    if (!f) return;
    ev.preventDefault();
    forms[f.dataset.form]?.(f, new FormData(f));
  });

  // Enter sends chat, Shift+Enter adds a new line
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && $modal.innerHTML) closeModal();
    if (ev.target.id === 'chat-input' && ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      ev.target.form.requestSubmit();
    }
  });

  Store.subscribe(render);
  window.addEventListener('hashchange', () => { currentRoute = location.hash || '#/'; render(); });
  // In-app links use href="#/…": route them in memory so they work even where the hash can't change.
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    if (!a || ev.defaultPrevented || a.dataset.act) return;
    ev.preventDefault();
    go(a.getAttribute('href'));
  });
  render();
})();
