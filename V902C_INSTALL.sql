begin;
create or replace function public.v902c_exam_status(p_student uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role in ('teacher','admin') and status='active') then raise exception 'Staff required'; end if;
 return (select coalesce(jsonb_agg(k),'[]'::jsonb) from unnest(array['quick','full','speaking','writing']) k where public.v902b_completed(p_student,k));
end;$$;
create or replace function public.v902c_issue_exam(p_student uuid,p_kinds text[],p_hours integer) returns text language plpgsql security definer set search_path='' as $$
declare c text;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role in ('teacher','admin') and status='active') then raise exception 'Staff required'; end if;
 if not exists(select 1 from public.profiles where id=p_student and role='student' and status='active') then raise exception 'Active student required'; end if;
 if p_hours is null or p_hours not between 1 and 8760 or coalesce(cardinality(p_kinds),0) not between 1 and 4 or exists(select 1 from unnest(p_kinds) k where k is null or k not in ('quick','full','speaking','writing')) then raise exception 'Invalid settings'; end if;
 c:=upper(encode(extensions.gen_random_bytes(12),'hex'));
 insert into public.v901d_codes(student,mode,kind,digest,expires) values(p_student,'exam',array_to_string(p_kinds,','),encode(extensions.digest(c,'sha256'),'hex'),now()+make_interval(hours=>p_hours)); return c;
end;$$;
revoke all on function public.v902c_exam_status(uuid),public.v902c_issue_exam(uuid,text[],integer) from public,anon;
grant execute on function public.v902c_exam_status(uuid),public.v902c_issue_exam(uuid,text[],integer) to authenticated;
create or replace function public.v901d_access() returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; n text; done jsonb; hw jsonb;
begin
 select c.mode,c.kind,c.used_at,g.exam_session into r from public.v901d_grants g join public.v901d_codes c on c.id=g.code_id where g.sid=(auth.jwt()->>'session_id')::uuid and g.student=auth.uid() and g.expires>now() and c.expires>now() and not c.revoked;
 if not found then raise exception 'Code session required'; end if;
 select display_name into n from public.profiles where id=auth.uid() and role='student' and status='active'; if n is null then raise exception 'Inactive student'; end if;
 select coalesce(jsonb_agg(k),'[]'::jsonb) into done from unnest(array['quick','full','speaking','writing']) k where public.v902b_completed(auth.uid(),k);
 select coalesce(jsonb_agg(jsonb_build_object('week',a.set_number,'status',a.status,'due',a.due_at) order by a.set_number),'[]'::jsonb) into hw from public.hw_v804_assignments a where a.student_id=auth.uid() and a.opens_at<=now() and a.status in ('assigned','in_progress') and exists(select 1 from public.hw_v804_access x where x.user_id=auth.uid() and x.enabled and x.valid_until>now());
 return jsonb_build_object('name',n,'mode',r.mode,'kind',case when r.used_at is null then r.kind else null end,'kinds',case when r.used_at is null then to_jsonb(string_to_array(r.kind,',')) else '[]'::jsonb end,'completed',done,'homework',case when r.mode='homework' then hw else '[]'::jsonb end);
end;$$;
create or replace function public.v901_bind_session() returns trigger language plpgsql security definer set search_path='' as $$
declare g record; n text;
begin
 select display_name into n from public.profiles where id=auth.uid() and role='student' and status='active'; if n is null then raise exception 'Active student required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select x.sid,c.id into g from public.v901d_grants x join public.v901d_codes c on c.id=x.code_id where x.sid=(auth.jwt()->>'session_id')::uuid and x.student=auth.uid() and x.expires>now() and c.expires>now() and c.mode='exam' and new.test_type=any(string_to_array(c.kind,',')) and not c.revoked and c.used_at is null for update of c;
 if not found then raise exception 'Valid unused exam code required'; end if;
 if public.v902b_completed(auth.uid(),new.test_type) then raise exception 'Test already completed'; end if;
 new.student_account_id:=auth.uid(); new.student_name_snapshot:=n;
 update public.v901d_codes set used_at=now() where id=g.id;
 update public.v901d_grants set exam_session=new.id where sid=g.sid;
 return new;
end;$$;
create or replace function public.v902b_guard_issue() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.mode='exam' then
  perform pg_advisory_xact_lock(hashtextextended(new.student::text,0));
  if exists(select 1 from unnest(string_to_array(new.kind,',')) k where public.v902b_completed(new.student,k)) then raise exception '此學生已完成此測驗'; end if;
 end if;
 return new;
end;$$;
revoke all on function public.v902b_guard_issue() from public,anon,authenticated;
drop trigger if exists v902b_guard_issue on public.v901d_codes;
create trigger v902b_guard_issue before insert on public.v901d_codes for each row execute function public.v902b_guard_issue();
commit;
