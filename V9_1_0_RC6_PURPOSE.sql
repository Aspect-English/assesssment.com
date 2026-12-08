begin;
alter table public.question_bank add column if not exists purpose text not null default 'unclassified' check (purpose in ('unclassified','assessment','mock','homework','shared'));
create or replace function public.v9082_candidates(p_student uuid,p_set integer,p_opens timestamptz,p_due timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; t text; units jsonb; result jsonb:='[]'::jsonb; needed integer;
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 if p_student is null or p_set not between 1 and 15 or p_opens is null or p_due is null or p_due<=p_opens then raise exception 'Invalid assignment parameters'; end if;
 if not exists(select 1 from public.profiles where id=p_student and lower(role)='student' and lower(coalesce(status,'active')) not in ('disabled','inactive','suspended')) then raise exception 'Student profile not found or inactive'; end if;
 if not exists(select 1 from public.hw_v804_access where user_id=p_student and enabled and valid_until>now() and valid_until>=p_due) then raise exception 'Student entitlement missing or expires before due date'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student::text,804));
 if exists(select 1 from public.hw_v804_assignments where student_id=p_student and set_number=p_set and status<>'cancelled') then raise exception 'Homework already assigned to this student'; end if;
 for r in select section_type,part,question_count from public.hw_set_parts where set_number=p_set order by section_type,part loop
 if r.question_count<1 then raise exception 'Invalid question count'; end if;
 t:=case when r.section_type='speaking' then (array['read_aloud','describe_picture','respond_question','respond_information','express_opinion'])[r.part] else (array['write_sentence','respond_written_request','opinion_essay'])[r.part] end;
 if t is null then raise exception 'Invalid part'; end if;
 needed:=r.question_count;
 if r.section_type='speaking' and r.part in (3,4) then
 if needed%3<>0 then raise exception 'Group count must be multiple of 3'; end if;
 needed:=needed/3;
 select coalesce(jsonb_agg(to_jsonb(x.ids) order by x.prefix),'[]'::jsonb) into units from (
     select regexp_replace(q.question_code,'-Q[0-9]+$','') as prefix,
       array_agg(q.id order by substring(q.question_code from '-Q([0-9]+)$')::integer) as ids
     from public.question_bank q
     where q.section_type='speaking' and q.question_type=t
       and q.question_code like ('SPK-P'||r.part||'-%')
       and q.question_code ~ '-Q[0-9]+$'
       and lower(coalesce(q.status,'')) in ('active','published','enabled') and q.purpose in ('homework','shared')
       and not public.v9083_used(p_student,q.id)
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3
       and (r.part<>3 or (count(distinct q.passage)=1 and count(*) filter(where nullif(trim(q.passage),'') is not null)=3))
       and count(*) filter(where nullif(trim(q.audio_url),'') is not null)=3
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or (count(distinct q.image_url)=1 and count(*) filter(where nullif(trim(q.image_url),'') is not null)=3))
) x;
 else
 select coalesce(jsonb_agg(jsonb_build_array(q.id) order by q.question_code,q.id),'[]'::jsonb) into units from public.question_bank q where q.section_type=r.section_type and q.question_type=t and lower(coalesce(q.status,'')) in ('active','published','enabled') and q.purpose in ('homework','shared') and not public.v9083_used(p_student,q.id);
 end if;
 result:=result||jsonb_build_array(jsonb_build_object('section',r.section_type,'part',r.part,'needed',needed,'units',units));
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No rules'; end if;
 return jsonb_build_object('parts',result,'questions',(select coalesce(jsonb_object_agg(q.id::text,jsonb_build_object('code',q.question_code,'title',q.title,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url)),'{}'::jsonb) from public.question_bank q where q.id in (select (i #>> '{}')::uuid from jsonb_array_elements(result) p cross join lateral jsonb_array_elements(p->'units') u cross join lateral jsonb_array_elements(u) i)));
end $$;
create or replace function public.v9102_candidates(p_student uuid,p_set integer,p_opens timestamptz,p_due timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; t text; units jsonb; result jsonb:='[]'::jsonb; needed integer;
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 if p_student is null or p_set not between 1 and 15 or p_opens is null or p_due is null or p_due<=p_opens or p_due<=now() then raise exception 'Invalid assignment parameters'; end if;
 if not exists(select 1 from public.profiles where id=p_student and lower(role)='student' and lower(coalesce(status,'active')) not in ('disabled','inactive','suspended')) then raise exception 'Student profile not found or inactive'; end if;
 if not exists(select 1 from public.hw_v804_access where user_id=p_student and enabled and valid_until>now() and valid_until>=p_due) then raise exception 'Student entitlement missing or expires before due date'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student::text,804));
 if exists(select 1 from public.hw_v804_assignments where student_id=p_student and set_number=p_set and status<>'cancelled') then raise exception 'Homework already assigned to this student'; end if;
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
       and lower(coalesce(q.status,'')) in ('active','published','enabled') and q.purpose in ('homework','shared')
       and not public.v9083_used(p_student,q.id)
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3
       and (r.part<>3 or (count(distinct q.passage)=1 and count(*) filter(where nullif(trim(q.passage),'') is not null)=3))
       and count(*) filter(where nullif(trim(q.audio_url),'') is not null)=3
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or (count(distinct q.image_url)=1 and count(*) filter(where nullif(trim(q.image_url),'') is not null)=3))
) x;
 else
 select coalesce(jsonb_agg(jsonb_build_array(q.id) order by q.question_code,q.id),'[]'::jsonb) into units from public.question_bank q where q.section_type=r.section_type and q.question_type=t and lower(coalesce(q.status,'')) in ('active','published','enabled') and q.purpose in ('homework','shared') and not public.v9083_used(p_student,q.id);
 end if;
 result:=result||jsonb_build_array(jsonb_build_object('section',r.section_type,'part',r.part,'needed',needed,'units',units));
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No rules'; end if;
 return jsonb_build_object('parts',result,'questions',(select coalesce(jsonb_object_agg(q.id::text,jsonb_build_object('code',q.question_code,'title',q.title,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url)),'{}'::jsonb) from public.question_bank q where q.id in (select (i #>> '{}')::uuid from jsonb_array_elements(result) p cross join lateral jsonb_array_elements(p->'units') u cross join lateral jsonb_array_elements(u) i)));
end $$;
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
       and lower(coalesce(q.status,'')) in ('active','published','enabled') and q.purpose in ('homework','shared')
       
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3
       and (r.part<>3 or (count(distinct q.passage)=1 and count(*) filter(where nullif(trim(q.passage),'') is not null)=3))
       and count(*) filter(where nullif(trim(q.audio_url),'') is not null)=3
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or (count(distinct q.image_url)=1 and count(*) filter(where nullif(trim(q.image_url),'') is not null)=3))
) x;
 else
 select coalesce(jsonb_agg(jsonb_build_array(q.id) order by q.question_code,q.id),'[]'::jsonb) into units from public.question_bank q where q.section_type=r.section_type and q.question_type=t and lower(coalesce(q.status,'')) in ('active','published','enabled') and q.purpose in ('homework','shared') ;
 end if;
 result:=result||jsonb_build_array(jsonb_build_object('section',r.section_type,'part',r.part,'needed',needed,'units',units));
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No rules'; end if;
 return jsonb_build_object('parts',result,'questions',(select coalesce(jsonb_object_agg(q.id::text,jsonb_build_object('code',q.question_code,'title',q.title,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url)),'{}'::jsonb) from public.question_bank q where q.id in (select (i #>> '{}')::uuid from jsonb_array_elements(result) p cross join lateral jsonb_array_elements(p->'units') u cross join lateral jsonb_array_elements(u) i)));
end $$;
create or replace function public.v9083_guard_allocation() returns trigger language plpgsql security definer set search_path='' as $$
begin
perform pg_advisory_xact_lock(hashtextextended(new.student_id::text,804));
if not exists(select 1 from public.question_bank q where q.id=new.question_id and q.purpose in ('homework','shared')) then raise exception 'Question purpose not eligible for homework'; end if;
if public.v9083_used(new.student_id,new.question_id) then raise exception 'Duplicate question'; end if;
return new;
end $$;
commit;
