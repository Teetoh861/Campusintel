-- The question bank load must satisfy pg-safeupdate. The hosted API runs every request under it, and it refuses a
-- DELETE without a WHERE clause, so the load failed through the API. The load still empties the whole bank before the
-- new questions go in; its DELETE now names its rows with "where true". Every other part of the function is unchanged
-- from 20261210083000_orientation_bank.sql. That migration is already applied and is not edited.
-- CREATE OR REPLACE keeps the signature, owner and grants; the revoke and grant are restated below.
create or replace function public.orientation_bank_load(p_bank jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_live_operator(); q jsonb; opt jsonb; n integer := 0; correct_count integer;
  answer_index integer; options jsonb; keys text[];
  bank_groups constant text[] := array['unilag','lagos','nigeria','africa','world','entertainment','campusintell','opener','department'];
  general_groups constant text[] := array['unilag','lagos','nigeria','africa','world','entertainment'];
begin
  if jsonb_typeof(p_bank) is distinct from 'object' then raise exception 'Invalid question bank' using errcode = '22023'; end if;
  if p_bank->'version' is distinct from '1'::jsonb or jsonb_typeof(p_bank->'questions') is distinct from 'array'
    or exists(select 1 from jsonb_object_keys(p_bank) k where k not in ('version','questions')) then
    raise exception 'Invalid question bank' using errcode = '22023';
  end if;
  if jsonb_array_length(p_bank->'questions') not between 1 and 1000 then
    raise exception 'A bank has 1 to 1000 questions' using errcode = '22023';
  end if;
  -- One load at a time; quizzes being created meanwhile still read the previous bank until this one commits.
  lock table private.orientation_bank in exclusive mode;
  delete from private.orientation_bank where true;
  for q in select value from jsonb_array_elements(p_bank->'questions') loop
    n := n + 1; keys := null;
    if jsonb_typeof(q) is distinct from 'object' then raise exception 'Question %: check its fields', n using errcode = '22023'; end if;
    if exists(select 1 from jsonb_object_keys(q) k where k not in ('key','group','departments','prompt','options','order'))
      or jsonb_typeof(q->'key') is distinct from 'string' or jsonb_typeof(q->'group') is distinct from 'string'
      or jsonb_typeof(q->'prompt') is distinct from 'string' or jsonb_typeof(q->'options') is distinct from 'array'
      or jsonb_typeof(q->'order') is distinct from 'string' then
      raise exception 'Question %: check its fields', n using errcode = '22023';
    end if;
    if char_length(btrim(q->>'key')) not between 1 and 80 or (q->>'key') ~ '[[:cntrl:]]' then
      raise exception 'Question %: check its key', n using errcode = '22023';
    end if;
    if exists(select 1 from private.orientation_bank where key = btrim(q->>'key')) then
      raise exception 'Question %: another question has the same key', n using errcode = '22023';
    end if;
    if not (q->>'group' = any(bank_groups)) then raise exception 'Question %: check its group', n using errcode = '22023'; end if;
    if char_length(btrim(q->>'prompt')) not between 1 and 240 or (q->>'prompt') ~ '[[:cntrl:]]' then
      raise exception 'Question %: check its prompt', n using errcode = '22023';
    end if;
    if q->>'order' not in ('shuffle','keep','firstFixed') then raise exception 'Question %: check its order', n using errcode = '22023'; end if;
    if q->>'group' in ('opener','department') then
      if jsonb_typeof(q->'departments') is distinct from 'array' then
        raise exception 'Question %: opener and department questions list their departments', n using errcode = '22023';
      end if;
      if exists(select 1 from jsonb_array_elements(q->'departments') d where jsonb_typeof(d) <> 'string') then
        raise exception 'Question %: check its departments', n using errcode = '22023';
      end if;
      keys := array(select d #>> '{}' from jsonb_array_elements(q->'departments') d);
      if cardinality(keys) not between 1 and 50 or (select count(distinct k) from unnest(keys) k) <> cardinality(keys) then
        raise exception 'Question %: check its departments', n using errcode = '22023';
      end if;
      if exists(select 1 from unnest(keys) k where not exists(select 1 from public.departments d where d.key = k)) then
        raise exception 'Question %: unknown department key', n using errcode = '22023';
      end if;
    elsif q ? 'departments' then
      raise exception 'Question %: only opener and department questions list departments', n using errcode = '22023';
    end if;
    if jsonb_array_length(q->'options') <> 4 then raise exception 'Question %: four options are required', n using errcode = '22023'; end if;
    options := '[]'::jsonb; correct_count := 0; answer_index := null;
    for opt in select value from jsonb_array_elements(q->'options') loop
      if jsonb_typeof(opt) is distinct from 'object' then raise exception 'Question %: check its options', n using errcode = '22023'; end if;
      if exists(select 1 from jsonb_object_keys(opt) k where k not in ('text','correct'))
        or jsonb_typeof(opt->'text') is distinct from 'string' or char_length(btrim(opt->>'text')) not between 1 and 120
        or (opt->>'text') ~ '[[:cntrl:]]' or jsonb_typeof(opt->'correct') is distinct from 'boolean' then
        raise exception 'Question %: check its options', n using errcode = '22023';
      end if;
      if (opt->>'correct')::boolean then correct_count := correct_count + 1; answer_index := jsonb_array_length(options); end if;
      options := options || jsonb_build_array(btrim(opt->>'text'));
    end loop;
    if correct_count <> 1 then raise exception 'Question %: exactly one option must be correct', n using errcode = '22023'; end if;
    if (select count(distinct value) from jsonb_array_elements(options)) <> 4 then
      raise exception 'Question %: the four options must be different', n using errcode = '22023';
    end if;
    insert into private.orientation_bank(key,bank_group,departments,prompt,options,correct,option_order)
      values(btrim(q->>'key'),q->>'group',keys,btrim(q->>'prompt'),options,answer_index,q->>'order');
  end loop;
  if exists(select 1 from private.orientation_bank group by lower(regexp_replace(prompt,'\s+',' ','g')) having count(*) > 1) then
    raise exception 'Two questions have the same prompt' using errcode = '22023';
  end if;
  -- Enough for any department: question 1 can always fall back to UNILAG, and every quiz gets its CampusIntell question,
  -- one question from each general group and enough general questions to reach ten.
  if not exists(select 1 from private.orientation_bank where bank_group = 'campusintell')
    or exists(select 1 from unnest(general_groups) g where not exists(select 1 from private.orientation_bank b where b.bank_group = g))
    or (select count(*) from private.orientation_bank where bank_group = any(general_groups)) < 9 then
    raise exception 'A bank needs a CampusIntell question, a question in each general group and nine general questions'
      using errcode = '22023';
  end if;
  return jsonb_build_object('questions',n,
    'groups',(select jsonb_object_agg(g,(select count(*) from private.orientation_bank b where b.bank_group = g)) from unnest(bank_groups) g),
    'departments',(select coalesce(jsonb_agg(jsonb_build_object('name',d.display_name,
        'openers',(select count(*) from private.orientation_bank b where b.bank_group = 'opener' and d.key = any(b.departments)),
        'questions',(select count(*) from private.orientation_bank b where b.bank_group = 'department' and d.key = any(b.departments)))
      order by d.sort_order),'[]'::jsonb) from public.departments d where d.is_active));
end $$;
revoke all on function public.orientation_bank_load(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.orientation_bank_load(jsonb) to authenticated;
notify pgrst, 'reload schema';
