# ImpactDrive Deployment

ImpactDrive can run publicly without relying on your laptop or an internal company server by using:

- A public Node host such as Render, Railway, Fly.io, or similar.
- Supabase for shared records.

## 1. Create the Supabase table

Create a Supabase project, open the SQL editor, and run:

```sql
create table if not exists impactdrive_records (
  id bigint generated always as identity primary key,
  external_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table impactdrive_records enable row level security;

create policy "ImpactDrive read"
on impactdrive_records
for select
using (true);

create policy "ImpactDrive insert"
on impactdrive_records
for insert
with check (true);

create policy "ImpactDrive delete"
on impactdrive_records
for delete
using (true);
```

## 2. Deploy the app

Deploy this folder as a Node web service.

Use:

```bash
npm start
```

Set these environment variables in the hosting provider:

```text
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
SUPABASE_TABLE=impactdrive_records
```

Use the service role key only as a private hosting environment variable. Do not paste it into browser code or share it in chat.

The public app URL will be:

```text
https://your-host-url/ImpactDrive.html
```

## Notes

- If Supabase variables are missing, ImpactDrive falls back to `impactdrive-data.json`, which is only suitable for local testing.
- Anyone with the public URL can currently read and edit records through the app. Add authentication before using this for sensitive operational data.
