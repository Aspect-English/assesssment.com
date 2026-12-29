"use strict";

/* RC102 teacher-side single-response correction. This is additive and never
   deletes the original response; every change is recorded in response_edit_audit. */
(() => {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#039;"}[c]));
  let modal, current;
  const staff = () => window.portalState?.auth?.profile || window.PortalState?.auth?.profile;
  const operatorName = () => staff()?.full_name || window.portalState?.auth?.user?.email || "教師";

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "rc102ManualResponseModal";
    modal.style.cssText = "position:fixed;inset:0;background:rgba(20,16,35,.58);z-index:9999;display:none;align-items:center;justify-content:center;padding:20px;box-sizing:border-box";
    modal.innerHTML = `<section style="background:#fff;width:min(760px,100%);max-height:90vh;overflow:auto;border-radius:16px;padding:22px;box-shadow:0 20px 70px rgba(0,0,0,.25)">
      <header style="display:flex;justify-content:space-between;gap:12px;align-items:center"><div><span style="color:#6d4cbe;font-weight:700">MANUAL RESPONSE</span><h2 style="margin:5px 0">補登／編輯單題作答</h2><p id="rc102ManualMeta" style="margin:0;color:#666"></p></div><button type="button" data-manual-close style="font-size:24px;border:0;background:none">×</button></header>
      <div style="margin-top:18px"><label style="display:block;font-weight:700;margin-bottom:6px">寫作作答（保留原始段落）</label><textarea id="rc102ManualText" rows="12" style="width:100%;box-sizing:border-box;font:inherit;line-height:1.6;padding:10px"></textarea><p id="rc102ManualCount" style="color:#666;margin:5px 0">字數：0</p></div>
      <div style="margin-top:14px"><label style="display:block;font-weight:700;margin-bottom:6px">口說錄音檔（可選）</label><input id="rc102ManualAudio" type="file" accept="audio/*,.webm,.ogg,.mp4"><p style="color:#666;margin:5px 0">若上傳錄音，會保留原錄音並建立新的補登版本。</p></div>
      <div style="margin-top:14px"><label style="display:block;font-weight:700;margin-bottom:6px">補登原因 *</label><textarea id="rc102ManualReason" rows="3" required placeholder="例如：學生最後一題因誤按離開，依 Word 補交內容補登"></textarea></div>
      <div id="rc102ManualStatus" role="status" style="margin-top:12px;min-height:22px"></div>
      <footer style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px"><button type="button" data-manual-close>取消</button><button type="button" id="rc102ManualSave" style="background:#6d4cbe;color:#fff;border:0;border-radius:8px;padding:10px 18px">儲存補登</button></footer>
    </section>`;
    document.body.append(modal);
    modal.querySelectorAll("[data-manual-close]").forEach(b => b.addEventListener("click", close));
    modal.querySelector("#rc102ManualText").addEventListener("input", updateCount);
    modal.querySelector("#rc102ManualSave").addEventListener("click", save);
    return modal;
  }
  function updateCount() {
    const text = modal.querySelector("#rc102ManualText").value;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    modal.querySelector("#rc102ManualCount").textContent = `字數：${words}`;
  }
  async function open(responseId) {
    ensureModal();
    const {data, error} = await supabaseClient.from("responses").select("*").eq("id", responseId).maybeSingle();
    if (error || !data) return alert("讀取本題作答失敗：" + (error?.message || "找不到紀錄"));
    current = data;
    modal.querySelector("#rc102ManualMeta").textContent = `Question ${data.question_order} · ${data.response_type === "text" ? "寫作" : "口說"}`;
    modal.querySelector("#rc102ManualText").value = data.text_response || "";
    modal.querySelector("#rc102ManualReason").value = "";
    modal.querySelector("#rc102ManualAudio").value = "";
    modal.querySelector("#rc102ManualStatus").textContent = "原始作答會保留在補登紀錄中。";
    updateCount(); modal.style.display = "flex";
  }
  function close() { if (modal) modal.style.display = "none"; current = null; }
  function snapshot(row) { return {id:row.id, response_type:row.response_type, text_response:row.text_response, recording_bucket:row.recording_bucket, recording_path:row.recording_path, mime_type:row.mime_type, file_size:row.file_size, duration_seconds:row.duration_seconds, upload_status:row.upload_status, answered_at:row.answered_at, updated_at:row.updated_at}; }
  async function save() {
    if (!current) return;
    const reason = modal.querySelector("#rc102ManualReason").value.trim();
    if (!reason) return alert("請填寫補登原因。");
    const text = modal.querySelector("#rc102ManualText").value;
    const file = modal.querySelector("#rc102ManualAudio").files[0] || null;
    const saveButton = modal.querySelector("#rc102ManualSave"), status = modal.querySelector("#rc102ManualStatus");
    saveButton.disabled = true; status.textContent = "儲存中……";
    try {
      const before = snapshot(current), patch = {text_response: text || null, upload_status:"uploaded", answered_at:new Date().toISOString(), updated_at:new Date().toISOString()};
      let action = "manual_text";
      if (file) {
        const ext = (file.name.split(".").pop() || "webm").toLowerCase().replace(/[^a-z0-9]/g, "") || "webm";
        const path = `manual/${current.session_id}/question${current.question_order}-${crypto.randomUUID()}.${ext}`;
        const upload = await supabaseClient.storage.from("speaking-recordings").upload(path, file, {contentType:file.type || "audio/webm", upsert:false});
        if (upload.error) throw upload.error;
        Object.assign(patch, {response_type:"audio", text_response:null, recording_bucket:"speaking-recordings", recording_path:path, mime_type:file.type || "audio/webm", file_size:file.size, duration_seconds:null});
        action = "manual_audio";
      } else if (current.response_type === "audio" && !text) {
        Object.assign(patch, {text_response:null});
      }
      const next = {...current, ...patch};
      const audit = await supabaseClient.from("response_edit_audit").insert({response_id:current.id,session_id:current.session_id,action,reason,operator_id:window.portalState?.auth?.user?.id || null,operator_name:operatorName(),original_snapshot:before,new_snapshot:snapshot(next)});
      if (audit.error) throw audit.error;
      const updated = await supabaseClient.from("responses").update(patch).eq("id", current.id).select("id").maybeSingle();
      if (updated.error || !updated.data) throw updated.error || new Error("作答更新未成功");
      status.textContent = "已補登，請重新開啟本筆紀錄或重新匯出 PDF。";
      setTimeout(() => { close(); window.StudentRecordsModule?.load?.(true); }, 700);
    } catch (error) { console.error("RC102 manual response", error); status.textContent = "儲存失敗：" + (error.message || error); }
    finally { saveButton.disabled = false; }
  }
  async function addMissing(button) {
    const sessionId = button.dataset.sessionId;
    if (!sessionId) return alert("請先開啟學生測驗紀錄。");
    const orderText = window.prompt("請輸入缺少的題號（例如 19）：");
    const order = Number(orderText);
    if (!Number.isInteger(order) || order < 1) return;
    const code = (window.prompt("請輸入題庫代碼（例如 WRI-P3-Q8 或 Mock-SPK-P1-Q1）：", "") || "").trim();
    if (!code) return alert("請輸入題庫代碼，系統才能帶入正確題目。");
    const questionResult = await supabaseClient.from("question_bank")
      .select("id,question_code,title,passage,prompt,question_type,section_type,image_url,audio_url")
      .eq("question_code", code).maybeSingle();
    if (questionResult.error || !questionResult.data) {
      return alert("找不到此題庫代碼：" + code + "\n請確認代碼大小寫及連字號是否正確。");
    }
    const question = questionResult.data;
    const inferredType = question.section_type === "writing" || /write|essay|written/i.test(question.question_type || "") ? "text" : "audio";
    const type = (window.prompt(`已找到：${question.question_code}\n\n${[question.title, question.passage, question.prompt].filter(Boolean).join("\n\n").slice(0, 900)}\n\n作答類型：輸入 text（寫作）或 audio（口說）`, inferredType) || inferredType).toLowerCase() === "audio" ? "audio" : "text";
    const text = type === "text" ? (window.prompt("請貼上學生作答內容（可保留換行）：", "") || "") : "";
    const reason = window.prompt("請輸入補登原因：", "學生作答中斷，教師依補交資料補登") || "學生作答中斷，教師補登";
    if (!window.confirm(`確定新增 Question ${order}？\n題庫：${question.question_code}\n類型：${type}\n內容字數：${text.trim() ? text.trim().split(/\\s+/).length : 0}`)) return;
    button.disabled = true;
    try {
      const row = {upload_id:crypto.randomUUID(),session_id:sessionId,question_id:question.id,question_code_snapshot:question.question_code,question_order:order,question_number:order,response_type:type,text_response:type === "text" ? text : null,recording_bucket:null,recording_path:null,mime_type:null,file_size:null,duration_seconds:null,upload_status:"uploaded",retry_count:0,answered_at:new Date().toISOString(),uploaded_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      const existing = await supabaseClient.from("responses").select("*").eq("session_id", sessionId).eq("question_order", order).maybeSingle();
      if (existing.error) throw existing.error;
      const before = existing.data ? snapshot(existing.data) : {};
      let saved;
      if (existing.data) {
        const patch = {...row};
        delete patch.upload_id;
        delete patch.session_id;
        delete patch.question_order;
        delete patch.question_number;
        const updated = await supabaseClient.from("responses").update(patch).eq("id", existing.data.id).select("id").maybeSingle();
        if (updated.error || !updated.data) throw updated.error || new Error("缺少題目補登更新失敗");
        saved = updated.data;
      } else {
        const inserted = await supabaseClient.from("responses").insert(row).select("id").maybeSingle();
        if (inserted.error || !inserted.data) throw inserted.error || new Error("缺少題目新增失敗");
        saved = inserted.data;
      }
      const audit = await supabaseClient.from("response_edit_audit").insert({response_id:saved.id,session_id:sessionId,action:"manual_add",reason,operator_id:window.portalState?.auth?.user?.id || null,operator_name:operatorName(),original_snapshot:before,new_snapshot:{...snapshot({...row,id:saved.id}),question:{id:question.id,question_code:question.question_code,title:question.title,passage:question.passage,prompt:question.prompt}}});
      if (audit.error) throw audit.error;
      alert("缺少題目已補登。請重新開啟學生紀錄確認並評分。");
      window.location.reload();
    } catch (error) { alert("補登缺少題目失敗：" + (error.message || error)); }
    finally { button.disabled = false; }
  }
  document.addEventListener("click", event => { const button = event.target.closest?.("[data-manual-edit-response]"); if (button) open(button.dataset.manualEditResponse); const add = event.target.closest?.("[data-manual-add-response]"); if (add) addMissing(add); });
  window.ManualResponseService = {open, close};
})();
