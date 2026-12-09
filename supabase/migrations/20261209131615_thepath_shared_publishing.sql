create schema if not exists private;

create table private.thepath_admins (
  email text primary key check (email = lower(email)),
  active boolean not null default true
);
alter table private.thepath_admins enable row level security;
revoke all on private.thepath_admins from public, anon, authenticated;

-- A private, narrowly scoped lookup of a verified user's server-managed role.
create function private.thepath_is_editor() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from auth.users u join private.thepath_admins a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false) and a.active
  );
$$;
revoke all on function private.thepath_is_editor() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.thepath_is_editor() to authenticated;

create function public.thepath_editor_access() returns boolean
language sql stable security invoker set search_path = ''
as $$ select private.thepath_is_editor(); $$;
revoke all on function public.thepath_editor_access() from public, anon, authenticated;
grant execute on function public.thepath_editor_access() to authenticated;

create function public.thepath_valid_document(d jsonb, s text) returns boolean
language plpgsql immutable security invoker set search_path = ''
as $$
declare b jsonb; t jsonb;
begin
  if jsonb_typeof(d) is distinct from 'object' or s not in ('draft','published') then return false; end if;
  if d->>'category' is null or d->>'category' not in ('politics','world','society','arts') then return false; end if;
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

create table public.thepath_columns (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('draft','published')),
  doc jsonb not null,
  source_id uuid references public.thepath_columns(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  constraint thepath_document_valid check (public.thepath_valid_document(doc,status)),
  constraint thepath_document_size check (octet_length(doc::text) <= 12000000),
  constraint thepath_published_state check ((status='published' and published_at is not null and source_id is null) or (status='draft' and published_at is null))
);
create index thepath_columns_public_date on public.thepath_columns (published_at desc) where status='published';
create index thepath_columns_source on public.thepath_columns (source_id) where source_id is not null;
create index thepath_columns_owner on public.thepath_columns (owner_id);
create unique index thepath_one_revision on public.thepath_columns (source_id) where source_id is not null;
alter table public.thepath_columns enable row level security;
revoke all on public.thepath_columns from public, anon, authenticated;
grant select on public.thepath_columns to anon, authenticated;
grant insert,update,delete on public.thepath_columns to authenticated;
create policy thepath_public_read on public.thepath_columns for select to anon,authenticated using (status='published');
create policy thepath_editor_read on public.thepath_columns for select to authenticated using ((select private.thepath_is_editor()));
create policy thepath_editor_insert on public.thepath_columns for insert to authenticated with check ((select private.thepath_is_editor()) and owner_id=(select auth.uid()));
create policy thepath_editor_update on public.thepath_columns for update to authenticated using ((select private.thepath_is_editor())) with check ((select private.thepath_is_editor()));
create policy thepath_editor_delete on public.thepath_columns for delete to authenticated using ((select private.thepath_is_editor()));

create function public.thepath_save_column(p_doc jsonb,p_expected_version integer default null,p_draft_id uuid default null,p_draft_version integer default null)
returns public.thepath_columns language plpgsql security invoker set search_path = ''
as $$
declare target_id uuid; row_before public.thepath_columns; saved public.thepath_columns; revision public.thepath_columns;
  target_status text; target_source uuid; clean jsonb; is_existing boolean;
begin
  if auth.uid() is null or not private.thepath_is_editor() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
  if octet_length(p_doc::text)>12000000 then raise exception 'THEPATH_TOO_LARGE'; end if;
  target_id := (p_doc->>'id')::uuid; target_status := p_doc->>'status';
  if target_id is null or target_status is null or not public.thepath_valid_document(p_doc,target_status) then raise exception 'THEPATH_INVALID'; end if;
  clean := p_doc - array['id','status','createdAt','updatedAt','publishedAt','_version'];
  if target_status='draft' then target_source := nullif(p_doc->>'sourceId','')::uuid; else clean := clean - array['sourceId','sourceVersion']; end if;
  if target_source=target_id then raise exception 'THEPATH_INVALID'; end if;
  if target_source is not null and not exists(select 1 from public.thepath_columns where id=target_source and status='published') then raise exception 'THEPATH_CONFLICT'; end if;
  select * into row_before from public.thepath_columns where id=target_id for update;
  is_existing := found;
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

create function public.thepath_delete_column(p_id uuid,p_expected_version integer) returns void
language plpgsql security invoker set search_path = ''
as $$
declare current_version integer;
begin
  if auth.uid() is null or not private.thepath_is_editor() then raise exception 'THEPATH_FORBIDDEN' using errcode='42501'; end if;
  select version into current_version from public.thepath_columns where id=p_id for update;
  if not found or current_version is distinct from p_expected_version then raise exception 'THEPATH_CONFLICT'; end if;
  delete from public.thepath_columns where id=p_id;
end;
$$;
revoke all on function public.thepath_delete_column(uuid,integer) from public,anon,authenticated;
grant execute on function public.thepath_delete_column(uuid,integer) to authenticated;
