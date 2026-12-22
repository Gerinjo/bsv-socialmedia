begin;
set local role service_role;
do $test$
declare
  design jsonb := '{"theme_key":"christmas","color_scheme":{"background":"#071f16","panel":"#164f32","primary":"#91C82F","accent":"#f4d638","muted":"#a8cbb4","surface":"#f4f1e8","ink":"#10251a"}}';
  changed jsonb := jsonb_set(design, '{theme_key}', '"winter"');
  invalid jsonb;
  bad_key text;
  client text;
begin
  if public.email_brand_snapshot(repeat('a',64), design) is distinct from design then raise exception 'Initial selection lost'; end if;
  if public.email_brand_snapshot(repeat('A',64), changed) is distinct from design then raise exception 'Theme changed on retry'; end if;
  if public.email_brand_snapshot(repeat('a',64), null) is distinct from design then raise exception 'Outage changed saved design'; end if;
  if public.email_brand_snapshot(repeat('b',64), null) is distinct from 'null'::jsonb then raise exception 'SQL null not stored'; end if;
  if public.email_brand_snapshot(repeat('c',64), 'null') is distinct from 'null'::jsonb then raise exception 'JSON null not stored'; end if;
  if public.email_brand_snapshot(repeat('b',64), changed) is distinct from 'null'::jsonb
    or public.email_brand_snapshot(repeat('c',64), changed) is distinct from 'null'::jsonb then raise exception 'Legacy fallback changed on retry'; end if;

  foreach bad_key in array array[null, repeat('d',63), repeat('d',65), repeat('z',64)] loop
    begin
      perform public.email_brand_snapshot(bad_key, design);
      raise exception 'Invalid key accepted';
    exception when check_violation or not_null_violation then null;
    end;
  end loop;
  foreach invalid in array array[
    '{}'::jsonb, '[]'::jsonb, '"null"'::jsonb, design - 'theme_key', design - 'color_scheme',
    design || '{"recipient":"forbidden"}', design || '{"theme_key":"unknown"}', design || '{"theme_key":null}',
    design || '{"color_scheme":[]}', design #- '{color_scheme,ink}',
    jsonb_set(design,'{color_scheme,extra}','"#123456"'),
    jsonb_set(design,'{color_scheme,muted}','null'),
    jsonb_set(design,'{color_scheme,panel}','"#123456;background:url(x)"'),
    jsonb_set(design,'{color_scheme,primary}','"#123"')
  ] loop
    begin
      perform public.email_brand_snapshot(repeat('d',64), invalid);
      raise exception 'Invalid brand accepted';
    exception when check_violation then null;
    end;
  end loop;

  insert into private.email_brand_snapshots(key_hash, brand, created_at) values
    (repeat('e',64), design, now()-interval '48 hours'), (repeat('f',64), design, now()-interval '47 hours');
  if public.email_brand_snapshot(repeat('e',64), changed) is distinct from changed then raise exception 'Expired design retained'; end if;
  if public.email_brand_snapshot(repeat('f',64), changed) is distinct from design then raise exception 'Design expired too soon'; end if;
  if not (select relrowsecurity from pg_class where oid = 'private.email_brand_snapshots'::regclass)
    or (select prosecdef from pg_proc where oid = 'public.email_brand_snapshot(text,jsonb)'::regprocedure)
    then raise exception 'Expected RLS and security invoker'; end if;
  foreach client in array array['anon','authenticated'] loop
    if has_function_privilege(client,'public.email_brand_snapshot(text,jsonb)','execute')
      or has_table_privilege(client,'private.email_brand_snapshots','select,insert,update,delete')
      then raise exception 'Unexpected client access'; end if;
  end loop;
end $test$;
rollback;
select 'PASS: email brand snapshots, legacy fallback, validation, expiry and restricted access' as test;
