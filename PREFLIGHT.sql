SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid IN ('public.hw_v804_assignments'::regclass,'public.hw_v804_allocations'::regclass) ORDER BY 1,2;
SELECT pg_get_functiondef('public.v904_allowed(uuid)'::regprocedure) AS access_function;
SELECT pg_get_functiondef('public.v906_submit(integer,text)'::regprocedure) AS submit_function;
