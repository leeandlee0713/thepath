-- Roles are server-managed. Signup metadata may identify this application,
-- but never grants writing or administrative permissions.
create table private.thepath_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null default 'reader' check (role in ('reader','columnist')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table private.thepath_members enable row level security;
revoke all on private.thepath_members from public, anon, authenticated;

create function private.thepath_capture_signup() returns trigger
language plpgsql security definer set search_path=''
as $$ begin
 if new.raw_user_meta_data->>'app'='thepath' then
  insert into private.thepath_members(user_id) values(new.id) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function private.thepath_capture_signup() from public,anon,authenticated;
create trigger thepath_signup after insert on auth.users for each row execute function private.thepath_capture_signup();
insert into private.thepath_members(user_id)
select u.id from auth.users u where u.raw_user_meta_data->>'app'='thepath'
 or exists(select 1 from private.thepath_admins a where a.email=lower(u.email))
on conflict do nothing;

create function private.thepath_role() returns text
language sql stable security definer set search_path=''
as $$
 select coalesce((select case
  when exists(select 1 from private.thepath_admins a where a.email=lower(u.email) and a.active) then 'admin'
  else coalesce((select m.role from private.thepath_members m where m.user_id=u.id),'reader') end
 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)),'reader');
$$;
revoke all on function private.thepath_role() from public,anon,authenticated;
grant execute on function private.thepath_role() to authenticated;
create function private.thepath_can_write() returns boolean
language sql stable security invoker set search_path=''
as $$ select private.thepath_role() in ('admin','columnist'); $$;
revoke all on function private.thepath_can_write() from public,anon,authenticated;
grant execute on function private.thepath_can_write() to authenticated;

create function private.thepath_account_access() returns jsonb
language plpgsql security definer set search_path=''
as $$ begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous,false)) then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
 insert into private.thepath_members(user_id) values(auth.uid()) on conflict do nothing;
 return jsonb_build_object('role',private.thepath_role());
end $$;
revoke all on function private.thepath_account_access() from public,anon,authenticated;
grant execute on function private.thepath_account_access() to authenticated;
create function public.thepath_account_access() returns jsonb
language sql security invoker set search_path='' as $$ select private.thepath_account_access(); $$;
revoke all on function public.thepath_account_access() from public,anon,authenticated;
grant execute on function public.thepath_account_access() to authenticated;

create function private.thepath_list_members(p_search text,p_offset integer) returns jsonb
language plpgsql security definer set search_path=''
as $$ declare result jsonb; total bigint; begin
 if auth.uid() is null or not private.thepath_is_editor() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
 if p_offset<0 or p_offset>1000000 or char_length(p_search)>100 then raise exception 'THEPATH_INVALID'; end if;
 select count(*) into total from private.thepath_members m join auth.users u on u.id=m.user_id
 where position(lower(coalesce(p_search,'')) in lower(coalesce(u.email,'')))>0;
 select coalesce(jsonb_agg(row_to_json(t)),'[]'::jsonb) into result from (
  select u.id,u.email,left(coalesce(u.raw_user_meta_data->>'display_name',''),80) as display_name,
   u.email_confirmed_at is not null as confirmed,m.created_at,
   case when exists(select 1 from private.thepath_admins a where a.email=lower(u.email) and a.active) then 'admin' else m.role end as role
  from private.thepath_members m join auth.users u on u.id=m.user_id
  where position(lower(coalesce(p_search,'')) in lower(coalesce(u.email,'')))>0
  order by m.created_at desc,u.id limit 50 offset p_offset
 ) t;
 return jsonb_build_object('members',result,'total',total);
end $$;
revoke all on function private.thepath_list_members(text,integer) from public,anon,authenticated;
grant execute on function private.thepath_list_members(text,integer) to authenticated;
create function public.thepath_list_members(p_search text default '',p_offset integer default 0) returns jsonb
language sql security invoker set search_path='' as $$ select private.thepath_list_members(p_search,p_offset); $$;
revoke all on function public.thepath_list_members(text,integer) from public,anon,authenticated;
grant execute on function public.thepath_list_members(text,integer) to authenticated;

