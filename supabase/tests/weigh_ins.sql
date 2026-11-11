-- Run after the migration as the database owner in a fresh, non-production database.
-- No test data or helper functions survive this transaction.
begin;

create schema weigh_in_test;
grant usage on schema weigh_in_test to anon, authenticated;

create function weigh_in_test.assert_true(ok boolean, message text)
returns void
language plpgsql
set search_path = public
as $$
begin
  if ok is distinct from true then
    raise exception 'Assertion failed: %', message;
  end if;
end;
$$;

create function weigh_in_test.expect_error(sql_text text, expected_state text)
returns void
language plpgsql
set search_path = public
as $$
declare
  actual_state text;
begin
  begin
    execute sql_text;
  exception when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    if actual_state <> expected_state then
      raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, sql_text;
    end if;
    return;
  end;
  raise exception 'Expected SQLSTATE %, but statement succeeded: %', expected_state, sql_text;
end;
$$;

revoke all on function weigh_in_test.assert_true(boolean, text) from public;
revoke all on function weigh_in_test.expect_error(text, text) from public;
grant execute on function weigh_in_test.assert_true(boolean, text),
  weigh_in_test.expect_error(text, text) to anon, authenticated;

select weigh_in_test.assert_true(
  exists (select 1 from public.scales where scale_id = 'lara-scale-01' and enabled),
  'firmware scale is seeded and enabled'
);
select weigh_in_test.assert_true(
  not has_table_privilege('anon', 'public.weigh_ins', 'SELECT')
  and not has_table_privilege('anon', 'public.scales', 'SELECT')
  and not has_table_privilege('anon', 'public.weigh_ins', 'INSERT')
  and has_column_privilege('anon', 'public.weigh_ins', 'event_id', 'INSERT')
  and has_column_privilege('anon', 'public.weigh_ins', 'scale_id', 'INSERT')
  and has_column_privilege('anon', 'public.weigh_ins', 'weight_lb', 'INSERT'),
  'anon receives only payload column INSERT grants, not table INSERT or SELECT'
);
select weigh_in_test.assert_true(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'weigh_ins'
      and column_name not in ('event_id', 'scale_id', 'weight_lb')
      and has_column_privilege('anon', 'public.weigh_ins', column_name, 'INSERT')
  ),
  'anon cannot insert any server-owned column'
);
select weigh_in_test.assert_true(
  not has_function_privilege('anon', 'public.prepare_weigh_in()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.prepare_weigh_in()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.void_weigh_in(text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.void_weigh_in(text,text)', 'EXECUTE'),
  'function grants are scoped'
);

insert into public.scales (scale_id, name, enabled) values
  ('sql-test-enabled', 'SQL Test Enabled', true),
  ('sql-test-disabled', 'SQL Test Disabled', false);

-- A connection's timezone must not control business_date.
set local timezone to 'Pacific/Auckland';
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

insert into public.weigh_ins (event_id, scale_id, weight_lb)
values ('11111111111111111111111111111111', 'lara-scale-01', 32.125);

select weigh_in_test.expect_error(
  $$select * from public.weigh_ins$$, '42501'
);
select weigh_in_test.expect_error(
  $$select * from public.scales$$, '42501'
);
select weigh_in_test.expect_error(
  $$insert into public.weigh_ins (event_id, scale_id, weight_lb)
    values ('11111111111111111111111111111111', 'lara-scale-01', 32.125)$$,
  '23505'
);
select weigh_in_test.expect_error(
  $$insert into public.weigh_ins (event_id, scale_id, weight_lb)
    values ('11111111111111111111111111111111', 'lara-scale-01', 99)$$,
  '23505'
);

-- Every server-owned column is denied, even when the proposed value looks valid.
do $$
declare
  column_name text;
  proposed_value text;
begin
  for column_name, proposed_value in
    select * from (values
      ('received_at', '''2000-01-01T00:00:00Z'''),
      ('business_date', '''2000-01-01'''),
      ('status', '''recorded'''),
      ('voided_at', 'null'),
      ('voided_by', 'null'),
      ('void_reason', 'null')
    ) as fields(name, value)
  loop
    perform weigh_in_test.expect_error(format(
      'insert into public.weigh_ins (event_id, scale_id, weight_lb, %I) values (%L, %L, 1, %s)',
      column_name, '22222222222222222222222222222222', 'lara-scale-01', proposed_value
    ), '42501');
  end loop;
end;
$$;

select weigh_in_test.expect_error(
  $$insert into public.weigh_ins (event_id, scale_id, weight_lb)
    values ('22222222222222222222222222222222', 'sql-test-disabled', 1)$$,
  '23514'
);
select weigh_in_test.expect_error(
  $$insert into public.weigh_ins (event_id, scale_id, weight_lb)
    values ('22222222222222222222222222222222', 'unknown-scale', 1)$$,
  '23514'
);

-- Reject zero, negative values, over-cap values, nonfinite values, and malformed event IDs.
do $$
declare
  weight text;
  event text;
