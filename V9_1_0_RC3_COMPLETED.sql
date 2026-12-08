begin;
create table if not exists public.v9103_manual_completed (
 student_id uuid not null references public.profiles(id),
 question_id uuid not null references public.question_bank(id) on delete cascade,
 recorded_at timestamptz not null default now(), recorded_by uuid,
 primary key(student_id,question_id)
);
alter table public.v9103_manual_completed enable row level security;
revoke all on public.v9103_manual_completed from public,anon,authenticated;
create or replace function public.v9103_completed_list(p_student uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'code',q.question_code,'section',q.section_type,'kind',q.question_type,'title',q.title,'content',concat_ws('｜',q.passage,q.prompt),'manual',exists(select 1 from public.v9103_manual_completed m where m.student_id=p_student and m.question_id=q.id),'used',public.v9083_used(p_student,q.id)) order by q.section_type,q.question_type,q.question_code),'[]'::jsonb) from public.question_bank q);
end $$;
create or replace function public.v9103_completed_save(p_student uuid,p_changes jsonb) returns void language plpgsql security definer set search_path='' as $$
declare r jsonb; q uuid;
begin
 if not public.hw_v804_is_teacher() then raise exception 'Teacher permission required'; end if;
 if not exists(select 1 from public.profiles where id=p_student and lower(role)='student') then raise exception 'Student not found'; end if;
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Invalid changes'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student::text,804));
 for r in select value from jsonb_array_elements(p_changes) loop
 q:=(r->>'id')::uuid;
 if jsonb_typeof(r->'done') is distinct from 'boolean' then raise exception 'Invalid status'; end if;
 if (r->>'done')::boolean then insert into public.v9103_manual_completed(student_id,question_id,recorded_by) values(p_student,q,auth.uid()) on conflict do nothing;
 else delete from public.v9103_manual_completed where student_id=p_student and question_id=q; end if;
 end loop;
end $$;
create or replace function public.v9083_used(s uuid,q uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.v9103_manual_completed m where m.student_id=s and m.question_id=q) or exists(select 1 from public.hw_v804_allocations l join public.hw_v804_assignments a on a.id=l.assignment_id where l.student_id=s and l.question_id=q and (a.status <> 'cancelled' or exists(select 1 from public.v904_recordings r where r.allocation_id=l.id) or exists(select 1 from public.v906_writing w where w.allocation_id=l.id) or exists(select 1 from public.v906_submissions z where z.assignment_id=a.id)));
$$;
revoke all on function public.v9083_used(uuid,uuid) from public,anon,authenticated;
revoke all on function public.v9103_completed_list(uuid),public.v9103_completed_save(uuid,jsonb) from public,anon;
grant execute on function public.v9103_completed_list(uuid),public.v9103_completed_save(uuid,jsonb) to authenticated;
commit;
