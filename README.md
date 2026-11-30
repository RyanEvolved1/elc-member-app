# Evolved Life Co. — Member App

Member app for the Leaside pilot described in *Evolved Life Co. — Leaside Pilot and App Plan* (slides 9–11).

| | Address | Data |
|---|---|---|
| **Live app** (private beta) | https://ryanevolved1.github.io/elc-member-app/ | Shared, real accounts (Supabase) |
| **Prototype** (demo) | https://ryanevolved1.github.io/elc-member-app/prototype/ | Sample data, stays in each browser |

Invitation link for testers: https://ryanevolved1.github.io/elc-member-app/#/join/LEASIDE

First-time setup of the live app: see **[SETUP.md](SETUP.md)**.

## What's in it

| Deck feature | Where |
|---|---|
| Invitation and sign-in | Welcome screen, `#/join/CODE`, create account / sign in / password reset |
| Event calendar | Events: list by day, type filters, month calendar, capacity bars |
| RSVP, cancel, waitlist | Event page. Full events offer the waitlist; cancelling promotes the next person automatically |
| Private event chat | Event page → Event chat. Confirmed attendees and hosts only; live updates; members can report messages |
| Host controls | Host tab: create/edit/cancel events, remove people, record attendance, review reports, post host updates |
| Optional realtor inquiry + EVIA handoff | Profile → Talk to a Realtor; Host → Realtor requests (owner, status, next action) |
| Pilot metrics | Host dashboard: members, RSVPs, waitlists, repeat-attendee rate |

Also: in-app notifications, notification preferences, add-to-calendar (.ics), community guidelines.

## How it's built

No build step: plain HTML, CSS and JavaScript, hosted on GitHub Pages (pushing to `main` updates the site in about a minute).

- `js/app.js`: all screens. It works with either data layer.
- `js/store-supabase.js`: live data layer (`index.html`). Reads are kept current with Supabase Realtime.
- `js/store.js`: offline prototype data layer (`prototype/index.html`).
- `js/config.js`: Supabase project address and public key.
- `supabase/schema.sql`: tables, security rules, waitlist logic. All rules are enforced in the database.

## Tests

```bash
node tools/test-store.js                      # prototype logic
PGLITE_DIR=<dir with @electric-sql/pglite> node tools/test-db.mjs   # database rules on real Postgres (PGlite)
node tools/serve.js                           # local server at http://127.0.0.1:5173
```

## Waitlist policy

1. First come, first served.
2. The next person is confirmed automatically when a spot opens, and is notified in the app.
3. RSVPs and cancellations close when the event starts.
4. Raising capacity promotes people from the waitlist; lowering it never bumps confirmed members.

## Not done yet

- Notifications are in-app only; email/SMS delivery needs an email provider.
- A printable QR code for the invitation link.
- Record-retention periods (slide 11) and the EVIA integration (manual handoff for now).
