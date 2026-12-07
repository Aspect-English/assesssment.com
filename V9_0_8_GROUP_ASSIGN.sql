begin;
create or replace function public.hw_v804_assign(p_student uuid,p_set integer,p_opens timestamptz,p_due timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a uuid; r record; picked uuid; n integer:=0; k integer; t text; g record; member uuid; groups_needed integer;
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 if p_student is null or p_set not between 1 and 15 or p_opens is null or p_due is null or p_due<=p_opens then raise exception 'Invalid assignment parameters'; end if;
 if not exists(select 1 from public.profiles where id=p_student and lower(role)='student' and lower(coalesce(status,'active')) not in ('disabled','inactive','suspended')) then raise exception 'Student profile not found or inactive'; end if;
 if not exists(select 1 from public.hw_v804_access where user_id=p_student and enabled and valid_until>now() and valid_until>=p_due) then raise exception 'Student entitlement missing or expires before due date'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student::text,804));
 if exists(select 1 from public.hw_v804_assignments where student_id=p_student and set_number=p_set) then raise exception 'Homework already assigned to this student'; end if;
 insert into public.hw_v804_assignments(student_id,set_number,opens_at,due_at) values(p_student,p_set,p_opens,p_due) returning id into a;
 for r in select section_type,part,question_count from public.hw_set_parts where set_number=p_set order by section_type,part loop
  if r.question_count<1 then raise exception 'All Parts require at least one question'; end if;
  t:=case when r.section_type='speaking' then (array['read_aloud','describe_picture','respond_question','respond_information','express_opinion'])[r.part]
    else (array['write_sentence','respond_written_request','opinion_essay'])[r.part] end;
  if t is null then raise exception 'Invalid part % %',r.section_type,r.part; end if;
  if r.section_type='speaking' and r.part in (3,4) then
   -- Existing rules count individual questions, not groups. Reject ambiguous configurations.
   if r.question_count % 3 <> 0 then raise exception 'Speaking Part % requires a multiple of 3 questions (one complete group)',r.part; end if;
   groups_needed:=r.question_count/3;
   for k in 1..groups_needed loop
    select x.ids into g from (
     select regexp_replace(q.question_code,'-Q[0-9]+$','') as prefix,
       array_agg(q.id order by substring(q.question_code from '-Q([0-9]+)$')::integer) as ids
     from public.question_bank q
     where q.section_type='speaking' and q.question_type=t
       and q.question_code like ('SPK-P'||r.part||'-%')
       and q.question_code ~ '-Q[0-9]+$'
       and lower(coalesce(q.status,'')) in ('active','published','enabled')
       and not exists(select 1 from public.hw_v804_allocations h where h.student_id=p_student and h.question_id=q.id)
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3 and count(distinct q.passage)=1 and min(length(trim(q.passage)))>0
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or count(*) filter(where nullif(trim(q.image_url),'') is not null)>0)
    ) x order by random() limit 1;
    if not found then raise exception 'Insufficient complete groups: Speaking Part % (group % of %)',r.part,k,groups_needed; end if;
    foreach member in array g.ids loop
     n:=n+1;
     insert into public.hw_v804_allocations(assignment_id,student_id,question_id,section_type,part,position) values(a,p_student,member,r.section_type,r.part,n);
    end loop;
   end loop;
   continue;
  end if;
  for k in 1..r.question_count loop
   select q.id into picked from public.question_bank q
    where q.section_type=r.section_type and q.question_type=t
      and lower(coalesce(q.status,'')) in ('active','published','enabled')
      and not exists(select 1 from public.hw_v804_allocations x where x.student_id=p_student and x.question_id=q.id)
      and not exists(select 1 from public.hw_v804_allocations x where x.assignment_id=a and x.question_id=q.id)
    order by random() limit 1;
   if picked is null then raise exception 'Insufficient questions: % Part % (requested %)',r.section_type,r.part,r.question_count; end if;
   n:=n+1;
   insert into public.hw_v804_allocations(assignment_id,student_id,question_id,section_type,part,position) values(a,p_student,picked,r.section_type,r.part,n);
  end loop;
 end loop;
 if n=0 then raise exception 'No rules for Homework %',p_set; end if;
 return a;
end $$;
revoke all on function public.hw_v804_assign(uuid,integer,timestamptz,timestamptz) from public;
grant execute on function public.hw_v804_assign(uuid,integer,timestamptz,timestamptz) to authenticated;

commit;
