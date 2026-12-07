begin;
create or replace function public.v9082_candidates(p_student uuid,p_set integer,p_opens timestamptz,p_due timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; t text; units jsonb; result jsonb:='[]'::jsonb; needed integer;
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 if p_student is null or p_set not between 1 and 15 or p_opens is null or p_due is null or p_due<=p_opens then raise exception 'Invalid assignment parameters'; end if;
 if not exists(select 1 from public.profiles where id=p_student and lower(role)='student' and lower(coalesce(status,'active')) not in ('disabled','inactive','suspended')) then raise exception 'Student profile not found or inactive'; end if;
 if not exists(select 1 from public.hw_v804_access where user_id=p_student and enabled and valid_until>now() and valid_until>=p_due) then raise exception 'Student entitlement missing or expires before due date'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student::text,804));
 if exists(select 1 from public.hw_v804_assignments where student_id=p_student and set_number=p_set) then raise exception 'Homework already assigned to this student'; end if;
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
       and lower(coalesce(q.status,'')) in ('active','published','enabled')
       and not exists(select 1 from public.hw_v804_allocations h where h.student_id=p_student and h.question_id=q.id)
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3
       and (r.part<>3 or (count(distinct q.passage)=1 and count(*) filter(where nullif(trim(q.passage),'') is not null)=3))
       and count(*) filter(where nullif(trim(q.audio_url),'') is not null)=3
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or (count(distinct q.image_url)=1 and count(*) filter(where nullif(trim(q.image_url),'') is not null)=3))
) x;
 else
 select coalesce(jsonb_agg(jsonb_build_array(q.id) order by q.question_code,q.id),'[]'::jsonb) into units from public.question_bank q where q.section_type=r.section_type and q.question_type=t and lower(coalesce(q.status,'')) in ('active','published','enabled') and not exists(select 1 from public.hw_v804_allocations h where h.student_id=p_student and h.question_id=q.id);
 end if;
 result:=result||jsonb_build_array(jsonb_build_object('section',r.section_type,'part',r.part,'needed',needed,'units',units));
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No rules'; end if;
 return jsonb_build_object('parts',result,'questions',(select coalesce(jsonb_object_agg(q.id::text,jsonb_build_object('code',q.question_code,'title',q.title,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url)),'{}'::jsonb) from public.question_bank q where q.id in (select (i #>> '{}')::uuid from jsonb_array_elements(result) p cross join lateral jsonb_array_elements(p->'units') u cross join lateral jsonb_array_elements(u) i)));
end $$;
create or replace function public.v9082_confirm(p_student uuid,p_set integer,p_opens timestamptz,p_due timestamptz,p_selection jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare plan jsonb; r jsonb; u jsonb; i jsonb; chosen jsonb; a uuid; n integer:=0; seen jsonb:='[]'::jsonb;
begin
 plan:=public.v9082_candidates(p_student,p_set,p_opens,p_due);
 if jsonb_typeof(p_selection) is distinct from 'object' then raise exception 'Invalid selection'; end if;
 insert into public.hw_v804_assignments(student_id,set_number,opens_at,due_at) values(p_student,p_set,p_opens,p_due) returning id into a;
 for r in select value from jsonb_array_elements(plan->'parts') loop
 chosen:=p_selection->((r->>'section')||':'||(r->>'part'));
 if jsonb_typeof(chosen) is distinct from 'array' then raise exception 'Missing selection'; end if;
 if jsonb_array_length(chosen)<>(r->>'needed')::integer then raise exception 'Wrong selection count'; end if;
 for u in select value from jsonb_array_elements(chosen) loop
 if not exists(select 1 from jsonb_array_elements(r->'units') x where x.value=u) then raise exception 'Selection no longer eligible'; end if;
 for i in select value from jsonb_array_elements(u) loop
 if seen @> jsonb_build_array(i) then raise exception 'Duplicate question'; end if;
 seen:=seen||jsonb_build_array(i); n:=n+1;
 insert into public.hw_v804_allocations(assignment_id,student_id,question_id,section_type,part,position) values(a,p_student,(i #>> '{}')::uuid,r->>'section',(r->>'part')::integer,n);
 end loop; end loop; end loop;
 return a;
end $$;
revoke all on function public.v9082_candidates(uuid,integer,timestamptz,timestamptz) from public,anon;
revoke all on function public.v9082_confirm(uuid,integer,timestamptz,timestamptz,jsonb) from public,anon;
grant execute on function public.v9082_candidates(uuid,integer,timestamptz,timestamptz) to authenticated;
grant execute on function public.v9082_confirm(uuid,integer,timestamptz,timestamptz,jsonb) to authenticated;
commit;
