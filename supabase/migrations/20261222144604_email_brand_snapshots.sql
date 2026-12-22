-- Only a digest and public design settings. JSON null freezes the legacy design.
create schema if not exists private;
grant usage on schema private to service_role;
create table private.email_brand_snapshots (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  brand jsonb not null check (
    case
      when brand = 'null'::jsonb then true
      when jsonb_typeof(brand) = 'object' and jsonb_typeof(brand->'color_scheme') = 'object' then (
        brand - array['theme_key','color_scheme'] = '{}'::jsonb
        and brand->>'theme_key' in ('football','christmas','easter','summer','girls_day','winter')
        and (brand->'color_scheme') - array['background','panel','primary','accent','muted','surface','ink'] = '{}'::jsonb
        and brand #>> '{color_scheme,background}' ~ '^#[0-9a-fA-F]{6}$'
        and brand #>> '{color_scheme,panel}' ~ '^#[0-9a-fA-F]{6}$'
        and brand #>> '{color_scheme,primary}' ~ '^#[0-9a-fA-F]{6}$'
        and brand #>> '{color_scheme,accent}' ~ '^#[0-9a-fA-F]{6}$'
        and brand #>> '{color_scheme,muted}' ~ '^#[0-9a-fA-F]{6}$'
        and brand #>> '{color_scheme,surface}' ~ '^#[0-9a-fA-F]{6}$'
        and brand #>> '{color_scheme,ink}' ~ '^#[0-9a-fA-F]{6}$'
      ) is true
      else false
    end
  ),
  created_at timestamptz not null default now()
);
create index email_brand_snapshots_created_at_idx on private.email_brand_snapshots(created_at);
alter table private.email_brand_snapshots enable row level security;
revoke all on private.email_brand_snapshots from public, anon, authenticated;
grant select, insert, update (brand), delete on private.email_brand_snapshots to service_role;

create function public.email_brand_snapshot(snapshot_key text, candidate jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare saved jsonb;
begin
  delete from private.email_brand_snapshots where created_at <= now() - interval '48 hours';
  -- Concurrent first attempts must agree. Retries never extend the retention window.
  insert into private.email_brand_snapshots as stored (key_hash, brand)
  values (lower(snapshot_key), coalesce(candidate, 'null'::jsonb))
  on conflict (key_hash) do update set brand = stored.brand
  returning brand into saved;
  return saved;
end $$;
revoke all on function public.email_brand_snapshot(text,jsonb) from public, anon, authenticated;
grant execute on function public.email_brand_snapshot(text,jsonb) to service_role;
