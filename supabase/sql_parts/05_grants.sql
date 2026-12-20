revoke all on table public.room_member_keys from public, anon, authenticated;
revoke all on table public.room_key_epochs from public, anon, authenticated;
revoke all on table public.room_wrapped_keys from public, anon, authenticated;

revoke execute on function public.register_member_key(uuid, text, text) from public;
revoke execute on function public.get_room_key_directory(uuid, text) from public;
revoke execute on function public.claim_key_epoch(uuid, text, int) from public;
revoke execute on function public.publish_key_epoch(uuid, text, int, jsonb) from public;
revoke execute on function public.submit_wrapped_keys(uuid, text, int, jsonb) from public;
revoke execute on function public.get_my_wrapped_keys(uuid, text) from public;
revoke execute on function public.get_key_epoch_state(uuid, text) from public;

grant execute on function public.register_member_key(uuid, text, text) to anon, authenticated;
grant execute on function public.get_room_key_directory(uuid, text) to anon, authenticated;
grant execute on function public.claim_key_epoch(uuid, text, int) to anon, authenticated;
grant execute on function public.publish_key_epoch(uuid, text, int, jsonb) to anon, authenticated;
grant execute on function public.submit_wrapped_keys(uuid, text, int, jsonb) to anon, authenticated;
grant execute on function public.get_my_wrapped_keys(uuid, text) to anon, authenticated;
grant execute on function public.get_key_epoch_state(uuid, text) to anon, authenticated;
