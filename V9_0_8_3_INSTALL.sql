begin;
-- Fail atomically if expected schema differs.
alter table public.hw_v804_assignments add column if not exists cancelled_at timestamptz, add column if not exists cancelled_by uuid, add column if not exists cancel_reason text;
alter table public.hw_v804_assignments drop constraint hw_v804_assignments_student_id_set_number_key;
create unique index v9083_one_live_week on public.hw_v804_assignments(student_id,set_number) where status <> 'cancelled';
alter table public.hw_v804_allocations drop constraint hw_v804_allocations_student_id_question_id_key;
create index v9083_question_history on public.hw_v804_allocations(student_id,question_id);
create or replace function public.v9083_used(s uuid,q uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.hw_v804_allocations l join public.hw_v804_assignments a on a.id=l.assignment_id where l.student_id=s and l.question_id=q and (a.status <> 'cancelled' or exists(select 1 from public.v904_recordings r where r.allocation_id=l.id) or exists(select 1 from public.v906_writing w where w.allocation_id=l.id) or exists(select 1 from public.v906_submissions z where z.assignment_id=a.id)));
$$;
revoke all on function public.v9083_used(uuid,uuid) from public,anon,authenticated;
create or replace function public.v9083_manage(p_id uuid,p_action text,p_reason text,p_opens timestamptz,p_due timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare a public.hw_v804_assignments%rowtype; sid uuid;
begin
if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
select student_id into sid from public.hw_v804_assignments where id=p_id;
if sid is null then raise exception 'Assignment not found'; end if;
perform pg_advisory_xact_lock(hashtextextended(sid::text,804));
select * into a from public.hw_v804_assignments where id=p_id for update;
if a.status='cancelled' then raise exception 'Already cancelled'; end if;
if p_action='cancel' then
 update public.hw_v804_assignments set status='cancelled',cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=left(coalesce(p_reason,''),1000) where id=p_id;
elsif p_action='dates' then
 if a.status not in ('assigned','in_progress') or p_opens is null or p_due is null or p_due<=p_opens or p_due<=now() then raise exception 'Invalid assignment dates'; end if;
 if not exists(select 1 from public.hw_v804_access where user_id=sid and enabled and valid_until>now() and valid_until>=p_due) then raise exception 'Student entitlement missing or expires before due date'; end if;
 update public.hw_v804_assignments set opens_at=p_opens,due_at=p_due where id=p_id;
else raise exception 'Invalid action'; end if;
end $$;
revoke all on function public.v9083_manage(uuid,text,text,timestamptz,timestamptz) from public,anon;
grant execute on function public.v9083_manage(uuid,text,text,timestamptz,timestamptz) to authenticated;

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
       and lower(coalesce(q.status,'')) in ('active','published','enabled')
       and not public.v9083_used(p_student,q.id)
     group by regexp_replace(q.question_code,'-Q[0-9]+$','')
     having count(*)=3
       and (r.part<>3 or (count(distinct q.passage)=1 and count(*) filter(where nullif(trim(q.passage),'') is not null)=3))
       and count(*) filter(where nullif(trim(q.audio_url),'') is not null)=3
       and array_agg(substring(q.question_code from '-Q([0-9]+)$')::integer order by substring(q.question_code from '-Q([0-9]+)$')::integer)=case when r.part=3 then array[5,6,7] else array[8,9,10] end
       and (r.part=3 or (count(distinct q.image_url)=1 and count(*) filter(where nullif(trim(q.image_url),'') is not null)=3))
) x;
 else
 select coalesce(jsonb_agg(jsonb_build_array(q.id) order by q.question_code,q.id),'[]'::jsonb) into units from public.question_bank q where q.section_type=r.section_type and q.question_type=t and lower(coalesce(q.status,'')) in ('active','published','enabled') and not public.v9083_used(p_student,q.id);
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
create or replace function public.hw_v804_assign(p_student uuid,p_set integer,p_opens timestamptz,p_due timestamptz) returns uuid language plpgsql security definer set search_path='' as $$
declare plan jsonb; r jsonb; chosen jsonb; selection jsonb:='{}'::jsonb;
begin
plan:=public.v9082_candidates(p_student,p_set,p_opens,p_due);
for r in select value from jsonb_array_elements(plan->'parts') loop
select coalesce(jsonb_agg(x.value),'[]'::jsonb) into chosen from (select value from jsonb_array_elements(r->'units') order by random() limit (r->>'needed')::integer) x;
selection:=selection||jsonb_build_object((r->>'section')||':'||(r->>'part'),chosen);
end loop;
return public.v9082_confirm(p_student,p_set,p_opens,p_due,selection);
end $$;
create or replace function public.v906_submit(w integer,s text) returns timestamptz language plpgsql security definer set search_path='' as $$
declare a uuid; ts timestamptz; begin
select id into a from public.hw_v804_assignments where student_id=auth.uid() and set_number=w and status<>'cancelled' for update;
if a is null or s not in ('speaking','writing') or not public.v904_allowed(a) then raise exception '作業權限無效'; end if;
if not exists(select 1 from public.hw_v804_allocations where assignment_id=a and section_type=s) or exists(select 1 from public.hw_v804_allocations l where l.assignment_id=a and l.section_type=s and ((s='speaking' and not exists(select 1 from public.v904_recordings r join storage.objects o on o.name=r.object_path and o.bucket_id='hw-v904-recordings' where r.allocation_id=l.id)) or (s='writing' and not exists(select 1 from public.v906_writing r where r.allocation_id=l.id)))) then raise exception '尚有未儲存題目'; end if;
insert into public.v906_submissions(assignment_id,section_type) values(a,s) on conflict do nothing;
select submitted_at into ts from public.v906_submissions where assignment_id=a and section_type=s;
if not exists(select 1 from public.hw_v804_allocations l where l.assignment_id=a and not exists(select 1 from public.v906_submissions z where z.assignment_id=a and z.section_type=l.section_type)) then update public.hw_v804_assignments set status='submitted' where id=a; end if; return ts; end;$$;

