begin;
select set_config('thepath.test_user',gen_random_uuid()::text,true);
select set_config('thepath.test_public',gen_random_uuid()::text,true);
select set_config('thepath.test_draft',gen_random_uuid()::text,true);
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values(current_setting('thepath.test_user')::uuid,'thepath-permission-test@example.invalid','authenticated','authenticated',now(),'{}','{"admin":true}');
insert into public.thepath_columns(id,status,doc,owner_id,published_at)
select v.id,v.status,'{"category":"politics","title":"Permission test","summary":"Temporary rollback fixture","author":"Test","authorBio":"","cover":{"src":"data:image/png;base64,AA=="},"tags":[],"blocks":[{"type":"p","text":"Temporary body"}]}'::jsonb,current_setting('thepath.test_user')::uuid,case when v.status='published' then now() else null end
from (values(current_setting('thepath.test_public')::uuid,'published'),(current_setting('thepath.test_draft')::uuid,'draft')) v(id,status);
set local role anon;
do $$
begin
 if (select count(*) from public.thepath_columns where id=current_setting('thepath.test_public')::uuid)<>1 then raise exception 'Public column hidden from visitor'; end if;
 if exists(select 1 from public.thepath_columns where id=current_setting('thepath.test_draft')::uuid) then raise exception 'Draft leaked to visitor'; end if;
 begin
  delete from public.thepath_columns where id=current_setting('thepath.test_public')::uuid;
  raise exception 'Anonymous deletion was allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform public.thepath_delete_column(current_setting('thepath.test_public')::uuid,1);
  raise exception 'Anonymous RPC was allowed';
 exception when insufficient_privilege then null; end;
end;
$$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.test_user'),'role','authenticated','email','thepath-permission-test@example.invalid','user_metadata',jsonb_build_object('admin',true,'role','admin'))::text,true);
set local role authenticated;
do $$
begin
 if public.thepath_editor_access() then raise exception 'User metadata granted editor privileges'; end if;
 if exists(select 1 from public.thepath_columns where id=current_setting('thepath.test_draft')::uuid) then raise exception 'Draft leaked to non-editor'; end if;
 begin
  perform public.thepath_delete_column(current_setting('thepath.test_public')::uuid,1);
  raise exception 'Non-editor RPC was allowed';
 exception when insufficient_privilege then null; end;
 update public.thepath_columns set status='draft',published_at=null where id=current_setting('thepath.test_public')::uuid;
 if found then raise exception 'Non-editor update was allowed'; end if;
end;
$$;
reset role;
rollback;
select 'passed' as public_read_draft_isolation_anonymous_write_and_metadata_spoofing;
