-- Read-only verification. No data changes.
select
  to_regprocedure('public.v9190_exam_access()') is not null as student_access,
  to_regprocedure('public.v9190_exam_status(uuid)') is not null as teacher_status,
  to_regprocedure('public.v9190_issue_test_full(uuid,integer)') is not null as test_issuance,
  coalesce(strpos(pg_get_functiondef(to_regprocedure('public.v902b_guard_issue()')),'not public.v9190_repeat_full(new.student,k)'),0)>0 as issue_guard,
  coalesce(strpos(pg_get_functiondef(to_regprocedure('public.v901_bind_session()')),'not public.v9190_repeat_full(auth.uid(),new.test_type)'),0)>0 as start_guard,
  coalesce(strpos(pg_get_functiondef(to_regprocedure('public.v902c_issue_exam(uuid,text[],integer)')),'RC88: six-digit exam code'),0)>0 as short_code_preserved,
  exists(select 1 from pg_trigger where tgrelid=to_regclass('public.test_sessions') and tgname='v9189_mark_session' and tgenabled in ('O','A')) as test_marker,
  (select count(*) from public.v9189_test_students) as registered_test_students;
