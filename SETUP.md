# Setting up the live app (about 10 minutes)

The live app at https://ryanevolved1.github.io/elc-member-app/ needs a free Supabase project for accounts, shared events, RSVPs and chat. Until it's connected, the site shows a "not connected yet" screen with a link to the offline prototype.

## 1. Create the Supabase project

1. Go to https://supabase.com and sign up (free plan is fine).
2. **New project**. Name: `elc-member-app`. Region: **Canada (Central)**. Set a database password and keep it somewhere safe (the app doesn't need it).
3. Wait a minute or two for the project to finish setting up.

## 2. Create the database

1. In the project: **SQL Editor → New query**.
2. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. You should see "Success. No rows returned".

This creates the tables, the security rules, the waitlist logic and four starter events. It's safe to run again later.

## 3. Sign-in settings

1. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email" while you test. Supabase's built-in email only sends a few messages an hour, so with confirmation on, testers get stuck waiting. (Before a wider launch, connect your own email service under **Authentication → Emails → SMTP** and turn it back on.)
2. **Authentication → URL Configuration**:
   - Site URL: `https://ryanevolved1.github.io/elc-member-app/`
   - Redirect URLs: add `https://ryanevolved1.github.io/elc-member-app/` (needed for password-reset links).

## 4. Connect the app

**Project Settings → API keys** (or the **Connect** button). Copy:

- the **Project URL** (`https://xxxx.supabase.co`)
- the **anon / publishable** key

Put them in [`js/config.js`](js/config.js) and push, or send them to Claude to do it. These two values are meant to be public. **Never** share or commit the `service_role` / secret key.

## 5. Make yourself a host

1. Open the site and create your account (invitation code `LEASIDE`).
2. In **SQL Editor**, run (with your email):

```sql
update public.profiles set role = 'host'
  where id = (select id from auth.users where email = 'you@example.com');
update public.events set host_id = (select id from auth.users where email = 'you@example.com')
  where host_id is null;
```

3. Refresh the app. You now see the **Host** tab.

## Running the pilot

- **Invite testers:** share `https://ryanevolved1.github.io/elc-member-app/#/join/LEASIDE`. Anyone with the code can join, so change it if it leaks:
  `update public.app_config set invite_code = 'NEWCODE';`
- **Add another host:** run the step 5 query with their email.
- **Remove someone:** Supabase → **Authentication → Users** → delete the user. Their RSVPs and messages are removed with them.
- **Staying awake:** free Supabase projects pause after about a week without traffic. `.github/workflows/keep-alive.yml` pings the database every 2 days to prevent that (repo → **Actions** → "Keep Supabase awake" to run it by hand or switch it off). GitHub stops scheduled jobs in repos with no commits for 60 days; it emails you, and one click re-enables it. If the project ever does pause, **Restore project** in the dashboard brings it back with all data.
- **Data:** every table is viewable in **Table Editor**. Export CSVs from there for the 90-day review.

## What's enforced by the database

The browser can't get around these. They're checked by [`tools/test-db.mjs`](tools/test-db.mjs).

- An account can only be created with the invitation code.
- Only confirmed attendees and hosts can read or post in an event's chat; hidden messages disappear for members.
- Capacity can't be exceeded; the waitlist is first come, first served, and promotion happens automatically.
- Only hosts can create, edit or cancel events, remove people, record attendance, read reports and see realtor requests.
- Members can't see other members' email addresses, or change their own role.
