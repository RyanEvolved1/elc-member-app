# Evolved Life Co. — Member App (Prototype)

Clickable prototype of the Leaside pilot member app described in *Evolved Life Co. — Leaside Pilot and App Plan* (slide 9, step 02 "Review a prototype").

**Live site:** https://ryanevolved1.github.io/elc-member-app/ (GitHub Pages; pushing to `main` updates it in about a minute).
Invitation link: https://ryanevolved1.github.io/elc-member-app/#/join/LEASIDE

## Run it

No install or build. Either:

- Double-click `index.html`, or
- Serve the folder (better for phones on the same Wi-Fi), e.g. `npx serve .` and open the URL it prints.

Invitation link: `index.html#/join/LEASIDE` (invitation code `LEASIDE`).

## What's in it

| Deck feature | Where |
|---|---|
| Invitation and sign-in | Welcome screen, `#/join/LEASIDE`, create account / sign in |
| Event calendar | Events: list by day, type filters, month calendar, capacity bars |
| RSVP, cancel, waitlist | Event page. Full events offer the waitlist; cancelling promotes the next person automatically |
| Private event chat | Event page → Event chat. Confirmed attendees and hosts only; members can report messages |
| Host controls | Host tab: create/edit/cancel events, remove people, record attendance, review reports, post host updates |
| Optional realtor inquiry + EVIA handoff | Profile → Talk to a Realtor; Host → Realtor requests (owner, status, next action) |
| Pilot metrics | Host dashboard: members, RSVPs, waitlists, repeat-attendee rate |

Also included: notifications, notification preferences, add-to-calendar (.ics), and community guidelines.

## Demo tips

- The **PROTOTYPE** button switches between people (Alex = member, Jordan = host) and resets the demo data.
- Open two tabs and set each to a different person. Chat messages and waitlist changes sync live between them.
- Data is saved in the browser (localStorage), so each device has its own copy.

## Waitlist policy (agree on this before the beta)

1. First come, first served.
2. The next person is confirmed automatically when a spot opens, and is notified.
3. RSVPs and cancellations close when the event starts.
4. Raising capacity promotes people from the waitlist; lowering it never bumps confirmed members.

## Path to the private beta (step 03)

- `js/store.js` is the only data layer. Swap localStorage for a real database (e.g. Supabase/Postgres) behind the same functions.
- Every rule marked `SERVER RULE` (chat access, host-only actions, waitlist promotion) must move to the server or to row-level security.
- Replace prototype sign-in with email magic links; generate a printable QR code for the invite link.
- Real email/SMS delivery for notifications; set the record-retention periods (slide 11).
