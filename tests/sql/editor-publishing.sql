-- Run only after the owner has approved and configured an administrator.
-- Every fixture and simulated account is rolled back; no email is sent.
begin;
select set_config('thepath.test_user',gen_random_uuid()::text,true);
do $$
declare approved_email text; existing_id uuid;
begin
 select email into approved_email from private.thepath_admins where active limit 1;
 if approved_email is null then raise exception 'Configure an approved administrator first'; end if;
 select id into existing_id from auth.users where lower(email)=approved_email;
 if existing_id is not null then
  if not exists(select 1 from auth.users where id=existing_id and email_confirmed_at is not null) then raise exception 'Confirm the approved administrator email first'; end if;
  perform set_config('thepath.test_user',existing_id::text,true);
  perform set_config('thepath.test_created','false',true);
 else
  insert into auth.users(id,email,aud,role,raw_app_meta_data,raw_user_meta_data)
  values(current_setting('thepath.test_user')::uuid,approved_email,'authenticated','authenticated','{}','{}');
  perform set_config('thepath.test_created','true',true);
 end if;
end;
$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.test_user'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
 if current_setting('thepath.test_created')='true' and public.thepath_editor_access() then raise exception 'Unconfirmed email was accepted'; end if;
end $$;
reset role;
update auth.users set email_confirmed_at=now() where id=current_setting('thepath.test_user')::uuid and current_setting('thepath.test_created')='true';
set local role authenticated;
do $$
declare c jsonb; saved public.thepath_columns; rev public.thepath_columns; original_id uuid:=gen_random_uuid(); revision_id uuid:=gen_random_uuid();
begin
 if not public.thepath_editor_access() then raise exception 'Confirmed administrator was rejected'; end if;
 c:=jsonb_build_object('id',original_id,'status','draft','category','politics','title','Temporary test','summary','Rollback fixture','author','Test','authorBio','','cover',jsonb_build_object('src','data:image/png;base64,AA=='),'tags','[]'::jsonb,'blocks','[{"type":"p","text":"First body"}]'::jsonb);
 saved:=public.thepath_save_column(c);
 if saved.version<>1 or saved.status<>'draft' then raise exception 'Draft save failed'; end if;
 begin
  perform public.thepath_save_column(c,9);
  raise exception 'Stale save was accepted';
 exception when raise_exception then if sqlerrm<>'THEPATH_CONFLICT' then raise; end if; end;
 c:=jsonb_set(c,'{status}','"published"');
 saved:=public.thepath_save_column(c,1);
 if saved.version<>2 or saved.published_at is null then raise exception 'Publish failed'; end if;
 c:=c||jsonb_build_object('id',revision_id,'status','draft','sourceId',original_id,'sourceVersion',2,'title','Edited title');
 rev:=public.thepath_save_column(c);
 if (select doc->>'title' from public.thepath_columns where id=original_id)<>'Temporary test' then raise exception 'Revision changed the public copy'; end if;
 begin
  perform public.thepath_save_column(c||jsonb_build_object('id',gen_random_uuid()));
  raise exception 'Duplicate revision was accepted';
 exception when raise_exception then if sqlerrm<>'THEPATH_CONFLICT' then raise; end if; end;
 c:=c||jsonb_build_object('id',original_id,'status','published');
 begin
  perform public.thepath_save_column(c,2,revision_id,9);
  raise exception 'Stale revision was published';
 exception when raise_exception then if sqlerrm<>'THEPATH_CONFLICT' then raise; end if; end;
 if not exists(select 1 from public.thepath_columns where id=revision_id) then raise exception 'Failed publish deleted the draft'; end if;
 saved:=public.thepath_save_column(c,2,revision_id,1);
 if saved.version<>3 or saved.doc->>'title'<>'Edited title' then raise exception 'Revision publish failed'; end if;
 if exists(select 1 from public.thepath_columns where id=revision_id) then raise exception 'Published revision was not removed atomically'; end if;
 begin
  perform public.thepath_delete_column(original_id,2);
  raise exception 'Stale deletion was accepted';
 exception when raise_exception then if sqlerrm<>'THEPATH_CONFLICT' then raise; end if; end;
 perform public.thepath_delete_column(original_id,3);
 if exists(select 1 from public.thepath_columns where id=original_id) then raise exception 'Deletion failed'; end if;
end;
$$;
reset role;
rollback;
select 'passed' as confirmed_editor_drafts_publishing_versions_and_atomic_cleanup;
