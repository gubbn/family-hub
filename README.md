# Family Hub

A family-friendly PWA for routines, chores, meals, planning and boredom
busters. Adults sign in by secure email link. Children use profiles inside
their household and do not need email accounts.

## Local setup

1. Copy `.env.example` to `.env.local`.
2. In Supabase, open **Project Settings → API** and copy the project URL and
   publishable/anon key into `.env.local`.
3. Run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Never put the Supabase service-role key in this app. The public key is safe to
ship only because access is protected by authentication and Row Level Security.

## Supabase authentication

In **Supabase → Authentication → URL Configuration**:

- Set the Site URL to the production Vercel address.
- Add `http://localhost:3000/**` for local development.
- Add the production Vercel address and any preview-address pattern you intend
  to use as redirect URLs.

Email magic-link sign-in must remain enabled.

The database migrations are in `supabase/migrations`. Existing data is migrated
into one household and can be claimed once by its owner. New customers create a
new household during first sign-in.

## Docker

The browser Supabase values are compiled into the Next.js build:

```powershell
docker build `
  --build-arg NEXT_PUBLIC_SUPABASE_URL=$env:NEXT_PUBLIC_SUPABASE_URL `
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=$env:NEXT_PUBLIC_SUPABASE_ANON_KEY `
  -t family-hub .

docker run --rm -p 3021:3021 --env-file .env.local family-hub
```

Open the Docker version at [http://localhost:3021](http://localhost:3021).

Rebuild the image whenever application code or either build argument changes.

## Verification

```bash
npm run check
```

This runs linting, TypeScript checks, and the production build. GitHub Actions
runs the same checks on pushes and pull requests.

## Calendar and reminders

In **Parent Zone → Our Week**, add a **One-off appointment** for any date. It
appears in Our Day and in reminders for that date. Use the same date to edit,
move, or remove the appointment.

In **Parent Zone → Our Week**, import an iCalendar (`.ics`) export of up to 2 MB.
Our Day shows dated events from the export alongside manually entered weekly events.
An optional calendar name prefixes imported event titles in Our Day and push reminders.
Use **Save calendar name** to name or rename an existing import.
Upload a fresh export to replace the shared import when the source calendar changes.

Use **Sync a personal calendar** to connect a Google Calendar, Outlook, or iCloud
iCalendar subscription link. Each signed-in parent can connect one feed. Family
Hub refreshes it about every 15 minutes and shows the events in the shared Day and
Week views and reminders. **Sync now** refreshes it on demand. The connection is
read-only, and a failed refresh keeps the last successful snapshot.

Each device can opt into one daily reminder in **Parent Zone → Our Week**. Choose
Today, Tomorrow, or This week. The weekly reminder covers today through Sunday.
Reminders use the device time zone saved with the reminder. On iPhone and iPad,
add Family Hub to the Home Screen and open it from there to enable push.

For a new deployment, apply the calendar migration and deploy the
`calendar-reminders` Supabase Edge Function. Generate a VAPID key pair and a
32-byte URL-safe random dispatch token. In Supabase Vault, add the following secrets.

| Vault secret | Value |
| --- | --- |
| `family_hub_vapid_private_key` | Private VAPID key |
| `family_hub_calendar_dispatch_token` | Base64url dispatch token without padding |
| `family_hub_calendar_worker_url` | `https://<project-ref>.supabase.co/functions/v1/calendar-reminders` |

Set the matching public VAPID key in `public.calendar_push_settings` and schedule
the dispatcher from the Supabase SQL editor. Keep the key pair stable so existing
browser subscriptions continue to work.

```sql
insert into public.calendar_push_settings (public_key) values ('<public-vapid-key>');

select cron.schedule(
  'family-hub-calendar-reminders', '*/15 * * * *',
  'select private.queue_calendar_reminders()'
);
```

For live calendar sync, also deploy the `calendar-sync` Edge Function and add
`family_hub_calendar_sync_worker_url` to Vault with the value
`https://<project-ref>.supabase.co/functions/v1/calendar-sync`. The worker uses
the same dispatch token as reminders. Schedule it after the sync migration.

```sql
select cron.schedule(
  'family-hub-calendar-sync', '*/15 * * * *',
  'select private.queue_calendar_sync()'
);
```

## Family profiles

In **Parent Zone → Family**, pause a profile to hide it from active lists, or
resume it to pick up where it left off. Removing a profile hides it and keeps
past activity. Manage adult sign-in access separately in **Parent Zone → Access**.

## Vercel

Connect the GitHub repository in Vercel, then add these variables under
**Project Settings → Environment Variables** for Production and Preview:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

To receive an email whenever a family submits a support request, also add:

- `BREVO_API_KEY`
- `BREVO_SENDER_EMAIL` (a sender verified in Brevo)
- `BREVO_SENDER_NAME` (optional; defaults to `Family Hub`)
- `SUPPORT_NOTIFICATION_EMAIL` (the inbox that should receive requests)

Deploy the `main` branch after the Supabase redirect URLs include the final
Vercel domain.
