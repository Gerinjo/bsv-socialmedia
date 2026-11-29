begin;
create table public.club_events (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 1 and 180),
 description text not null default '' check(length(description)<=10000),
 location text not null default '' check(length(location)<=200),
 calendar_group text not null check(calendar_group in ('meetings','youth-events','spieltage','foerderverein')),
 event_type text not null check(event_type in ('meeting','tournament','matchday','flea_market','camp','celebration','other')),
 status text not null default 'draft' check(status in ('draft','published','cancelled')),
 date date not null,end_date date not null,
 all_day boolean not null default true,start_time text not null default '',end_time text not null default '',
 team_types text[] not null default '{}',registration_url text not null default '' check(length(registration_url)<=1500 and (registration_url='' or registration_url ~ '^https?://')),
 image_alt text not null default '' check(length(image_alt)<=300),image_path text,public_image_path text,
 legacy_id text unique,version integer not null default 1 check(version>0),
 created_by uuid references auth.users(id) on delete set null,updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(end_date>=date),
 check(team_types<@array['men','women','A','B','C','D','E','F','G','girls_A','girls_B','girls_C','girls_D','girls_E','girls_F','girls_G','schools']::text[]),
 check((all_day and start_time='' and end_time='') or (not all_day and start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and (end_date>date or end_time>start_time)))
);
alter table public.club_events enable row level security;
revoke all on public.club_events from public,anon,authenticated;
grant select,insert,update,delete on public.club_events to service_role;
create index club_events_published_date on public.club_events(date,start_time) where status='published';
-- Draft originals remain private; only approved copies receive permanent URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('club-event-images','club-event-images',false,5242880,array['image/jpeg','image/png','image/webp']),
 ('club-event-public','club-event-public',true,5242880,array['image/jpeg','image/png','image/webp']);
commit;
