-- Additive migration; existing transcripts remain unchanged.
begin;
alter table public.ai_assessments add column if not exists verification_transcript text;
alter table public.ai_assessments add column if not exists verification_warning text;
commit;
