V9.0.7.6 批次管理（獨立頁增量更新）
將三個 HTML/JS 檔放在現有 GitHub 網站根目錄。bulk-bank-import.html 基於 V9.0.7.5，僅新增入口，不更動匯入 JS。也可直接開啟 bank-batch.html。
無 SQL 異動。沿用 requireTeacherAccess 與既有 RLS。請先用測試題驗證。禁止永久刪除；P3/P4 不支援批次狀態修改。停用轉 draft，尚未檢查歷史引用，請勿停用已指派或測驗使用的題目。批次更新逐筆執行，失敗可能部分成功，畫面重新讀取。
已執行 JS 語法檢查；未連線正式 Supabase 或驗證瀏覽器。未覆蓋 teacher.html，避免破壞後續版本。
