V9.0.7.3 — Directions 第一階段
覆蓋 bulk-bank-import.html/js、homework-speaking-v904.js、index.html、service-worker.js。index 與 service worker 以 V9.0.6.6 為基礎；若部署後另有修改，請只合併 index 的 script 版本及 service worker CACHE_NAME，勿覆蓋其他修改。
不需 SQL。不修改正式測驗程式或舊資料。匯入預覽讀取現有 active speaking_directions，個別欄位選填，保留 P3/P4 計時標記。作業使用內建各 Part 自行準備說明，不播放正式共用說明音檔；題目音檔仍照原流程。作業自訂 Directions 管理、個別說明覆寫及不顯示選項尚未實作；作業不呈現舊個別 directions，若含必要題意請先確認 prompt/passage 完整。正式測驗共用流程未改動。尚未連線測試 Supabase 或實際錄音。
測試：老師匯入 P1 檢查共用預覽，P3/P4 草稿檢查計時標記；學生 WEEK1 口說確認無準備倒數說明，題目音檔、錄音、上一題下一題及儲存仍可用。正式測驗確認原共用說明仍播放。
