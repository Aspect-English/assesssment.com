begin;
create or replace function public.v904_allowed(a uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.hw_v804_assignments h join public.profiles p on p.id=h.student_id join public.hw_v804_access x on x.user_id=p.id join public.v901d_grants g on g.student=p.id join public.v901d_codes c on c.id=g.code_id where h.id=a and p.id=auth.uid() and p.role='student' and p.status='active' and h.status in ('assigned','in_progress') and h.opens_at<=now() and h.due_at>now() and x.enabled and x.valid_until>now() and g.sid=(auth.jwt()->>'session_id')::uuid and g.expires>now() and c.mode='homework' and c.student=p.id and not c.revoked and c.expires>now());
$$;
revoke all on function public.v904_allowed(uuid) from public,anon;
grant execute on function public.v904_allowed(uuid) to authenticated;
create table if not exists public.v904_recordings(allocation_id uuid primary key references public.hw_v804_allocations(id), object_path text not null, saved_at timestamptz not null default now());
alter table public.v904_recordings enable row level security;
revoke all on public.v904_recordings from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('hw-v904-recordings','hw-v904-recordings',false,15000000,array['audio/webm','audio/ogg','audio/mp4']) on conflict(id) do nothing;
create or replace function public.v904_object_allowed(n text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.hw_v804_allocations l where l.student_id=auth.uid() and l.section_type='speaking' and public.v904_allowed(l.assignment_id) and n ~ ('^'||auth.uid()::text||'/'||l.id::text||'/[0-9a-f-]+\.(webm|ogg|mp4)$'));
$$;
revoke all on function public.v904_object_allowed(text) from public,anon;
grant execute on function public.v904_object_allowed(text) to authenticated;
drop policy if exists v904_upload on storage.objects;
create policy v904_upload on storage.objects for insert to authenticated with check(bucket_id='hw-v904-recordings' and public.v904_object_allowed(name));
create or replace function public.v904_questions(p_week integer) returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'part',l.part,'position',l.position,'title',q.title,'directions',q.directions,'prompt',q.prompt,'passage',q.passage,'image',q.image_url,'audio',q.audio_url,'prep',q.preparation_time,'duration',q.response_time,'saved',r.saved_at) order by l.position),'[]'::jsonb) from public.hw_v804_assignments a join public.hw_v804_allocations l on l.assignment_id=a.id join public.question_bank q on q.id=l.question_id left join public.v904_recordings r on r.allocation_id=l.id where a.student_id=auth.uid() and a.set_number=p_week and public.v904_allowed(a.id) and l.section_type='speaking';
$$;
revoke all on function public.v904_questions(integer) from public,anon;
grant execute on function public.v904_questions(integer) to authenticated;
create or replace function public.v904_save(p_id uuid,p_path text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid;
begin
select assignment_id into a from public.hw_v804_allocations where id=p_id and student_id=auth.uid() and section_type='speaking';
if a is null or not public.v904_allowed(a) or not public.v904_object_allowed(p_path) or split_part(p_path,'/',2)<>p_id::text then raise exception '作業權限無效或已到期'; end if;
if not exists(select 1 from storage.objects where bucket_id='hw-v904-recordings' and name=p_path) then raise exception '錄音尚未上傳'; end if;
insert into public.v904_recordings values(p_id,p_path,now()) on conflict(allocation_id) do update set object_path=excluded.object_path,saved_at=excluded.saved_at;
update public.hw_v804_assignments set status='in_progress' where id=a and status='assigned';
end;$$;
revoke all on function public.v904_save(uuid,text) from public,anon;
grant execute on function public.v904_save(uuid,text) to authenticated;
commit;