create function private.thepath_set_member_role(p_user_id uuid,p_role text) returns void
language plpgsql security definer set search_path=''
as $$ begin
 if auth.uid() is null or not private.thepath_is_editor() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
 if p_role is null or p_role not in ('reader','columnist') then raise exception 'THEPATH_INVALID_ROLE'; end if;
 if exists(select 1 from auth.users u join private.thepath_admins a on a.email=lower(u.email) and a.active where u.id=p_user_id) then raise exception 'THEPATH_ADMIN_PROTECTED'; end if;
 update private.thepath_members set role=p_role,updated_at=clock_timestamp() where user_id=p_user_id;
 if not found then raise exception 'THEPATH_MEMBER_NOT_FOUND'; end if;
end $$;
revoke all on function private.thepath_set_member_role(uuid,text) from public,anon,authenticated;
grant execute on function private.thepath_set_member_role(uuid,text) to authenticated;
create function public.thepath_set_member_role(p_user_id uuid,p_role text) returns void
language sql security invoker set search_path='' as $$ select private.thepath_set_member_role(p_user_id,p_role); $$;
revoke all on function public.thepath_set_member_role(uuid,text) from public,anon,authenticated;
grant execute on function public.thepath_set_member_role(uuid,text) to authenticated;

alter policy thepath_editor_read on public.thepath_columns using (
 status='published' or (select private.thepath_is_editor())
 or ((select private.thepath_can_write()) and owner_id=(select auth.uid()))
);
alter policy thepath_editor_insert on public.thepath_columns with check (
 (select private.thepath_can_write()) and owner_id=(select auth.uid())
);
alter policy thepath_editor_update on public.thepath_columns
 using ((select private.thepath_is_editor()) or ((select private.thepath_can_write()) and owner_id=(select auth.uid())))
 with check ((select private.thepath_is_editor()) or ((select private.thepath_can_write()) and owner_id=(select auth.uid())));
alter policy thepath_editor_delete on public.thepath_columns
 using ((select private.thepath_is_editor()) or ((select private.thepath_can_write()) and owner_id=(select auth.uid())));

-- A columnist cannot attach their draft to someone else's published column,
-- including through a direct table request instead of the save RPC.
create function private.thepath_check_source() returns trigger
language plpgsql security invoker set search_path=''
as $$ begin
 if new.source_id is not null and auth.uid() is not null and not private.thepath_is_editor()
  and not exists(select 1 from public.thepath_columns where id=new.source_id and owner_id=auth.uid() and status='published')
 then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function private.thepath_check_source() from public,anon,authenticated;
create trigger thepath_check_source before insert or update on public.thepath_columns for each row execute function private.thepath_check_source();

