begin;
select plan(4);
select has_function('public','orientation_screen_command',array['uuid','text','uuid'],'presentation commands have a dedicated boundary');
select ok(not has_function_privilege('anon','public.orientation_screen_command(uuid,text,uuid)','EXECUTE'),'anonymous cannot send presentation commands');
select ok(not has_function_privilege('service_role','public.orientation_screen_command(uuid,text,uuid)','EXECUTE'),'service role cannot bypass the operator session');
select ok(has_function_privilege('authenticated','public.orientation_screen_command(uuid,text,uuid)','EXECUTE'),'live operator sessions can reach the guarded presentation command');
select * from finish();
rollback;
