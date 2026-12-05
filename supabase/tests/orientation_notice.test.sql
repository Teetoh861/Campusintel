begin;
select no_plan();

select has_function('public','orientation_notice',array[]::text[],'discovery has one argument-free RPC');
select ok((select prosecdef from pg_proc where oid = 'public.orientation_notice()'::regprocedure),'discovery is security definer');
select ok(not has_function_privilege('anon','public.orientation_notice()','EXECUTE'),'anonymous callers cannot discover quizzes');
select ok(not has_function_privilege('service_role','public.orientation_notice()','EXECUTE'),'no service-key discovery entry');
select ok(has_function_privilege('authenticated','public.orientation_notice()','EXECUTE'),'signed-in callers can check');
select ok(not has_table_privilege('authenticated','private.orientation_notice_checks','SELECT,INSERT,UPDATE,DELETE'),'check buckets are private');
select ok((select relrowsecurity from pg_class where oid = 'private.orientation_notice_checks'::regclass),'check buckets retain RLS');

create temporary table people(tag text primary key,uid uuid not null,sid uuid not null);
insert into people values
  ('student','b0412000-0000-4000-8000-000000000001','c0412000-0000-4000-8000-000000000001'),
  ('other','b0412000-0000-4000-8000-000000000002','c0412000-0000-4000-8000-000000000002');
insert into auth.users(id,email,email_confirmed_at) select uid,'notice-' || tag || '@example.test',now() from people;
insert into auth.sessions(id,user_id,created_at,updated_at) select sid,uid,now(),now() from people;
update public.profiles set first_name = 'Notice student',department_id = '10000000-0000-4000-8000-000000000002',
  academic_level_id = (select id from public.academic_levels where key = '100-level'),
  academic_period_id = '30000000-0000-4000-8000-000000000001' where id in (select uid from people);

