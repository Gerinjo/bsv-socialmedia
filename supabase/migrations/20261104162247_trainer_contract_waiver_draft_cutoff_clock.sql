-- Evaluate the cutoff only after waiting for the serialized contract operation.
do $migration$
declare definition text;needle text:=E'perform pg_advisory_xact_lock(7041956);\n if act=';
begin
 select pg_get_functiondef('public.trainer_contract_portal_request(uuid,jsonb)'::regprocedure) into definition;
 if position(needle in definition)=0 then raise exception 'Unexpected waiver draft RPC definition';end if;
 definition:=replace(definition,needle,E'perform pg_advisory_xact_lock(7041956);\n stamp:=clock_timestamp();today:=(stamp at time zone ''Europe/Berlin'')::date;\n if act=');
 execute definition;
end $migration$;
