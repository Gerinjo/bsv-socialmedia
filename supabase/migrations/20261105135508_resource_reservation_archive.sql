begin;
-- Archive by return time, without moving or deleting reservation records.
-- Keep the existing service-role-only, SECURITY INVOKER API and bus lock.
do $migration$
declare
 definition text;
 permissions text:=$old$'canManage',is_admin or case when b.booking_kind='event' then b.created_by=actor else b.team_id=any(own_teams) end$old$;
 period_filter text:=$old$where b.cancelled_at is null and b.starts_at<to_date::timestamp at time zone 'Europe/Berlin' and b.ends_at>from_date::timestamp at time zone 'Europe/Berlin'$old$;
 guard text:=$old$   if not is_admin and not (case when booking_row.booking_kind='event' then booking_row.created_by=actor else coalesce(booking_row.team_id=any(own_teams),false) end) then$old$;
begin
 definition:=pg_get_functiondef('public.resource_request(uuid,jsonb)'::regprocedure);
 if position(permissions in definition)=0 or position(period_filter in definition)=0 or position(guard in definition)=0 then
  raise exception 'Ressourcenfunktion wurde geändert. Archivmigration prüfen.';
 end if;
 definition:=replace(definition,permissions,$new$'archived',b.ends_at<=clock_timestamp(),'canManage',is_admin or (b.ends_at>clock_timestamp() and case when b.booking_kind='event' then b.created_by=actor else b.team_id=any(own_teams) end)$new$);
 -- Reservation lists span all months; the match calendar keeps its month filter.
 definition:=replace(definition,period_filter,'where b.cancelled_at is null');
 definition:=replace(definition,guard,$new$   if booking_row.ends_at<=clock_timestamp() then
    if not is_admin then return jsonb_build_object('error','Archivierte Reservierungen können nur Systemadmins freigeben.','status',403);end if;
    if act='reschedule' then return jsonb_build_object('error','Archivierte Reservierungen können nicht zeitlich geändert werden.','status',409);end if;
   end if;
$new$||guard);
 execute definition;
end $migration$;
commit;
