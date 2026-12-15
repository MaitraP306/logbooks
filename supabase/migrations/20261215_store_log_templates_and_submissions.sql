-- Store-scoped dynamic log templates and submissions.
-- Run after the existing Logbooks migrations.

alter table public.task_types
  add column if not exists store_id uuid references public.stores(id),
  add column if not exists log_template_id text,
  add column if not exists schema_fields jsonb not null default '[]'::jsonb,
  add column if not exists prompt text;

create index if not exists task_types_store_active_idx
  on public.task_types(store_id, active);

create table if not exists public.custom_log_submissions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  task_type_id uuid not null references public.task_types(id),
  completion_date date not null,
  completed_by_name text not null,
  notes text,
  responses jsonb not null default '{}'::jsonb,
  schema_snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(store_id, task_type_id, completion_date)
);

create index if not exists custom_log_submissions_date_idx
  on public.custom_log_submissions(completion_date desc, store_id);

alter table public.custom_log_submissions enable row level security;
grant select, insert, update, delete on public.custom_log_submissions to authenticated;
grant select, insert on public.custom_log_submissions to anon;

drop policy if exists "authenticated admin access" on public.custom_log_submissions;
create policy "authenticated admin access"
  on public.custom_log_submissions for all to authenticated
  using (true) with check (true);

drop policy if exists "public can read custom log submissions" on public.custom_log_submissions;
create policy "public can read custom log submissions"
  on public.custom_log_submissions for select to anon using (true);

drop policy if exists "public can create custom log submissions" on public.custom_log_submissions;
create policy "public can create custom log submissions"
  on public.custom_log_submissions for insert to anon with check (true);

-- Employee-facing clients need to read reusable schemas and published log templates.
drop policy if exists "public can read logbook templates" on public.app_settings;
create policy "public can read logbook templates"
  on public.app_settings for select to anon
  using (key in ('schema_templates', 'store_log_templates'));

-- Employee-facing clients need read access to store-scoped task definitions.
grant select on public.task_types to anon;
drop policy if exists "public can read active task types" on public.task_types;
create policy "public can read active task types"
  on public.task_types for select to anon using (active = true);

-- Existing checklist/temperature workflows remain backed by their original tables.
