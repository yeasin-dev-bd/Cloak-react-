select check_name, ok, detail
from (
select 'table room_member_keys exists, RLS enabled' as check_name,
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'room_member_keys'), false) as ok,
  coalesce((select 'rls_enabled=' || c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'room_member_keys'), 'missing') as detail
union all
select 'table room_member_keys has no policies' as check_name,
  (select count(*) = 0 from pg_policies p where p.schemaname = 'public' and p.tablename = 'room_member_keys') as ok,
  (select 'policies=' || count(*)::text from pg_policies p where p.schemaname = 'public' and p.tablename = 'room_member_keys') as detail
union all
select 'table room_member_keys no anon/authenticated/public grants' as check_name,
  case when to_regclass('public.room_member_keys') is null then false
       else not has_table_privilege('anon', 'public.room_member_keys', 'select')
        and not has_table_privilege('anon', 'public.room_member_keys', 'insert')
        and not has_table_privilege('anon', 'public.room_member_keys', 'update')
        and not has_table_privilege('anon', 'public.room_member_keys', 'delete')
        and not has_table_privilege('authenticated', 'public.room_member_keys', 'select')
        and not has_table_privilege('authenticated', 'public.room_member_keys', 'insert')
        and not has_table_privilege('authenticated', 'public.room_member_keys', 'update')
        and not has_table_privilege('authenticated', 'public.room_member_keys', 'delete')
        and not has_table_privilege('public', 'public.room_member_keys', 'select')
        and not has_table_privilege('public', 'public.room_member_keys', 'insert')
        and not has_table_privilege('public', 'public.room_member_keys', 'update')
        and not has_table_privilege('public', 'public.room_member_keys', 'delete')
  end as ok,
  case when to_regclass('public.room_member_keys') is null then 'missing' else 'checked select/insert/update/delete' end as detail
union all
select 'table room_key_epochs exists, RLS enabled' as check_name,
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'room_key_epochs'), false) as ok,
  coalesce((select 'rls_enabled=' || c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'room_key_epochs'), 'missing') as detail
union all
select 'table room_key_epochs has no policies' as check_name,
  (select count(*) = 0 from pg_policies p where p.schemaname = 'public' and p.tablename = 'room_key_epochs') as ok,
  (select 'policies=' || count(*)::text from pg_policies p where p.schemaname = 'public' and p.tablename = 'room_key_epochs') as detail
union all
select 'table room_key_epochs no anon/authenticated/public grants' as check_name,
  case when to_regclass('public.room_key_epochs') is null then false
       else not has_table_privilege('anon', 'public.room_key_epochs', 'select')
        and not has_table_privilege('anon', 'public.room_key_epochs', 'insert')
        and not has_table_privilege('anon', 'public.room_key_epochs', 'update')
        and not has_table_privilege('anon', 'public.room_key_epochs', 'delete')
        and not has_table_privilege('authenticated', 'public.room_key_epochs', 'select')
        and not has_table_privilege('authenticated', 'public.room_key_epochs', 'insert')
        and not has_table_privilege('authenticated', 'public.room_key_epochs', 'update')
        and not has_table_privilege('authenticated', 'public.room_key_epochs', 'delete')
        and not has_table_privilege('public', 'public.room_key_epochs', 'select')
        and not has_table_privilege('public', 'public.room_key_epochs', 'insert')
        and not has_table_privilege('public', 'public.room_key_epochs', 'update')
        and not has_table_privilege('public', 'public.room_key_epochs', 'delete')
  end as ok,
  case when to_regclass('public.room_key_epochs') is null then 'missing' else 'checked select/insert/update/delete' end as detail
union all
select 'table room_wrapped_keys exists, RLS enabled' as check_name,
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'room_wrapped_keys'), false) as ok,
  coalesce((select 'rls_enabled=' || c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'room_wrapped_keys'), 'missing') as detail
union all
select 'table room_wrapped_keys has no policies' as check_name,
  (select count(*) = 0 from pg_policies p where p.schemaname = 'public' and p.tablename = 'room_wrapped_keys') as ok,
  (select 'policies=' || count(*)::text from pg_policies p where p.schemaname = 'public' and p.tablename = 'room_wrapped_keys') as detail
