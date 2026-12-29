"use strict";

/* RC102 writing draft persistence. LocalStorage is written immediately; the
   cloud row is debounced to five seconds. Submitted responses are immutable
   from the draft layer and can never overwrite a response row. */
window.ResponseAutosave = (() => {
  const prefix = "aspect-toeic-draft-v102:";
  let timer = null, pending = null, statusNode = null;
  const key = (sessionId, order) => `${prefix}${sessionId}:${order}`;
  function status(text, kind = "") {
    if (!statusNode) {
      statusNode = document.createElement("div"); statusNode.id = "rc102AutosaveStatus";
      statusNode.style.cssText = "font-size:12px;color:#666;margin:6px 0";
      const answer = document.getElementById("writingAnswer"); answer?.parentElement?.insertBefore(statusNode, answer);
    }
    statusNode.textContent = text; statusNode.dataset.state = kind;
  }
  function local(sessionId, order, value) {
    try { localStorage.setItem(key(sessionId, order), JSON.stringify({...value, savedAt:Date.now()})); } catch {}
  }
  function readLocal(sessionId, order) { try { return JSON.parse(localStorage.getItem(key(sessionId, order)) || "null"); } catch { return null; } }
  async function cloud(value) {
    if (!value?.sessionId || !value?.questionOrder) return;
    const {error} = await supabaseClient.from("response_drafts").upsert({
      session_id:value.sessionId, question_id:value.questionId || null, question_order:value.questionOrder,
      text_response:value.textResponse || "", current_question:value.currentQuestion ?? null,
      timer_remaining_seconds:value.timerRemainingSeconds ?? null, revision:value.revision || 1,
      submitted:false, last_saved_at:new Date().toISOString(), updated_at:new Date().toISOString()
    }, {onConflict:"session_id,question_order"});
    if (error) throw error;
    // Keep the response card visible even if the student leaves before Submit.
    const responseDraft = await supabaseClient.from("responses")
      .update({text_response:value.textResponse || null, upload_status:"draft", updated_at:new Date().toISOString()})
      .eq("session_id", value.sessionId).eq("question_order", value.questionOrder).eq("upload_status", "draft");
    if (responseDraft.error) console.warn("RC103 response draft sync", responseDraft.error);
  }
  function queue(value) {
    if (!value?.sessionId || !value?.questionOrder) return;
    local(value.sessionId, value.questionOrder, value); pending = value;
    status("尚未同步", "pending");
    clearTimeout(timer); timer = setTimeout(async () => { const item = pending; pending = null; try { await cloud(item); status("已儲存", "saved"); } catch (e) { console.warn("RC102 draft sync", e); status("尚未同步", "offline"); } }, 5000);
  }
  async function flush(value) {
    if (!value?.sessionId || !value?.questionOrder) return;
    clearTimeout(timer); pending = null; local(value.sessionId, value.questionOrder, value);
    status("儲存中", "saving"); await cloud(value); status("已儲存", "saved");
  }
  async function restore(sessionId, question, textarea) {
    if (!sessionId || !question || !textarea || textarea.value) return null;
    const order = Number(question.order); const localValue = readLocal(sessionId, order);
    let remote = null;
    try { const result = await supabaseClient.from("response_drafts").select("*").eq("session_id", sessionId).eq("question_order", order).eq("submitted", false).maybeSingle(); remote = result.data; } catch {}
    const chosen = (remote && (!localValue || new Date(remote.updated_at || 0).getTime() >= Number(localValue.savedAt || 0))) ? remote : localValue;
    if (chosen?.text_response != null && !textarea.value) { textarea.value = chosen.text_response; textarea.dispatchEvent(new Event("input", {bubbles:true})); status("已恢復暫存作答", "restored"); return chosen; }
    return null;
  }
  async function latestDraft(sessionId) {
    try { const result = await supabaseClient.from("response_drafts").select("*").eq("session_id", sessionId).eq("submitted", false).order("updated_at", {ascending:false}).limit(1).maybeSingle(); return result.data || null; } catch { return null; }
  }
  async function markSubmitted(sessionId, order) {
    clearTimeout(timer); pending = null;
    try { await supabaseClient.from("response_drafts").update({submitted:true,updated_at:new Date().toISOString()}).eq("session_id",sessionId).eq("question_order",order); } catch {}
    try { localStorage.removeItem(key(sessionId, order)); } catch {}
    status("已送出", "submitted");
  }
  function activeSave(value) { try { localStorage.setItem(prefix + "active", JSON.stringify(value)); } catch {} }
  function activeRead() { try { return JSON.parse(localStorage.getItem(prefix + "active") || "null"); } catch { return null; } }
  async function findActive(studentName, testType) {
    const local = activeRead();
    if (!local?.sessionId || local.studentName !== studentName || local.testType !== testType) return null;
    try {
      const result = await supabaseClient.from("test_sessions").select("id,test_id_text,student_name_snapshot,test_type,status,started_at,current_question,total_questions").eq("id", local.sessionId).maybeSingle();
      return result.data && result.data.status !== "completed" ? result.data : null;
    } catch { return null; }
  }
  function rememberExam(sessionId, testType, exam) { try { localStorage.setItem(prefix + `exam:${sessionId}:${testType}`, JSON.stringify(exam)); } catch {} }
  function getExam(sessionId, testType) { try { return JSON.parse(localStorage.getItem(prefix + `exam:${sessionId}:${testType}`) || "null"); } catch { return null; } }
  function installLeaveWarning(getDirty) { window.addEventListener("beforeunload", e => { if (getDirty?.()) { e.preventDefault(); e.returnValue = "目前尚有作答尚未同步，確定離開嗎？"; } }); }
  return {queue,flush,restore,latestDraft,markSubmitted,status,installLeaveWarning,activeSave,findActive,rememberExam,getExam};
})();
