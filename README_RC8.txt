RC8 (based on RC7 teacher.html and RC1 student-records.js)
1. Run V9_1_0_RC8_TRANSCRIPTS.sql in Supabase SQL Editor.
2. Deploy supabase/functions/transcribe-audio/index.ts to existing transcribe-audio Edge Function (retain secrets and existing auth configuration). SQL must precede deployment.
3. Copy teacher.html, student-records.js, transcription-service.js, review-rc8.js, review-rc8.css to GitHub root. Commit/push, hard refresh.
4. Test existing exam record, question navigation, all questions view, audio playback, transcribe, close/reopen record and verify both transcripts, save teacher score, export existing report.
Scope: exam record review only; existing homework review unchanged. Existing scoring rubric and PDF unchanged. Old transcripts have no second-pass data until retranscribed. No production tests performed.
