-- All accounts, permissions and columns below are transaction-only fixtures.
begin;
select set_config('thepath.admin_test',coalesce((select u.id from auth.users u join private.thepath_admins a on a.email=lower(u.email) where a.active and u.email_confirmed_at is not null limit 1),gen_random_uuid())::text,true);
select set_config('thepath.writer_a',gen_random_uuid()::text,true);
select set_config('thepath.writer_b',gen_random_uuid()::text,true);
select set_config('thepath.reader_test',gen_random_uuid()::text,true);
select set_config('thepath.article_a',gen_random_uuid()::text,true);
select set_config('thepath.draft_a',gen_random_uuid()::text,true);
select set_config('thepath.article_b',gen_random_uuid()::text,true);
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select current_setting('thepath.admin_test')::uuid,email,'authenticated','authenticated',now(),'{}','{"app":"thepath"}' from private.thepath_admins where active and not exists(select 1 from auth.users where id=current_setting('thepath.admin_test')::uuid) limit 1;
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select id::uuid,id||'@example.invalid','authenticated','authenticated',now(),'{}','{"app":"thepath","role":"admin","admin":true}' from (values(current_setting('thepath.writer_a')),(current_setting('thepath.writer_b')),(current_setting('thepath.reader_test'))) t(id);
select set_config('thepath.doc','{"category":"politics","title":"Transaction fixture","summary":"Never published outside this transaction","author":"Test","authorBio":"","cover":{"src":"data:image/png;base64,AA=="},"tags":[],"blocks":[{"type":"p","text":"Temporary body"}]}',true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.admin_test'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
 if public.thepath_account_access()->>'role'<>'admin' then raise exception 'Administrator role missing'; end if;
 if (public.thepath_list_members()->>'total')::int<4 then raise exception 'Signup registry incomplete'; end if;
 perform public.thepath_set_member_role(current_setting('thepath.writer_a')::uuid,'columnist');
 perform public.thepath_set_member_role(current_setting('thepath.writer_b')::uuid,'columnist');
 begin
  perform public.thepath_set_member_role(current_setting('thepath.reader_test')::uuid,'admin');
  raise exception 'Admin role escalation accepted';
 exception when raise_exception then if sqlerrm<>'THEPATH_INVALID_ROLE' then raise; end if; end;
 begin
  perform public.thepath_set_member_role(current_setting('thepath.admin_test')::uuid,'reader');
  raise exception 'Administrator removal accepted';
 exception when raise_exception then if sqlerrm<>'THEPATH_ADMIN_PROTECTED' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.writer_a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
 if public.thepath_account_access()->>'role'<>'columnist' then raise exception 'Columnist role missing'; end if;
 perform public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',current_setting('thepath.article_a'),'status','published'));
 perform public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',current_setting('thepath.draft_a'),'status','draft'));
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.writer_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare saved public.thepath_columns; begin
 saved:=public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',current_setting('thepath.article_b'),'status','published'));
 if saved.owner_id<>auth.uid() then raise exception 'Column owner mismatch'; end if;
 if not exists(select 1 from public.thepath_columns where id=current_setting('thepath.article_a')::uuid) then raise exception 'Public article not visible'; end if;
 if exists(select 1 from public.thepath_columns where id=current_setting('thepath.draft_a')::uuid) then raise exception 'Another writer draft was visible'; end if;
 begin
  perform public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',current_setting('thepath.article_a'),'status','published','title','Unauthorized edit'),1);
  raise exception 'Another writer article was edited';
 exception when insufficient_privilege then null; when raise_exception then if sqlerrm<>'THEPATH_CONFLICT' then raise; end if; end;
 update public.thepath_columns set version=2 where id=current_setting('thepath.article_a')::uuid;
 if found then raise exception 'Direct update of another writer article succeeded'; end if;
 delete from public.thepath_columns where id=current_setting('thepath.article_a')::uuid;
 if found then raise exception 'Direct deletion of another writer article succeeded'; end if;
 begin
  update public.thepath_columns set owner_id=current_setting('thepath.writer_a')::uuid where id=current_setting('thepath.article_b')::uuid;
  raise exception 'Owner reassignment succeeded';
 exception when insufficient_privilege then null; end;
 begin
  perform public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',gen_random_uuid(),'status','draft','sourceId',current_setting('thepath.article_a')));
  raise exception 'Draft attached to another writer article';
 exception when insufficient_privilege then null; end;
 begin
  perform public.thepath_list_members();
  raise exception 'Columnist read the member list';
 exception when insufficient_privilege then null; end;
 begin
  perform public.thepath_set_member_role(current_setting('thepath.reader_test')::uuid,'columnist');
  raise exception 'Columnist changed a member role';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.reader_test'),'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);
set local role authenticated;
do $$ begin
 if public.thepath_account_access()->>'role'<>'reader' then raise exception 'Metadata spoofed a privileged role'; end if;
 begin
  perform public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',gen_random_uuid(),'status','draft'));
  raise exception 'Reader wrote a column';
 exception when insufficient_privilege then null; end;
 begin
  perform public.thepath_list_members();
  raise exception 'Reader read the member list';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.admin_test'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare saved public.thepath_columns; begin
 perform public.thepath_set_member_role(current_setting('thepath.writer_a')::uuid,'reader');
 if not exists(select 1 from public.thepath_columns where id=current_setting('thepath.draft_a')::uuid) then raise exception 'Admin cannot moderate drafts'; end if;
 saved:=public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',current_setting('thepath.article_b'),'status','published','title','Admin edit'),1);
 if saved.version<>2 or saved.owner_id<>current_setting('thepath.writer_b')::uuid then raise exception 'Admin moderation failed'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('thepath.writer_a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
 if public.thepath_account_access()->>'role'<>'reader' then raise exception 'Revoked role remained active'; end if;
 if exists(select 1 from public.thepath_columns where id=current_setting('thepath.draft_a')::uuid) then raise exception 'Revoked writer still reads drafts'; end if;
 begin
  perform public.thepath_save_column(current_setting('thepath.doc')::jsonb||jsonb_build_object('id',gen_random_uuid(),'status','draft'));
  raise exception 'Revoked writer could still save';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'passed' as signup_roles_admin_management_author_isolation_and_revocation;
