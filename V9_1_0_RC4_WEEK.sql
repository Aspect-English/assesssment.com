begin;
create or replace function public.v9104_bank(p_set integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; t text; units jsonb; result jsonb:='[]'::jsonb; needed integer;
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 if p_set is null or p_set not between 1 and 15 then raise exception 'Invalid week'; end if;
 for r in select v.section_type,v.part,coalesce(h.question_count,0) as question_count from (values ('speaking',1),('speaking',2),('speaking',3),('speaking',4),('speaking',5),('writing',1),('writing',2),('writing',3)) v(section_type,part) left join public.hw_set_parts h on h.set_number=p_set and h.section_type=v.section_type and h.part=v.part order by v.section_type,v.part loop
 
 t:=case when r.section_type='speaking' then (array['read_aloud','describe_picture','respond_question','respond_information','express_opinion'])[r.part] else (array['write_sentence','respond_written_request','opinion_essay'])[r.part] end;
 if t is null then raise exception 'Invalid part'; end if;
 needed:=r.question_count;
 if r.section_type='speaking' and r.part in (3,4) then
 
 needed:=needed/3;
 select coalesce(jsonb_agg(to_jsonb(x.ids) order by x.prefix),'[]'::jsonb) into units from (
     select regexp_replace(q.question_code,'-Q[0-9]+$','') as prefix,
       array_agg(q.id order by substring(q.question_code from '-Q([0-9]+)$')::integer) as ids
     from public.question_bank q
     where q.section_type='speaking' and q.question_type=t
       and q.question_code like ('SPK-P'||r.part||'-%')
       and q.question_code ~ '-Q[0-9]+$'
       and lower(coalesce(q.status,'')) in ('active','published','enabled')
       
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3
       and (r.part<>3 or (count(distinct q.passage)=1 and count(*) filter(where nullif(trim(q.passage),'') is not null)=3))
       and count(*) filter(where nullif(trim(q.audio_url),'') is not null)=3
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or (count(distinct q.image_url)=1 and count(*) filter(where nullif(trim(q.image_url),'') is not null)=3))
) x;
 else
 select coalesce(jsonb_agg(jsonb_build_array(q.id) order by q.question_code,q.id),'[]'::jsonb) into units from public.question_bank q where q.section_type=r.section_type and q.question_type=t and lower(coalesce(q.status,'')) in ('active','published','enabled') ;
 end if;
 result:=result||jsonb_build_array(jsonb_build_object('section',r.section_type,'part',r.part,'needed',needed,'units',units));
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No rules'; end if;
 return jsonb_build_object('parts',result,'questions',(select coalesce(jsonb_object_agg(q.id::text,jsonb_build_object('code',q.question_code,'title',q.title,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url)),'{}'::jsonb) from public.question_bank q where q.id in (select (i #>> '{}')::uuid from jsonb_array_elements(result) p cross join lateral jsonb_array_elements(p->'units') u cross join lateral jsonb_array_elements(u) i)));
end $$;
create table if not exists public.v9104_week_templates (week integer primary key check(week between 1 and 15), selection jsonb not null, updated_at timestamptz not null default now());
alter table public.v9104_week_templates enable row level security;
revoke all on public.v9104_week_templates from public,anon,authenticated;
create or replace function public.v9104_load(p_set integer) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 return (select selection from public.v9104_week_templates where week=p_set);
end $$;
create or replace function public.v9104_save(p_set integer,p_selection jsonb) returns void language plpgsql security definer set search_path='' as $$
declare plan jsonb; r jsonb; u jsonb; chosen jsonb; n integer:=0;
begin
 plan:=public.v9104_bank(p_set);
 if jsonb_typeof(p_selection) is distinct from 'object' then raise exception 'Invalid selection'; end if;
 for r in select value from jsonb_array_elements(plan->'parts') loop
 chosen:=p_selection->((r->>'section')||':'||(r->>'part'));
 if jsonb_typeof(chosen) is distinct from 'array' then raise exception 'Missing selection'; end if;
 if (select count(*) from jsonb_array_elements(chosen)) <> (select count(distinct value) from jsonb_array_elements(chosen)) then raise exception 'Duplicate unit'; end if;
 for u in select value from jsonb_array_elements(chosen) loop
 if not exists(select 1 from jsonb_array_elements(r->'units') x where x.value=u) then raise exception 'Selection no longer eligible'; end if;
 n:=n+jsonb_array_length(u);
 end loop; end loop;
 if n=0 then raise exception 'Select at least one question'; end if;
 insert into public.v9104_week_templates(week,selection) values(p_set,p_selection) on conflict(week) do update set selection=excluded.selection,updated_at=now();
end $$;
revoke all on function public.v9104_bank(integer),public.v9104_load(integer),public.v9104_save(integer,jsonb) from public,anon;
grant execute on function public.v9104_bank(integer),public.v9104_load(integer),public.v9104_save(integer,jsonb) to authenticated;
commit;
