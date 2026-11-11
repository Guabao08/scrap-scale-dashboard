-- Apply once to a fresh Supabase database using the SQL Editor.
-- The scale firmware sends only event_id, scale_id, and weight_lb.
begin;

create table public.scales (
  scale_id text primary key,
  name text not null check (length(btrim(name)) > 0),
  enabled boolean not null default true
);

create table public.weigh_ins (
  event_id text primary key
    check (event_id ~ '^[0-9a-f]{32}$'),
  scale_id text not null references public.scales (scale_id),
  -- This transport sanity limit is not the scale's physical capacity or abuse protection.
  -- PostgreSQL orders numeric NaN above finite numbers, so the upper bound also rejects NaN.
  weight_lb numeric not null
    check (weight_lb > 0 and weight_lb <= 10000),
  received_at timestamptz not null,
  business_date date not null,
  status text not null default 'recorded'
    check (status in ('recorded', 'voided')),
  voided_at timestamptz,
  -- Keep the actor UUID even if the corresponding Auth account is later removed.
  voided_by uuid,
  void_reason text,
  constraint weigh_ins_void_audit_check check (
    (status = 'recorded' and voided_at is null and voided_by is null and void_reason is null)
    or
    (status = 'voided' and voided_at is not null and voided_by is not null
      and void_reason is not null and length(btrim(void_reason)) > 0)
  )
);

create index weigh_ins_business_date_received_at_idx
  on public.weigh_ins (business_date desc, received_at desc, event_id);
create index weigh_ins_scale_business_date_idx
  on public.weigh_ins (scale_id, business_date desc);

-- SECURITY DEFINER is required: anon must not receive SELECT access to scales.
create function public.prepare_weigh_in()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.scales
    where scale_id = new.scale_id and enabled
  ) then
    raise exception 'Scale is unknown or disabled' using errcode = '23514';
  end if;

  new.received_at := statement_timestamp();
  new.business_date := (new.received_at at time zone 'America/New_York')::date;
  new.status := 'recorded';
  new.voided_at := null;
  new.voided_by := null;
  new.void_reason := null;
  return new;
end;
$$;

revoke all on function public.prepare_weigh_in() from public, anon, authenticated;

create trigger prepare_weigh_in_before_insert
before insert on public.weigh_ins
for each row execute function public.prepare_weigh_in();

alter table public.scales enable row level security;
alter table public.weigh_ins enable row level security;

-- Supabase projects can have permissive default grants; replace them explicitly.
revoke all on table public.scales from public, anon, authenticated;
revoke all on table public.weigh_ins from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on table public.scales, public.weigh_ins to authenticated;
grant insert (event_id, scale_id, weight_lb) on public.weigh_ins to anon;
-- Administrative maintenance uses the SQL Editor or a trusted backend, never a browser/device key.
grant all on table public.scales, public.weigh_ins to service_role;

create policy scales_staff_read on public.scales
for select to authenticated using (true);
create policy weigh_ins_staff_read on public.weigh_ins
for select to authenticated using (true);
-- The trigger enforces enabled scale membership; constraints validate all payload values.
create policy weigh_ins_anonymous_insert on public.weigh_ins
for insert to anon with check (true);

create function public.void_weigh_in(p_event_id text, p_reason text)
returns public.weigh_ins
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  result public.weigh_ins;
begin
  if auth.role() is distinct from 'authenticated' or actor is null then
    raise exception 'Staff sign-in is required' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A void reason is required' using errcode = '22023';
  end if;

  select * into result
  from public.weigh_ins
  where event_id = p_event_id
  for update;

  if not found then
    raise exception 'Weigh-in was not found' using errcode = 'P0002';
  end if;

  -- Row locking makes concurrent/repeated void calls preserve the first audit record.
  if result.status = 'recorded' then
    update public.weigh_ins
    set status = 'voided',
        voided_at = clock_timestamp(),
        voided_by = actor,
        void_reason = btrim(p_reason)
    where event_id = p_event_id
    returning * into result;
  end if;

  return result;
end;
$$;

revoke all on function public.void_weigh_in(text, text) from public, anon, authenticated;
grant execute on function public.void_weigh_in(text, text) to authenticated;

insert into public.scales (scale_id, name, enabled)
values ('lara-scale-01', 'Lara Scale 01', true);

commit;