begin
  foreach weight in array array['0', '-1', '10000.0001', '''NaN''', '''Infinity''', '''-Infinity'''] loop
    perform weigh_in_test.expect_error(format(
      'insert into public.weigh_ins (event_id, scale_id, weight_lb) values (%L, %L, %s)',
      '22222222222222222222222222222222', 'lara-scale-01', weight
    ), '23514');
  end loop;
  foreach event in array array['', '1234', repeat('A', 32), repeat('g', 32), repeat('1', 33)] loop
    perform weigh_in_test.expect_error(format(
      'insert into public.weigh_ins (event_id, scale_id, weight_lb) values (%L, %L, 1)',
      event, 'lara-scale-01'
    ), '23514');
  end loop;
end;
$$;

insert into public.weigh_ins (event_id, scale_id, weight_lb) values
  ('22222222222222222222222222222222', 'sql-test-enabled', 10000),
  ('33333333333333333333333333333333', 'sql-test-enabled', 0.001);

select weigh_in_test.expect_error(
  $$update public.weigh_ins set weight_lb = 1$$, '42501'
);
select weigh_in_test.expect_error(
  $$delete from public.weigh_ins$$, '42501'
);
select weigh_in_test.expect_error(
  $$select public.void_weigh_in('11111111111111111111111111111111', 'Not allowed')$$,
  '42501'
);
reset role;

-- Even privileged inserts cannot forge the initial server timestamp/status/audit.
insert into public.weigh_ins (
  event_id, scale_id, weight_lb, received_at, business_date,
  status, voided_at, voided_by, void_reason
) values (
  '44444444444444444444444444444444', 'sql-test-enabled', 2,
  '2000-01-01T00:00:00Z', '2000-01-01', 'voided', now(),
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Forged audit'
);
select weigh_in_test.assert_true(
  (select received_at >= transaction_timestamp()
    and business_date = (received_at at time zone 'America/New_York')::date
    and status = 'recorded' and voided_at is null and voided_by is null and void_reason is null
   from public.weigh_ins where event_id = '44444444444444444444444444444444'),
  'insert trigger owns timestamp, ET business date, initial status, and audit'
);
select weigh_in_test.assert_true(
  ('2026-01-01T04:59:59Z'::timestamptz at time zone 'America/New_York')::date = '2025-12-31'::date
  and ('2026-01-01T05:00:00Z'::timestamptz at time zone 'America/New_York')::date = '2026-01-01'::date
  and ('2026-07-01T03:59:59Z'::timestamptz at time zone 'America/New_York')::date = '2026-06-30'::date
  and ('2026-07-01T04:00:00Z'::timestamptz at time zone 'America/New_York')::date = '2026-07-01'::date,
  'ET date handles midnight in standard and daylight time'
);

update public.scales set enabled = false where scale_id = 'sql-test-enabled';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}', true);
select weigh_in_test.assert_true(
  (select count(*) = 1 from public.scales where scale_id = 'sql-test-enabled' and not enabled)
  and (select count(*) = 2 from public.weigh_ins where scale_id = 'sql-test-enabled' and weight_lb <= 2),
  'staff can read disabled scales and their retained historical records'
);
select weigh_in_test.assert_true(
  (select weight_lb = 32.125 and status = 'recorded'
   from public.weigh_ins where event_id = '11111111111111111111111111111111'),
  'duplicate attempts never overwrite the first measurement'
);
select weigh_in_test.expect_error(
  $$insert into public.weigh_ins (event_id, scale_id, weight_lb)
    values ('55555555555555555555555555555555', 'lara-scale-01', 1)$$,
  '42501'
);
select weigh_in_test.expect_error(
  $$update public.weigh_ins set status = 'voided'$$, '42501'
);
select weigh_in_test.expect_error(
  $$delete from public.weigh_ins$$, '42501'
);
select weigh_in_test.expect_error(
  $$update public.scales set enabled = true$$, '42501'
);
select weigh_in_test.expect_error(
  $$select public.void_weigh_in('11111111111111111111111111111111', null)$$,
  '22023'
);
select weigh_in_test.expect_error(
  $$select public.void_weigh_in('11111111111111111111111111111111', '   ')$$,
  '22023'
);
select weigh_in_test.expect_error(
  $$select public.void_weigh_in('ffffffffffffffffffffffffffffffff', 'Missing record')$$,
  'P0002'
);
select public.void_weigh_in('11111111111111111111111111111111', '  Duplicate physical weighing  ');
select weigh_in_test.assert_true(
  (select status = 'voided' and weight_lb = 32.125
    and voided_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid
    and void_reason = 'Duplicate physical weighing' and voided_at is not null
   from public.weigh_ins where event_id = '11111111111111111111111111111111'),
  'void retains measurement and records the signed-in actor and trimmed reason'
);
reset role;

create temporary table first_void as
select * from public.weigh_ins where event_id = '11111111111111111111111111111111';
grant select on table first_void to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}', true);
select public.void_weigh_in('11111111111111111111111111111111', 'Replacement audit attempt');
select weigh_in_test.assert_true(
  (select to_jsonb(current_row) = to_jsonb(original_row)
   from public.weigh_ins current_row cross join first_void original_row
   where current_row.event_id = original_row.event_id),
  'a second staff member cannot overwrite the first void timestamp, actor, reason, or measurement'
);
-- A table role alone without a signed-in actor must not authorize the RPC.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select weigh_in_test.expect_error(
  $$select public.void_weigh_in('22222222222222222222222222222222', 'No actor')$$,
  '42501'
);
reset role;

rollback;