create or replace function public.thepath_valid_document(d jsonb, s text) returns boolean
language plpgsql immutable security invoker set search_path = ''
as $$
declare b jsonb; t jsonb;
begin
  if jsonb_typeof(d) is distinct from 'object' or s not in ('draft','published') then return false; end if;
  if d->>'category' is null or d->>'category' not in ('politics','world','society','arts','opinion','essay','culture','perspectives','criticism','dialogue') then return false; end if;
  if jsonb_typeof(d->'title') is distinct from 'string' or jsonb_typeof(d->'summary') is distinct from 'string'
    or jsonb_typeof(d->'author') is distinct from 'string' or jsonb_typeof(d->'authorBio') is distinct from 'string'
    or jsonb_typeof(d->'cover') is distinct from 'object' or jsonb_typeof(d->'blocks') is distinct from 'array'
    or jsonb_typeof(d->'tags') is distinct from 'array' then return false; end if;
  if char_length(d->>'title') > 60 or char_length(d->>'summary') > 120 or char_length(d->>'author') > 200
    or char_length(d->>'authorBio') > 2000 or jsonb_array_length(d->'tags') > 5
    or jsonb_array_length(d->'blocks') > 500 then return false; end if;
  if coalesce(d#>>'{cover,src}','') <> '' and (d#>>'{cover,src}') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$' then return false; end if;
  for t in select value from jsonb_array_elements(d->'tags') loop
    if jsonb_typeof(t) is distinct from 'string' or char_length(t#>>'{}') > 80 then return false; end if;
  end loop;
  for b in select value from jsonb_array_elements(d->'blocks') loop
    if b->>'type' is null or b->>'type' not in ('p','h2','quote','image') then return false; end if;
    if b->>'type' = 'image' then
      if coalesce(b->>'src','') <> '' and (b->>'src') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$' then return false; end if;
      if s = 'published' and coalesce(b->>'src','') = '' then return false; end if;
    elsif jsonb_typeof(b->'text') is distinct from 'string' then return false;
    end if;
  end loop;
  if s = 'published' then
    if btrim(d->>'title') = '' or btrim(d->>'summary') = '' or btrim(d->>'author') = '' or coalesce(d#>>'{cover,src}','') = '' then return false; end if;
    if not exists (select 1 from jsonb_array_elements(d->'blocks') x where x->>'type' = 'p' and btrim(x->>'text') <> '') then return false; end if;
  end if;
  return true;
end;
$$;
revoke all on function public.thepath_valid_document(jsonb,text) from public, anon, authenticated;
grant execute on function public.thepath_valid_document(jsonb,text) to authenticated;


create or replace function public.thepath_save_column(p_doc jsonb,p_expected_version integer default null,p_draft_id uuid default null,p_draft_version integer default null)
returns public.thepath_columns language plpgsql security invoker set search_path = ''
as $$
declare target_id uuid; row_before public.thepath_columns; saved public.thepath_columns; revision public.thepath_columns;
  target_status text; target_source uuid; clean jsonb; is_existing boolean;
begin
  if auth.uid() is null or not private.thepath_can_write() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
  if octet_length(p_doc::text)>12000000 then raise exception 'THEPATH_TOO_LARGE'; end if;
  target_id := (p_doc->>'id')::uuid; target_status := p_doc->>'status';
  if target_id is null or target_status is null or not public.thepath_valid_document(p_doc,target_status) then raise exception 'THEPATH_INVALID'; end if;
  clean := p_doc - array['id','status','createdAt','updatedAt','publishedAt','_version','ownerId'];
  if target_status='draft' then target_source := nullif(p_doc->>'sourceId','')::uuid; else clean := clean - array['sourceId','sourceVersion']; end if;
  if target_source=target_id then raise exception 'THEPATH_INVALID'; end if;
  if target_source is not null and not exists(select 1 from public.thepath_columns where id=target_source and status='published') then raise exception 'THEPATH_CONFLICT'; end if;
  select * into row_before from public.thepath_columns where id=target_id for update;
  is_existing := found;
  if is_existing and not private.thepath_is_editor() and row_before.owner_id<>auth.uid() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
  if is_existing and (p_expected_version is null or row_before.version<>p_expected_version) then raise exception 'THEPATH_CONFLICT'; end if;
  if not is_existing and p_expected_version is not null then raise exception 'THEPATH_CONFLICT'; end if;
  if p_draft_id is not null then
    select * into revision from public.thepath_columns where id=p_draft_id and status='draft' and source_id=target_id for update;
    if not found or p_draft_version is null or revision.version<>p_draft_version then raise exception 'THEPATH_CONFLICT'; end if;
  end if;
  if is_existing then
    update public.thepath_columns set status=target_status,doc=clean,source_id=target_source,
      version=row_before.version+1,updated_at=clock_timestamp(),
      published_at=case when target_status='published' then coalesce(row_before.published_at,now()) else null end
    where id=target_id returning * into saved;
  else
    insert into public.thepath_columns(id,status,doc,source_id,owner_id,created_at,published_at)
    values(target_id,target_status,clean,target_source,auth.uid(),coalesce(nullif(p_doc->>'createdAt','')::timestamptz,now()),
      case when target_status='published' then coalesce(nullif(p_doc->>'publishedAt','')::timestamptz,now()) else null end)
    returning * into saved;
  end if;
  if p_draft_id is not null then delete from public.thepath_columns where id=p_draft_id; end if;
  return saved;
exception when unique_violation then raise exception 'THEPATH_CONFLICT';
end;
$$;
revoke all on function public.thepath_save_column(jsonb,integer,uuid,integer) from public,anon,authenticated;
grant execute on function public.thepath_save_column(jsonb,integer,uuid,integer) to authenticated;

create or replace function public.thepath_delete_column(p_id uuid,p_expected_version integer) returns void
language plpgsql security invoker set search_path = ''
as $$
declare current_version integer;
begin
  if auth.uid() is null or not private.thepath_can_write() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
  select version into current_version from public.thepath_columns where id=p_id for update;
  if not found or current_version is distinct from p_expected_version then raise exception 'THEPATH_CONFLICT'; end if;
  delete from public.thepath_columns where id=p_id;
end;
$$;
revoke all on function public.thepath_delete_column(uuid,integer) from public,anon,authenticated;
grant execute on function public.thepath_delete_column(uuid,integer) to authenticated;