-- Preserve original access checks and explicitly deny cancelled assignments.
-- Retain original argument name via catalog to avoid CREATE OR REPLACE mismatch.
do $migration$
declare arg text; def text;
begin
select pg_get_function_arguments('public.v904_allowed(uuid)'::regprocedure) into arg;
if arg is null then raise exception 'Missing v904_allowed'; end if;
select pg_get_functiondef('public.v904_allowed(uuid)'::regprocedure) into def;
execute replace(def,'FUNCTION public.v904_allowed(', 'FUNCTION public.v9083_allowed_original(');
execute format($fmt$create or replace function public.v904_allowed(%s) returns boolean language sql stable security definer set search_path='' as %L$fmt$,arg,'select coalesce(public.v9083_allowed_original($1),false) and exists(select 1 from public.hw_v804_assignments where id=$1 and status<>''cancelled'')');
end $migration$;
revoke all on function public.v9083_allowed_original(uuid) from public,anon,authenticated;
revoke all on function public.v904_allowed(uuid) from public,anon;
grant execute on function public.v904_allowed(uuid) to authenticated;
-- Prevent duplicate allocations even if another trusted assignment path is used.
create function public.v9083_guard_allocation() returns trigger language plpgsql security definer set search_path='' as $$
begin
perform pg_advisory_xact_lock(hashtextextended(new.student_id::text,804));
if public.v9083_used(new.student_id,new.question_id) then raise exception 'Duplicate question'; end if;
return new;
end $$;
create trigger v9083_guard_allocation before insert on public.hw_v804_allocations for each row execute function public.v9083_guard_allocation();
revoke all on function public.v9083_guard_allocation() from public,anon,authenticated;
commit;