create function pg_temp.act(p_tag text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims',(select jsonb_build_object('sub',uid,'session_id',sid,'role','authenticated')::text from people where tag = p_tag),true);
end $$;
create function pg_temp.notice() returns jsonb language plpgsql as $$ begin
  delete from private.orientation_notice_checks where user_id = (select uid from people where tag = 'student');
  perform pg_temp.act('student');
  return public.orientation_notice();
end $$;

select is(pg_temp.notice(),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,'no quiz is a neutral five-minute check');

-- The full matrix also compares the exact JSON keys: PINs, prize codes, roster and staff lists cannot pass.
create function pg_temp.matrix() returns setof text language plpgsql as $$
declare kind text; level text; joined boolean; phase text; staff boolean; expected jsonb; got jsonb;
  event uuid := 'd0412000-0000-4000-8000-000000000001';
  actor uuid := (select uid from people where tag = 'student');
  other_user uuid := (select uid from people where tag = 'other');
begin
  foreach kind in array array['official','practice'] loop
    foreach level in array array['100-level','200-level','300-level'] loop
      update public.profiles set academic_level_id = (select id from public.academic_levels where key = level) where id = actor;
      foreach joined in array array[false,true] loop
        foreach phase in array array['draft','lobby','live','ended','off'] loop
          foreach staff in array array[false,true] loop
            delete from private.orientation_events where id = event;
            insert into private.orientation_events(id,title,kind,phase,import_hash,pin,winners_finalized)
              values(event,'Hall orientation',kind,phase,'local-notice-check','563921',true);
            insert into private.orientation_players(event_id,user_id,first_name,surname)
              values(event,other_user,'Another student','Private name');
            if joined then insert into private.orientation_players(event_id,user_id,first_name,surname)
              values(event,actor,'Own student','Own name'); end if;
            insert into private.orientation_winners(event_id,player_id,prize,prize_name,claim_code)
              select event,id,1,'Private prize','K7P3XM' from private.orientation_players where event_id = event and user_id = other_user;
            if staff then insert into private.orientation_staff(event_id,user_id,added_by) values(event,actor,other_user); end if;

            expected := jsonb_build_object('status','none','recheckAfter',300,'staff',null);
            if kind = 'official' then
              if (level <> '300-level' and phase in ('draft','lobby','live')) or
                (staff and phase in ('draft','lobby','live','ended')) then expected := expected || '{"recheckAfter":20}'::jsonb; end if;
              if staff and phase in ('ended','off') then expected := expected || jsonb_build_object('staff',jsonb_build_object('eventId',event,'title','Hall orientation')); end if;
              if level <> '300-level' and (phase in ('lobby','live') or (joined and phase = 'ended')) then
                expected := expected || jsonb_build_object('status',case when joined then 'joined' else 'open' end,'eventId',event,'title','Hall orientation');
                if joined then expected := expected || jsonb_build_object('phase',phase); end if;
              end if;
            end if;
            got := pg_temp.notice();
            return next is(got,expected,format('%s %s joined=%s phase=%s staff=%s: exact private response',kind,level,joined,phase,staff));
            return next ok(got::text !~ '563921|K7P3XM|Another student|Private name|Private prize|b0412000|c0412000|"pin"|"code"|"players"',
              'no PIN, code, account, session or other student data');
          end loop;
        end loop;
      end loop;
    end loop;
  end loop;
end $$;
select * from pg_temp.matrix();

-- Non-playing staff must wait for finalized winners, but keep the short check through End.
update private.orientation_events set kind = 'official',phase = 'ended',winners_finalized = false
  where id = 'd0412000-0000-4000-8000-000000000001';
select is(pg_temp.notice(),'{"status":"none","recheckAfter":20,"staff":null}'::jsonb,
  '300-level staff keep checking while ended winners are not finalized');
update private.orientation_events set phase = 'off' where id = 'd0412000-0000-4000-8000-000000000001';
select is(pg_temp.notice(),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  '300-level staff see no collection entry for unfinalized off winners');
update private.orientation_events set phase = 'ended',winners_finalized = true
  where id = 'd0412000-0000-4000-8000-000000000001';
update public.profiles set first_name = null where id = (select uid from people where tag = 'student');
select is(pg_temp.notice(),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  '300-level staff still need a complete profile before seeing collection');
update public.profiles set first_name = 'Notice student' where id = (select uid from people where tag = 'student');

-- A joined practice event cannot mask a playable official lobby, even if practice is newer.
delete from private.orientation_events where id = 'd0412000-0000-4000-8000-000000000001';
insert into private.orientation_events(id,title,kind,phase,import_hash,pin) values
 ('d0412000-0000-4000-8000-000000000002','Official orientation','official','lobby','local-official','563922'),
 ('d0412000-0000-4000-8000-000000000003','Secret rehearsal','practice','live','local-practice','563923');
update public.profiles set academic_level_id = (select id from public.academic_levels where key = '100-level') where id = (select uid from people where tag = 'student');
insert into private.orientation_players(event_id,user_id,first_name,surname)
  select 'd0412000-0000-4000-8000-000000000003',uid,'Practice','Player' from people where tag = 'student';
select is(pg_temp.notice(),'{"status":"open","eventId":"d0412000-0000-4000-8000-000000000002","title":"Official orientation","recheckAfter":20,"staff":null}'::jsonb,
  'a newer joined practice quiz never reaches discovery');

update public.profiles set first_name = null where id = (select uid from people where tag = 'student');
select is(pg_temp.notice(),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,'incomplete profiles see no quiz or staff entry');
update public.profiles set first_name = 'Notice student' where id = (select uid from people where tag = 'student');

-- Signing out or revoking the session fails at the database, including a caller using authenticated role.
set local role authenticated;
select set_config('request.jwt.claims','{}',true);
select throws_ok('select public.orientation_notice()','42501','Account session required','no session cannot check');
reset role;
select pg_temp.act('student');
delete from auth.sessions where user_id = (select uid from people where tag = 'student');
select throws_ok('select public.orientation_notice()','42501','Account session required','revoked sessions cannot check');
insert into auth.sessions(id,user_id,created_at,updated_at) select sid,uid,now(),now() from people where tag = 'student';

-- Per-account rate limits do not group students sharing the same network.
delete from private.orientation_notice_checks;
select pg_temp.act('student');
select lives_ok('do $body$ begin for n in 1..30 loop perform public.orientation_notice(); end loop; end $body$','thirty navigations/checks fit in one minute');
select throws_ok('select public.orientation_notice()','PT429','Too many quiz checks','the next check is limited');
select pg_temp.act('other');
select lives_ok('select public.orientation_notice()','another student has an independent bucket');
update private.orientation_notice_checks set window_start = clock_timestamp() - interval '61 seconds';
select pg_temp.act('student');
select lives_ok('select public.orientation_notice()','the bucket resets after a minute');

select * from finish();
rollback;
