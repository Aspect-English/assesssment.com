-- Aspect RC9: existing full placement-test engine, dedicated test identities only.
-- Requires RC8.8 short exam codes and RC8.9 test registry already installed.
-- Transactional; no deletion or historical record reclassification.
begin;

do $preflight$
begin
  if to_regclass('public.v9189_test_students') is null
     or to_regprocedure('public.v9189_register_test(uuid)') is null
     or to_regprocedure('public.v9189_test_students_list()') is null
     or to_regprocedure('public.v902b_completed(uuid,text)') is null
     or to_regprocedure('public.v902b_guard_issue()') is null
     or to_regprocedure('public.v901_bind_session()') is null
     or to_regprocedure('public.v901d_access()') is null
     or to_regprocedure('public.v902c_exam_status(uuid)') is null
     or to_regprocedure('public.v902c_issue_exam(uuid,text[],integer)') is null
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='test_sessions' and column_name='is_test')
  then raise exception 'RC9 停止：請先確認 RC8.8、RC8.9 安裝完成。'; end if;
  if strpos(pg_get_functiondef('public.v902c_issue_exam(uuid,text[],integer)'::regprocedure),'RC88: six-digit exam code')=0
  then raise exception 'RC9 停止：六位數代碼函式與預期版本不符。'; end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.test_sessions'::regclass and tgname='v9189_mark_session' and tgenabled in ('O','A'))
     or not exists(select 1 from pg_trigger where tgrelid='public.test_sessions'::regclass and tgname='v901_bind_session' and tgenabled in ('O','A'))
     or not exists(select 1 from pg_trigger where tgrelid='public.v901d_codes'::regclass and tgname='v902b_guard_issue' and tgenabled in ('O','A'))
  then raise exception 'RC9 停止：必要的權限／測試標記觸發器未啟用。'; end if;
end $preflight$;

-- This predicate is internal. A display-name prefix alone never grants repeat access.
create or replace function public.v9190_repeat_full(p_student uuid,p_kind text)
returns boolean language sql stable security definer set search_path=''
as $$
  select coalesce(p_kind='full',false) and exists(
    select 1 from public.v9189_test_students t
    join public.profiles p on p.id=t.student_id
    where t.student_id=p_student and p.role='student' and p.status='active'
  );
$$;
revoke all on function public.v9190_repeat_full(uuid,text) from public,anon,authenticated;

-- Only extend the completion predicate. Preserve every other live guard,
-- including advisory lock, code validity, expiry, allowed kind and one-use semantics.
do $patch$
declare
  f text;
  old_guard constant text := 'public.v902b_completed(new.student,k)';
  new_guard constant text := '(public.v902b_completed(new.student,k) and not public.v9190_repeat_full(new.student,k))';
  old_bind constant text := 'if public.v902b_completed(auth.uid(),new.test_type) then';
  new_bind constant text := 'if public.v902b_completed(auth.uid(),new.test_type) and not public.v9190_repeat_full(auth.uid(),new.test_type) then';
  hits integer;
begin
  f:=pg_get_functiondef('public.v902b_guard_issue()'::regprocedure);
  if strpos(f,new_guard)=0 then
    hits:=(length(f)-length(replace(f,old_guard,'')))/length(old_guard);
    if hits<>1 then raise exception 'RC9 停止：發碼完成判斷與預期不符，未覆蓋原函式。'; end if;
    execute replace(f,old_guard,new_guard);
  end if;
  f:=pg_get_functiondef('public.v901_bind_session()'::regprocedure);
  if strpos(f,new_bind)=0 then
    hits:=(length(f)-length(replace(f,old_bind,'')))/length(old_bind);
    if hits<>1 then raise exception 'RC9 停止：測驗開始判斷與預期不符，未覆蓋原函式。'; end if;
    execute replace(f,old_bind,new_bind);
  end if;
  if strpos(pg_get_functiondef('public.v902b_guard_issue()'::regprocedure),new_guard)=0
     or strpos(pg_get_functiondef('public.v901_bind_session()'::regprocedure),new_bind)=0
  then raise exception 'RC9 安裝驗證未通過。'; end if;
end $patch$;

-- Wrap (do not replace) the existing student access API.
create or replace function public.v9190_exam_access()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare a jsonb; test_student boolean; completed jsonb;
begin
  a:=public.v901d_access(); -- existing authentication, grant and expiry checks
  test_student:=public.v9190_repeat_full(auth.uid(),'full');
  if test_student then
    select coalesce(jsonb_agg(v),'[]'::jsonb) into completed
      from jsonb_array_elements(coalesce(a->'completed','[]'::jsonb)) x(v)
      where v<>'"full"'::jsonb;
    a:=a||jsonb_build_object('completed',completed);
  end if;
  return a||jsonb_build_object('is_test_student',test_student);
end $$;

-- Teacher status wrapper: only full is repeatable for registered test identities.
create or replace function public.v9190_exam_status(p_student uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare completed jsonb; test_student boolean;
begin
  completed:=public.v902c_exam_status(p_student); -- existing staff authorization
  test_student:=public.v9190_repeat_full(p_student,'full');
  if test_student then
    select coalesce(jsonb_agg(v),'[]'::jsonb) into completed
      from jsonb_array_elements(coalesce(completed,'[]'::jsonb)) x(v)
      where v<>'"full"'::jsonb;
  end if;
  return jsonb_build_object('completed',completed,'is_test_student',test_student);
end $$;

-- Explicit test-only full issuance path, reusing RC8.8 six-digit generation.
create or replace function public.v9190_issue_test_full(p_student uuid,p_hours integer)
returns text language plpgsql security definer set search_path=''
as $$
begin
  if not coalesce(public.hw_v804_is_teacher(),false) then raise exception '需要教師權限'; end if;
  if not public.v9190_repeat_full(p_student,'full') then
    raise exception '請選擇已登記的測試學生。';
  end if;
  return public.v902c_issue_exam(p_student,array['full']::text[],p_hours);
end $$;

revoke all on function public.v9190_exam_access(),public.v9190_exam_status(uuid),public.v9190_issue_test_full(uuid,integer) from public,anon,authenticated;
grant execute on function public.v9190_exam_access(),public.v9190_exam_status(uuid),public.v9190_issue_test_full(uuid,integer) to authenticated;
commit;
select 'RC9 完整口說寫作測試版已安裝' as result;
