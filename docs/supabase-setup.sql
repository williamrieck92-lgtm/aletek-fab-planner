-- Aletek Fab Week Planner – team sync. Run once in Supabase: SQL Editor → New query → paste → Run.
-- Safe to run again. Its own tables (fab_plan_state, fab_plan_history); it doesn't touch the Compliance,
-- NCM (ncr_sync_state) or QA Inspection (qa_records) objects in the same project.
--
-- fab_plan_state holds two rows:
--   'main'     the team's plan: jobs, WIP, booked hours, completed log, settings (one JSON document)
--   'products' the product list (part code -> product group) from Products.xlsx
-- Every signed-in login can read and write them; nobody can delete them; anonymous visitors get nothing.
-- Each device merges its changes into 'main' record by record and saves only if nobody saved in between
-- (rev must match), so changes made on two devices at once are both kept.

create table if not exists public.fab_plan_state (
  id         text primary key,
  data       jsonb not null,
  rev        integer not null default 0,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

-- Safety net: a copy of the team's plan at most once an hour, kept 90 days.
-- To roll back: pick a copy from fab_plan_history and paste its data into fab_plan_state (row 'main').
create table if not exists public.fab_plan_history (
  id         bigint generated always as identity primary key,
  saved_at   timestamptz not null default now(),
  saved_by   uuid,
  rev        integer,
  data       jsonb not null
);
create index if not exists fab_plan_history_saved_at_idx on public.fab_plan_history (saved_at);

create or replace function public.fab_plan_state_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' and old.id = 'main'
     and not exists (select 1 from public.fab_plan_history where saved_at > now() - interval '1 hour') then
    insert into public.fab_plan_history (saved_by, rev, data) values (old.updated_by, old.rev, old.data);
    delete from public.fab_plan_history where saved_at < now() - interval '90 days';
  end if;
  return new;
end $$;
drop trigger if exists fab_plan_state_touch on public.fab_plan_state;
create trigger fab_plan_state_touch before insert or update on public.fab_plan_state for each row execute function public.fab_plan_state_touch();

alter table public.fab_plan_state enable row level security;
alter table public.fab_plan_history enable row level security;
revoke all on public.fab_plan_state from anon;
revoke all on public.fab_plan_history from anon, authenticated;
grant select, insert, update on public.fab_plan_state to authenticated;

drop policy if exists "fab_plan_state read"   on public.fab_plan_state;
drop policy if exists "fab_plan_state insert" on public.fab_plan_state;
drop policy if exists "fab_plan_state update" on public.fab_plan_state;
create policy "fab_plan_state read"   on public.fab_plan_state for select to authenticated using (true);
create policy "fab_plan_state insert" on public.fab_plan_state for insert to authenticated with check (id in ('main', 'products'));
create policy "fab_plan_state update" on public.fab_plan_state for update to authenticated using (true) with check (id in ('main', 'products'));

-- Logins: Authentication → Users → Add user (email + password, tick "Auto confirm"). One shared workshop login
-- for the iPads plus your own login on PC works well. Every login in this Supabase project (including QA and
-- NCM logins) can open the planner; to limit it, see "Only some logins" in README.md.
