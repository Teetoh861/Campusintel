-- Orientation question bank (10 Dec 2026). EST keeps the approved questions in a private JSON file, checks it with
-- `node scripts/orientation/bank-import.cjs validate` and loads it with `bank-import.cjs import` as an operator; each
-- load replaces the whole bank in one transaction. On the host page an operator picks an active department, and
-- public.orientation_bank_create draws ten questions from the bank, passes them as a pack to the unchanged
-- public.orientation_import and limits the quiz with the unchanged private.orientation_set_department, all in one
-- transaction. Creating is refused while any official quiz is in its lobby or live, because the host page shows the
-- newest quiz.
-- Nothing else changes: no existing function or table is altered, and this migration writes no row. Imports, the host
-- flow, reset, practice quizzes, scoring, timing and orientation_poll stay as they are.

-- One row per approved question. "departments" holds department keys, only for opener and department questions.
create table private.orientation_bank (
  key text primary key check (char_length(key) between 1 and 80 and key !~ '[[:cntrl:]]'),
  bank_group text not null check (bank_group in ('unilag','lagos','nigeria','africa','world','entertainment','campusintell',
    'opener','department')),
  departments text[] check (cardinality(departments) between 1 and 50),
  prompt text not null check (char_length(prompt) between 1 and 240 and prompt !~ '[[:cntrl:]]'),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  correct integer not null check (correct between 0 and 3),
  option_order text not null check (option_order in ('shuffle','keep','firstFixed')),
  check ((bank_group in ('opener','department')) = (departments is not null))
);
alter table private.orientation_bank enable row level security;
revoke all on table private.orientation_bank from public, anon, authenticated, service_role;

-- Operators only. The checks repeat scripts/orientation/bank.cjs, plus department keys that must exist. Every refusal
-- names only a question number, never its content, and leaves the previous bank in place.
create function public.orientation_bank_load(p_bank jsonb) returns jsonb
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
  delete from private.orientation_bank;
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

