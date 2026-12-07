V9.0.8.3 candidate update — based on deployed V9.0.8.2.
1. Run PREFLIGHT.sql and export results before installation. Verify live constraint names and access/submit definitions against the migration. Do not run INSTALL until reviewed.
2. Back up database. Run V9_0_8_3_INSTALL.sql once, as a complete transaction. On error do not proceed.
3. Replace teacher.html and homework-assignment-v804.js in root, commit/push, hard refresh.
4. Test with a dedicated test student: preview, cancel before answering, reassign same week, cancel after saved response, verify historical response and exclusion, verify old open page cannot save, verify dates, verify teacher-only RPC, verify submitted history. No student records deleted by migration.
Known limits: no live PostgreSQL/browser test. Student access depends on existing RPCs; verify all live definitions before deployment. Cancelled assignments retain allocations; saved answers and submitted assignments are excluded from reuse; unsaved answers cannot be detected. Existing open student screens may require refresh. Do not reinstall older SQL after migration. No automatic rollback after new duplicate historical weeks exist.
