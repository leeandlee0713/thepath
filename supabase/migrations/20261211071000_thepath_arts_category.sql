-- Categories: politics, society, sports, arts. CULTURE becomes ARTS.
create or replace function public.thepath_valid_document(d jsonb, s text) returns boolean
language plpgsql immutable security invoker set search_path = ''
as $$
declare b jsonb; t jsonb; r jsonb;
begin
  if jsonb_typeof(d) is distinct from 'object' or s not in ('draft','published') then return false; end if;
  if d->>'category' is null or d->>'category' not in ('politics','society','sports','arts') then return false; end if;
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
    if b ? 'runs' then
      if b->>'type'='image' or jsonb_typeof(b->'runs') is distinct from 'array' or jsonb_array_length(b->'runs')>5000 then return false; end if;
      for r in select value from jsonb_array_elements(b->'runs') loop
        if jsonb_typeof(r->'text') is distinct from 'string' or r->>'font' is null or r->>'font' not in ('sans','serif','mono')
          or jsonb_typeof(r->'size') is distinct from 'number' or (r->>'size')::numeric<12 or (r->>'size')::numeric>48
          or jsonb_typeof(r->'color') is distinct from 'string' or r->>'color' !~ '^#[0-9a-fA-F]{6}$'
          or jsonb_typeof(r->'bold') is distinct from 'boolean' then return false; end if;
      end loop;
      if b->>'text' is distinct from (select coalesce(string_agg(value->>'text','' order by ord),'') from jsonb_array_elements(b->'runs') with ordinality as x(value,ord)) then return false; end if;
    end if;
  end loop;
  if s = 'published' then
    if btrim(d->>'title') = '' or btrim(d->>'author') = '' or coalesce(d#>>'{cover,src}','') = '' then return false; end if;
    if not exists (select 1 from jsonb_array_elements(d->'blocks') x where x->>'type' = 'p' and btrim(x->>'text') <> '') then return false; end if;
  end if;
  return true;
end;
$$;
revoke all on function public.thepath_valid_document(jsonb,text) from public, anon, authenticated;
grant execute on function public.thepath_valid_document(jsonb,text) to authenticated;

update public.thepath_columns set doc=jsonb_set(doc,'{category}','"arts"'),version=version+1,updated_at=clock_timestamp() where doc->>'category'='culture';