-- The draw (rules approved by EST), as the quiz's ten questions in order, each with its options arranged and the place
-- of its correct option; null when the bank cannot make a full quiz (it has not been loaded).
--   1. Question 1: one of the department's openers at random, or a UNILAG question when it has none.
--   2. Up to two of the department's own questions, and one CampusIntell question, at random.
--   3. One question from each general group not already in the quiz, then at random from the rest of the six general
--      groups. No question twice in a quiz; earlier quizzes' questions may come again.
--   4. Question 1 stays first; the other nine in random order.
--   5. The correct answers spread over A to D: "keep" questions keep their given order and "firstFixed" questions keep
--      their first option at A; the other options are placed at random around the correct one.
create function private.orientation_bank_draw(p_department text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  general_groups constant text[] := array['unilag','lagos','nigeria','africa','world','entertainment'];
  opening private.orientation_bank%rowtype; picked text[]; chosen text; g text; quiz text[];
  counts integer[] := array[0,0,0,0]; places jsonb := '{}'::jsonb; q record; place integer;
  arranged integer[]; spare integer[]; slot integer; filled integer; drawn jsonb := '[]'::jsonb;
begin
  select * into opening from private.orientation_bank where bank_group = 'opener' and p_department = any(departments)
    order by random() limit 1;
  if opening.key is null then
    select * into opening from private.orientation_bank where bank_group = 'unilag' order by random() limit 1;
  end if;
  if opening.key is null then return null; end if;
  picked := array[opening.key] || array(select key from private.orientation_bank where bank_group = 'department'
    and p_department = any(departments) order by random() limit 2);
  chosen := (select key from private.orientation_bank where bank_group = 'campusintell' order by random() limit 1);
  if chosen is null then return null; end if;
  picked := picked || chosen;
  foreach g in array general_groups loop
    continue when g = opening.bank_group;
    chosen := (select key from private.orientation_bank where bank_group = g and key <> all(picked) order by random() limit 1);
    if chosen is null then return null; end if;
    picked := picked || chosen;
  end loop;
  picked := picked || array(select key from private.orientation_bank where bank_group = any(general_groups)
    and key <> all(picked) order by random() limit 10 - cardinality(picked));
  if cardinality(picked) <> 10 then return null; end if;
  quiz := picked[1:1] || array(select x from unnest(picked[2:10]) x order by random());
  -- The most constrained questions choose first, each taking the least-used place it allows (ties at random).
  for q in select x.key, x.allowed from (select b.key, case when b.option_order = 'keep'
        or (b.option_order = 'firstFixed' and b.correct = 0) then array[b.correct]
        when b.option_order = 'firstFixed' then array[1,2,3] else array[0,1,2,3] end as allowed
      from private.orientation_bank b where b.key = any(quiz)) x order by cardinality(x.allowed), random() loop
    place := (select a from unnest(q.allowed) a order by counts[a + 1], random() limit 1);
    counts[place + 1] := counts[place + 1] + 1;
    places := places || jsonb_build_object(q.key, place);
  end loop;
  for q in select b.*, o.n from unnest(quiz) with ordinality o(key, n) join private.orientation_bank b on b.key = o.key
      order by o.n loop
    place := (places->>q.key)::integer;
    if q.option_order = 'keep' then arranged := array[0,1,2,3];
    else
      arranged := array[null,null,null,null]::integer[];
      if q.option_order = 'firstFixed' then arranged[1] := 0; end if;
      arranged[place + 1] := q.correct;
      spare := array(select s from generate_series(0,3) s where s <> all(array_remove(arranged, null)) order by random());
      filled := 1;
      for slot in 1..4 loop
        if arranged[slot] is null then arranged[slot] := spare[filled]; filled := filled + 1; end if;
      end loop;
    end if;
    drawn := drawn || jsonb_build_array(jsonb_build_object('key',q.key,'group',q.bank_group,
      'category',case when q.bank_group in ('unilag','opener','department') then 'orientation'
        when q.bank_group = 'campusintell' then 'campusintell' else 'general' end,
      'prompt',q.prompt,'options',(select jsonb_agg(q.options -> arranged[p] order by p) from generate_series(1,4) p),
      'correct',place));
  end loop;
  return drawn;
end $$;
revoke all on function private.orientation_bank_draw(text) from public, anon, authenticated, service_role;

-- Operators only. A quiz made here is an imported official draft like any other: the import makes the event and its
-- questions (no PIN, prizes or staff until the host adds them), then the department is set by the same function EST
-- uses. Returns the host state of the new draft, which is now the newest quiz, or {status} when nothing was made.
create function public.orientation_bank_create(p_department uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_live_operator(); chosen public.departments%rowtype; drawn jsonb;
  quiz_id uuid := gen_random_uuid();
begin
  -- One creation at a time; an Open lobby or Start sent at the same moment waits for it, then is seen below.
  lock table private.orientation_events in share row exclusive mode;
  if exists(select 1 from private.orientation_events where kind = 'official' and phase in ('lobby','live')) then
    return jsonb_build_object('status','quiz-open');
  end if;
  select * into chosen from public.departments where id = p_department and is_active;
  if chosen.id is null then return jsonb_build_object('status','no-department'); end if;
  drawn := private.orientation_bank_draw(chosen.key);
  if drawn is null then return jsonb_build_object('status','no-bank'); end if;
  perform public.orientation_import(quiz_id,jsonb_build_object('title',chosen.display_name || ' Orientation Quiz','kind','official',
    'questions',(select jsonb_agg(jsonb_build_object('category',d.q->>'category','spare',false,'prompt',d.q->>'prompt',
      'options',(select jsonb_agg(jsonb_build_object('text',o.value #>> '{}','correct',o.n - 1 = (d.q->>'correct')::integer) order by o.n)
        from jsonb_array_elements(d.q->'options') with ordinality o(value,n))) order by d.n)
      from jsonb_array_elements(drawn) with ordinality d(q,n))));
  perform private.orientation_set_department(quiz_id,chosen.key);
  return public.orientation_host_state(quiz_id);
end $$;
revoke all on function public.orientation_bank_create(uuid) from public, anon, authenticated, service_role;
grant execute on function public.orientation_bank_create(uuid) to authenticated;
notify pgrst, 'reload schema';
