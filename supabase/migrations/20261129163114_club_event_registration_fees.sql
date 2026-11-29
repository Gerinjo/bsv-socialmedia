begin;
alter table public.club_events
 add column registration_required boolean,
 add column fee_text text not null default '' check(length(fee_text)<=500);
comment on column public.club_events.registration_required is 'NULL means not yet specified; false explicitly means no registration required.';
comment on column public.club_events.fee_text is 'Public fee description. Empty means unspecified, never free by default.';
commit;
