-- SQL smoke test for 20261208000000_init.sql. LOCAL SUPABASE ONLY: it inserts fake auth users.
-- Run after `supabase db reset`:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/rls_smoke_test.sql
-- Every check prints a NOTICE "... ok"; any failure stops with an ERROR.

\set ON_ERROR_STOP 1
-- helpers to act as a user
create or replace function pg_temp.as_user(a uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(a::text,''), false); end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a0000000-0000-0000-0000-000000000001','rahul@x.com','{"full_name":"Rahul"}'),
 ('a0000000-0000-0000-0000-000000000002','amit@x.com','{"full_name":"Amit"}'),
 ('a0000000-0000-0000-0000-000000000003','neha@x.com','{}'),
 ('a0000000-0000-0000-0000-000000000004','eve@x.com','{"full_name":"Eve"}');
select name from users order by name;

-- allocate tests
select private.allocate(100, array[1,1,1]::bigint[], 0) a0, private.allocate(100, array[1,1,1]::bigint[], 1) a1,
       private.allocate(100, array[1,1,1]::bigint[], 2) a2, private.allocate(-100, array[-1,-1,-1]::bigint[], 0) neg,
       private.allocate(1001, array[3333,3333,3334]::bigint[], 0) pct;
-- property test: random totals/weights always sum to total
do $$ declare t bigint; w bigint[]; r bigint[]; begin
 for k in 1..3000 loop
   t := (random()*2e9)::bigint + 1;
   w := array(select (random()*1e7)::bigint + 1 from generate_series(1, 1 + (random()*12)::int));
   r := private.allocate(t, w, k);
   if (select sum(x) from unnest(r) x) <> t then raise exception 'sum mismatch %', k; end if;
   if exists (select 1 from unnest(r) x where x < 0) then raise exception 'negative'; end if;
 end loop; raise notice 'allocate property test: 3000 ok'; end $$;
-- overflow-scale check
select (select sum(x) from unnest(private.allocate(9000000000000000, array[9000000000000000,1,7]::bigint[]))x) = 9000000000000000 as big_ok;

set role authenticated;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001');
select public.create_group('Goa trip','trip','INR') as g \gset
select public.create_invite(:'g') as code \gset
select public.add_placeholder_member(:'g','Karan') as karan \gset
select id as rahul from users where auth_id=auth.uid() \gset

select pg_temp.as_user('a0000000-0000-0000-0000-000000000002');
select count(*) as amit_sees_groups_before_join from groups;
select public.join_group(:'code');
select id as amit from users where auth_id=auth.uid() \gset

-- equal split of 1000.00 INR paid by Rahul across 3
select (public.save_expense('e0000000-0000-0000-0000-000000000001', :'g', null, 'Dinner', 100000, 'INR', 1, 'food', '2026-12-08','equal',null,
  jsonb_build_array(jsonb_build_object('user_id',:'rahul','paid_minor',100000)),
  jsonb_build_array(jsonb_build_object('user_id',:'rahul','owed_minor',33334,'share_value',1),
                    jsonb_build_object('user_id',:'amit','owed_minor',33333,'share_value',1),
                    jsonb_build_object('user_id',:'karan','owed_minor',33333,'share_value',1)))).version;
-- idempotent retry
select (public.save_expense('e0000000-0000-0000-0000-000000000001', :'g', null, 'Dinner', 100000, 'INR', 1, 'food', '2026-12-08','equal',null,
  jsonb_build_array(jsonb_build_object('user_id',:'rahul','paid_minor',100000)),
  jsonb_build_array(jsonb_build_object('user_id',:'rahul','owed_minor',100000)))).version as retry_version;
select count(*) expenses_after_retry from expenses;

-- USD expense 123.45 at 83.1234 paid by Amit and Rahul, split 3 ways
select (public.save_expense('e0000000-0000-0000-0000-000000000002', :'g', null, 'Scuba', 12345, 'USD', 83.1234, 'fun', '2026-12-09','equal',null,
  jsonb_build_array(jsonb_build_object('user_id',:'amit','paid_minor',10000), jsonb_build_object('user_id',:'rahul','paid_minor',2345)),
  jsonb_build_array(jsonb_build_object('user_id',:'rahul','owed_minor',4115),
                    jsonb_build_object('user_id',:'amit','owed_minor',4115),
                    jsonb_build_object('user_id',:'karan','owed_minor',4115)))).amount_group_minor;
