begin;
create table if not exists public.v906_writing(allocation_id uuid primary key references public.hw_v804_allocations(id), answer text not null, saved_at timestamptz not null default now());
create table if not exists public.v906_submissions(assignment_id uuid references public.hw_v804_assignments(id), section_type text check(section_type in ('speaking','writing')), submitted_at timestamptz not null default now(), primary key(assignment_id,section_type));
alter table public.v906_writing enable row level security;
alter table public.v906_submissions enable row level security;
revoke all on public.v906_writing,public.v906_submissions from public,anon,authenticated;
create or replace function public.v906_questions(w integer,s text) returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'part',l.part,'title',q.title,'directions',q.directions,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url,'answer',r.answer) order by l.position),'[]'::jsonb) from public.hw_v804_allocations l join public.hw_v804_assignments a on a.id=l.assignment_id join public.question_bank q on q.id=l.question_id left join public.v906_writing r on r.allocation_id=l.id where a.set_number=w and l.student_id=auth.uid() and l.section_type=s and s='writing' and public.v904_allowed(a.id) and not exists(select 1 from public.v906_submissions z where z.assignment_id=a.id and z.section_type=s);
$$;
create or replace function public.v906_save(i uuid,t text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid; begin
select assignment_id into a from public.hw_v804_allocations where id=i and student_id=auth.uid() and section_type='writing';
perform 1 from public.hw_v804_assignments where id=a for update;
if a is null or not public.v904_allowed(a) or exists(select 1 from public.v906_submissions where assignment_id=a and section_type='writing') or length(trim(coalesce(t,'')))=0 or length(t)>50000 then raise exception '無法儲存作答'; end if;
insert into public.v906_writing values(i,t,now()) on conflict(allocation_id) do update set answer=excluded.answer,saved_at=excluded.saved_at;
update public.hw_v804_assignments set status='in_progress' where id=a and status='assigned'; end;$$;
create or replace function public.v906_submit(w integer,s text) returns timestamptz language plpgsql security definer set search_path='' as $$
declare a uuid; ts timestamptz; begin
select id into a from public.hw_v804_assignments where student_id=auth.uid() and set_number=w for update;
if a is null or s not in ('speaking','writing') or not public.v904_allowed(a) then raise exception '作業權限無效'; end if;
if not exists(select 1 from public.hw_v804_allocations where assignment_id=a and section_type=s) or exists(select 1 from public.hw_v804_allocations l where l.assignment_id=a and l.section_type=s and ((s='speaking' and not exists(select 1 from public.v904_recordings r join storage.objects o on o.name=r.object_path and o.bucket_id='hw-v904-recordings' where r.allocation_id=l.id)) or (s='writing' and not exists(select 1 from public.v906_writing r where r.allocation_id=l.id)))) then raise exception '尚有未儲存題目'; end if;
insert into public.v906_submissions(assignment_id,section_type) values(a,s) on conflict do nothing;
select submitted_at into ts from public.v906_submissions where assignment_id=a and section_type=s;
if not exists(select 1 from public.hw_v804_allocations l where l.assignment_id=a and not exists(select 1 from public.v906_submissions z where z.assignment_id=a and z.section_type=l.section_type)) then update public.hw_v804_assignments set status='submitted' where id=a; end if; return ts; end;$$;
create or replace function public.v906_sections() returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(distinct jsonb_build_object('week',a.set_number,'section',l.section_type,'due',a.due_at,'status',a.status)),'[]'::jsonb) from public.hw_v804_assignments a join public.hw_v804_allocations l on l.assignment_id=a.id where a.student_id=auth.uid() and public.v904_allowed(a.id) and not exists(select 1 from public.v906_submissions z where z.assignment_id=a.id and z.section_type=l.section_type);$$;
create or replace function public.v906_admin() returns jsonb language plpgsql stable security definer set search_path='' as $$ begin
if not public.hw_v804_is_teacher() then raise exception 'Forbidden'; end if;
return (select coalesce(jsonb_agg(x),'[]'::jsonb) from (select distinct a.id,p.display_name as name,a.set_number as week,l.section_type as section,a.due_at,z.submitted_at,case when a.status='reviewed' then 'reviewed' when z.submitted_at is not null or a.status='submitted' then 'submitted' else a.status end as status from public.hw_v804_assignments a join public.hw_v804_allocations l on l.assignment_id=a.id left join public.profiles p on p.id=a.student_id left join public.v906_submissions z on z.assignment_id=a.id and z.section_type=l.section_type) x);end;$$;
create or replace function public.v906_detail(a uuid,s text) returns jsonb language plpgsql stable security definer set search_path='' as $$ begin
if not public.hw_v804_is_teacher() then raise exception 'Forbidden'; end if;
return (select coalesce(jsonb_agg(jsonb_build_object('position',l.position,'part',l.part,'title',q.title,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url,'answer',w.answer,'recording',r.object_path) order by l.position),'[]'::jsonb) from public.hw_v804_allocations l join public.question_bank q on q.id=l.question_id left join public.v906_writing w on w.allocation_id=l.id left join public.v904_recordings r on r.allocation_id=l.id where l.assignment_id=a and l.section_type=s);end;$$;
revoke all on function public.v906_questions(integer,text),public.v906_save(uuid,text),public.v906_submit(integer,text),public.v906_sections(),public.v906_admin(),public.v906_detail(uuid,text) from public,anon;
grant execute on function public.v906_questions(integer,text),public.v906_save(uuid,text),public.v906_submit(integer,text),public.v906_sections(),public.v906_admin(),public.v906_detail(uuid,text) to authenticated;
drop policy if exists v906_teacher_read on storage.objects;
create policy v906_teacher_read on storage.objects for select to authenticated using(bucket_id='hw-v904-recordings' and public.hw_v804_is_teacher());
create or replace function public.v904_save(p_id uuid,p_path text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid;
begin
select assignment_id into a from public.hw_v804_allocations where id=p_id and student_id=auth.uid() and section_type='speaking';
perform 1 from public.hw_v804_assignments where id=a for update;
if a is null or exists(select 1 from public.v906_submissions where assignment_id=a and section_type='speaking') or not public.v904_allowed(a) or not public.v904_object_allowed(p_path) or split_part(p_path,'/',2)<>p_id::text then raise exception '作業權限無效或已到期'; end if;
if not exists(select 1 from storage.objects where bucket_id='hw-v904-recordings' and name=p_path) then raise exception '錄音尚未上傳'; end if;
insert into public.v904_recordings values(p_id,p_path,now()) on conflict(allocation_id) do update set object_path=excluded.object_path,saved_at=excluded.saved_at;
update public.hw_v804_assignments set status='in_progress' where id=a and status='assigned';
end;$$;
revoke all on function public.v904_save(uuid,text) from public,anon;
grant execute on function public.v904_save(uuid,text) to authenticated;
commit;