union all
select 'table room_wrapped_keys no anon/authenticated/public grants' as check_name,
  case when to_regclass('public.room_wrapped_keys') is null then false
       else not has_table_privilege('anon', 'public.room_wrapped_keys', 'select')
        and not has_table_privilege('anon', 'public.room_wrapped_keys', 'insert')
        and not has_table_privilege('anon', 'public.room_wrapped_keys', 'update')
        and not has_table_privilege('anon', 'public.room_wrapped_keys', 'delete')
        and not has_table_privilege('authenticated', 'public.room_wrapped_keys', 'select')
        and not has_table_privilege('authenticated', 'public.room_wrapped_keys', 'insert')
        and not has_table_privilege('authenticated', 'public.room_wrapped_keys', 'update')
        and not has_table_privilege('authenticated', 'public.room_wrapped_keys', 'delete')
        and not has_table_privilege('public', 'public.room_wrapped_keys', 'select')
        and not has_table_privilege('public', 'public.room_wrapped_keys', 'insert')
        and not has_table_privilege('public', 'public.room_wrapped_keys', 'update')
        and not has_table_privilege('public', 'public.room_wrapped_keys', 'delete')
  end as ok,
  case when to_regclass('public.room_wrapped_keys') is null then 'missing' else 'checked select/insert/update/delete' end as detail
union all
select 'function register_member_key exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.register_member_key(uuid, text, text)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.register_member_key(uuid, text, text)')), 'missing') as detail
union all
select 'function register_member_key execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.register_member_key(uuid, text, text)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.register_member_key(uuid, text, text)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.register_member_key(uuid, text, text)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.register_member_key(uuid, text, text)'), 'execute')
  end as ok,
  case when to_regprocedure('public.register_member_key(uuid, text, text)') is null then 'missing' else 'checked execute grants' end as detail
union all
select 'function get_room_key_directory exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.get_room_key_directory(uuid, text)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.get_room_key_directory(uuid, text)')), 'missing') as detail
union all
select 'function get_room_key_directory execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.get_room_key_directory(uuid, text)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.get_room_key_directory(uuid, text)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.get_room_key_directory(uuid, text)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.get_room_key_directory(uuid, text)'), 'execute')
  end as ok,
  case when to_regprocedure('public.get_room_key_directory(uuid, text)') is null then 'missing' else 'checked execute grants' end as detail
union all
select 'function claim_key_epoch exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.claim_key_epoch(uuid, text, int)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.claim_key_epoch(uuid, text, int)')), 'missing') as detail
union all
select 'function claim_key_epoch execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.claim_key_epoch(uuid, text, int)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.claim_key_epoch(uuid, text, int)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.claim_key_epoch(uuid, text, int)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.claim_key_epoch(uuid, text, int)'), 'execute')
  end as ok,
  case when to_regprocedure('public.claim_key_epoch(uuid, text, int)') is null then 'missing' else 'checked execute grants' end as detail
union all
select 'function publish_key_epoch exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)')), 'missing') as detail
union all
select 'function publish_key_epoch execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)'), 'execute')
  end as ok,
  case when to_regprocedure('public.publish_key_epoch(uuid, text, int, jsonb)') is null then 'missing' else 'checked execute grants' end as detail
union all
select 'function submit_wrapped_keys exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)')), 'missing') as detail
union all
select 'function submit_wrapped_keys execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)'), 'execute')
  end as ok,
  case when to_regprocedure('public.submit_wrapped_keys(uuid, text, int, jsonb)') is null then 'missing' else 'checked execute grants' end as detail
union all
select 'function get_my_wrapped_keys exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.get_my_wrapped_keys(uuid, text)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.get_my_wrapped_keys(uuid, text)')), 'missing') as detail
union all
select 'function get_my_wrapped_keys execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.get_my_wrapped_keys(uuid, text)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.get_my_wrapped_keys(uuid, text)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.get_my_wrapped_keys(uuid, text)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.get_my_wrapped_keys(uuid, text)'), 'execute')
  end as ok,
  case when to_regprocedure('public.get_my_wrapped_keys(uuid, text)') is null then 'missing' else 'checked execute grants' end as detail
union all
select 'function get_key_epoch_state exists, security definer' as check_name,
  coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.get_key_epoch_state(uuid, text)')), false) as ok,
  coalesce((select 'security_definer=' || p.prosecdef::text from pg_proc p where p.oid = to_regprocedure('public.get_key_epoch_state(uuid, text)')), 'missing') as detail
union all
select 'function get_key_epoch_state execute anon+authenticated, not public' as check_name,
  case when to_regprocedure('public.get_key_epoch_state(uuid, text)') is null then false
       else has_function_privilege('anon', to_regprocedure('public.get_key_epoch_state(uuid, text)'), 'execute')
        and has_function_privilege('authenticated', to_regprocedure('public.get_key_epoch_state(uuid, text)'), 'execute')
        and not has_function_privilege('public', to_regprocedure('public.get_key_epoch_state(uuid, text)'), 'execute')
  end as ok,
  case when to_regprocedure('public.get_key_epoch_state(uuid, text)') is null then 'missing' else 'checked execute grants' end as detail
) checks
order by ok, check_name;