select (select sum(paid_group_minor) from expense_payers where expense_id='e0000000-0000-0000-0000-000000000002') paid_g,
       (select sum(owed_group_minor) from expense_shares where expense_id='e0000000-0000-0000-0000-000000000002') owed_g;
select u.name, b.net_minor from group_balances b join users u on u.id=b.user_id order by 1;
select sum(net_minor) as group_sum_must_be_zero from group_balances;

-- invariant violation
do $$ begin
  perform public.save_expense(gen_random_uuid(), (select id from groups limit 1), null,'Bad',1000,'INR',1,null,null,'exact',null,
   jsonb_build_array(jsonb_build_object('user_id',private.current_user_id(),'paid_minor',1000)),
   jsonb_build_array(jsonb_build_object('user_id',private.current_user_id(),'owed_minor',999)));
  raise exception 'SHOULD HAVE FAILED';
exception when check_violation then raise notice 'invariant check ok: %', sqlerrm; end $$;

-- version conflict
do $$ begin
  perform public.delete_expense('e0000000-0000-0000-0000-000000000001', 99);
  raise exception 'SHOULD HAVE FAILED';
exception when serialization_failure then raise notice 'conflict ok'; end $$;

-- direct writes blocked
do $$ begin
  insert into expense_shares values ('e0000000-0000-0000-0000-000000000001',(select id from groups limit 1),private.current_user_id(),1,1,null);
  raise exception 'SHOULD HAVE FAILED';
exception when insufficient_privilege then raise notice 'direct insert blocked ok'; end $$;

-- Amit can't leave with a balance
do $$ begin perform public.leave_group((select id from groups limit 1)); raise exception 'SHOULD HAVE FAILED';
exception when check_violation then raise notice 'leave blocked ok'; end $$;

-- settle up: Amit pays Rahul? compute
select (public.record_settlement('50000000-0000-0000-0000-000000000001', :'g', :'amit', :'rahul', 1000, 'INR', 1, 'upi', null, null)).amount_group_minor as settled;

-- outsider Eve sees nothing
select pg_temp.as_user('a0000000-0000-0000-0000-000000000004');
select (select count(*) from groups) g, (select count(*) from expenses) e, (select count(*) from expense_shares) s,
       (select count(*) from group_balances) b, (select count(*) from users) u_visible, (select count(*) from activity_log) log;
do $$ begin perform public.delete_expense('e0000000-0000-0000-0000-000000000001', 1); raise exception 'SHOULD HAVE FAILED';
exception when insufficient_privilege then raise notice 'outsider write blocked ok'; end $$;

-- Neha joins and claims Karan
select pg_temp.as_user('a0000000-0000-0000-0000-000000000003');
select public.join_group(:'code');
select public.claim_placeholder(:'karan');
select u.name, b.net_minor from group_balances b join users u on u.id=b.user_id order by 1;
select sum(net_minor) as group_sum_must_be_zero from group_balances;

-- Rahul deletes and restores; activity log
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001');
select public.delete_expense('e0000000-0000-0000-0000-000000000001', 1);
select count(*) live_expenses_after_delete from expenses where deleted_at is null;
select public.restore_expense('e0000000-0000-0000-0000-000000000001');
select action, entity from activity_log order by id;
select currency, net_minor from balances_by_currency where user_id = private.current_user_id();
-- profile update allowed for own fields only
update users set upi_id='rahul@okaxis' where auth_id=auth.uid();
do $$ begin update users set auth_id=null where auth_id=auth.uid(); raise exception 'SHOULD HAVE FAILED';
exception when insufficient_privilege then raise notice 'auth_id update blocked ok'; end $$;
-- anon can't call RPCs
reset role; set role anon;
do $$ begin perform public.create_group('x'); raise exception 'SHOULD HAVE FAILED';
exception when insufficient_privilege then raise notice 'anon blocked ok'; end $$;
