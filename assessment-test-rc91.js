/* RC9.1: manual navigation only for the server-verified full test identity.
   Reuses the existing full question loader, question renderer, recording and response persistence. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const isManual = () => testData.manualFull === true && testData.testType === "full";
  let phase = "idle", busy = false, data = null, directions = new Map(), directionWarning = "", index = 0;
  let recording = null, pendingRecording = null, elapsedTimer = null, savedSpeaking = 0, skippedSpeaking = 0;
  let writingReady = false, savedWriting = 0, pendingFinish = null;

  const panel = document.createElement("section");
  panel.id = "rc91SpeakingControls";
  panel.hidden = true;
  panel.innerHTML = `<div class="rc91-topline"><strong>測試版 · 手動切題</strong><span id="rc91SpeakingProgress"></span></div>
    <div id="rc91AudioControls" class="rc91-audios"></div>
    <div class="rc91-actions">
      <button type="button" id="rc91Record" class="rc91-secondary">開始錄音</button>
      <button type="button" id="rc91Next" class="rc91-primary">下一題</button>
      <button type="button" id="rc91Finish" class="rc91-end">結束測試</button>
      <button type="button" id="rc91Retry" class="rc91-secondary" hidden>重新載入題目</button>
    </div><p id="rc91SpeakingStatus" class="rc91-status" role="status" aria-live="polite"></p>`;
  $("assessmentStageText").parentElement.after(panel);
  const writeEnd = document.createElement("button");
  writeEnd.type = "button"; writeEnd.id = "rc91WritingFinish"; writeEnd.className = "rc91-end"; writeEnd.textContent = "結束測試"; writeEnd.hidden = true;
  writingNextButton.before(writeEnd);
  const writeInterEnds = ["writingStartContinueButton","writingDirectionsContinueButtonBottom"].map(id=>{
    const b=document.createElement("button"); b.type="button"; b.className="rc91-end rc91-inter-end"; b.textContent="結束測試"; b.hidden=true; $(id).after(b); return b;
  });
  const recordBtn = $("rc91Record"), nextBtn = $("rc91Next"), finishBtn = $("rc91Finish"), retryBtn = $("rc91Retry"), audioBox = $("rc91AudioControls");
  const status = msg => { $("rc91SpeakingStatus").textContent = msg || ""; };
  const errText = e => e?.message || e?.details || String(e || "未知錯誤");
  const warn = (label, e) => { console.error("RC9.1 " + label, e); status(label + "：" + errText(e)); };
  const clearTimer = () => { if (elapsedTimer) clearInterval(elapsedTimer); elapsedTimer = null; };
  function stopAudio() {
    for (const el of audioBox.querySelectorAll("audio")) try { el.pause(); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
  }
  function controls() {
    const ready = phase === "speaking" && !!data?.speakingQuestions[index];
    panel.hidden = !isManual();
    recordBtn.hidden = !ready; recordBtn.disabled = busy || !ready || !!recording || !!pendingRecording || !!pendingFinish;
    nextBtn.hidden = !ready; nextBtn.disabled = busy || !ready || !!pendingFinish;
    finishBtn.hidden = !["speaking","load-error","transition-error"].includes(phase); finishBtn.disabled = busy;
    retryBtn.hidden = !["load-error","transition-error"].includes(phase); retryBtn.disabled = busy || !!pendingFinish;
    retryBtn.textContent = phase === "transition-error" ? "重試進入寫作" : "重新載入題目";
    nextBtn.textContent = recording || pendingRecording
      ? (index === data?.speakingQuestions.length - 1 ? "儲存並進入寫作" : "儲存並下一題")
      : (index === data?.speakingQuestions.length - 1 ? "進入寫作" : "下一題");
    finishBtn.textContent = pendingFinish ? "重試結束測試" : "結束測試";
    for (const el of audioBox.querySelectorAll("audio,button")) {
      if(el.tagName === "AUDIO") el.controls = !recording && !busy && !pendingRecording;
      else el.disabled = !!recording || busy || !!pendingRecording;
    }
    writeEnd.hidden = !isManual() || phase !== "writing";
    writeEnd.disabled = busy;
    writeEnd.textContent = pendingFinish ? "重試結束測試" : "結束測試";
    for(const b of writeInterEnds){b.hidden=writeEnd.hidden;b.disabled=busy;b.textContent=writeEnd.textContent;}
    for(const id of ["writingStartContinueButton","writingDirectionsContinueButton","writingDirectionsContinueButtonBottom"]){
      // Only disable existing Continue controls in manual mode.
      if(isManual()) $(id).disabled=busy||!!pendingFinish;
    }
    if (phase === "writing") {
      writingNextButton.disabled = busy || !writingReady || !!pendingFinish;
      writingAnswer.readOnly = busy || !!pendingFinish;
    }
  }
  function addAudio(label, url) {
    if (!url) return;
    const row = document.createElement("div"); row.className = "rc91-audio";
    const name = document.createElement("span"); name.textContent = label;
    const audio = document.createElement("audio"); audio.controls = true; audio.preload = "none"; audio.src = url;
    audio.onplay = () => {
      if (busy || recording || pendingRecording) { audio.pause(); return; }
      for (const el of audioBox.querySelectorAll("audio")) if (el !== audio) el.pause();
      try { window.speechSynthesis?.cancel(); } catch {}
    };
    audio.onerror = () => status(label + "無法播放，可繼續檢查其他題目。");
    row.append(name,audio); audioBox.append(row);
  }
  function renderCurrent() {
    const q = data.speakingQuestions[index];
    if (!q) throw new Error("找不到目前的口說題目");
    const part = resolveSpeakingPart(q,index) || q.part;
    assessmentQuestionCounter.textContent = `Question ${index + 1} of ${data.speakingQuestions.length}`;
    assessmentPartLabel.textContent = "Part " + part;
    assessmentQuestionType.textContent = getSpeakingQuestionDisplayTitle(q);
    assessmentProgressValue.style.width = ((index+1)/data.speakingQuestions.length*100)+"%";
    renderAssessmentQuestion({...q,part});
    hidePart4ToeicTimerBoard();
    preparationTimerCard.classList.add("hidden");
    responseTimerCard.classList.add("hidden");
    preparationTimerCard.classList.remove("active");
    responseTimerCard.classList.remove("active");
    assessmentRecordingDot.classList.remove("active");
    assessmentStageText.textContent = "不限時測試";
    $("rc91SpeakingProgress").textContent = `${index+1} / ${data.speakingQuestions.length} · 錄音已儲存 ${savedSpeaking} 題`;
    stopAudio(); audioBox.replaceChildren();
    const dir = directions.get(Number(part));
    if (dir?.directions_text) {
      const details = document.createElement("details"), summary = document.createElement("summary"), p = document.createElement("p");
      summary.textContent = "查看本 Part Directions"; p.textContent = dir.directions_text; details.append(summary,p); audioBox.append(details);
    }
    addAudio("Directions", dir?.audio_url);
    if (Number(part) === 3) addAudio("共用情境音檔",getPart3SituationAudioUrl(q,data.speakingQuestions));
    if (Number(part) === 4) {
      const info = data.speakingQuestions.filter(x=>Number(x.part)===4).map(getPart4InfoAudioUrl).find(Boolean);
      addAudio("共用資訊音檔",info);
    }
    if (q.promptAudioPath) addAudio("題目音檔",q.promptAudioPath);
    else if ([3,4].includes(Number(part)) && q.promptText && window.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "rc91-secondary"; btn.textContent = "播放題目語音";
      btn.onclick = () => {
        if (busy || recording || pendingRecording) return;
        stopAudio();
        const utterance = new SpeechSynthesisUtterance(q.promptText); utterance.lang = "en-US"; utterance.rate = 0.88;
        utterance.onerror = () => status("題目語音無法播放，可繼續測試。");
        speechSynthesis.speak(utterance);
      };
      audioBox.append(btn);
    }
    status(directionWarning || "可以直接按下一題；若要測試錄音，請先開始錄音。");
    controls();
  }
  async function updateSession(statusValue, current) {
    // Explicitly confirm persistence instead of the legacy helper that only logs errors.
    const {data:row,error} = await supabaseClient.from("test_sessions")
      .update({status:statusValue,current_question:current,total_questions:data ? data.speakingQuestions.length+data.writingQuestions.length : 1,last_active_at:new Date().toISOString()})
      .eq("id",testData.sessionId).select("id").maybeSingle();
    if (error || !row?.id) throw error || new Error("測驗紀錄未成功更新，請重試。");
  }
  async function start() {
    if (!isManual() || busy || !["idle","load-error"].includes(phase)) return;
    busy=true; phase="loading"; data=null; directions=new Map(); directionWarning="";
    deactivateAssessmentSecurityMode(); writingSecurityActive=false;
    try { sessionStorage.removeItem("toeicAssessmentTerminated"); sessionStorage.removeItem("toeicAssessmentTerminationReason"); } catch {}
    showPage("speaking"); controls();
    assessmentStageText.textContent="正在載入完整測驗";
    status("正在載入題目…");
    let step="讀取完整口說寫作題組";
    try {
      data=await loadFullAssessmentQuestions();
      if(!data?.speakingQuestions?.length||!data?.writingQuestions?.length) throw new Error("完整測驗必須有口說及寫作題目。");
      if(data.speakingQuestions.length!==11||data.writingQuestions.length!==8) directionWarning = `目前啟用題組：口說 ${data.speakingQuestions.length} 題、寫作 ${data.writingQuestions.length} 題（預期 11／8）。`;
      try {
        const rows = await window.loadSpeakingDirections();
        if (!Array.isArray(rows)) throw new Error("Directions 清單不完整");
        for (const row of rows) directions.set(Number(row.part_number),row);
        const missing = [...new Set(data.speakingQuestions.map((q,i)=>resolveSpeakingPart(q,i)))].filter(p=>!directions.has(p));
        if(missing.length) directionWarning += " 部分 Directions 未設定（Part "+missing.join(", ")+"）。";
      } catch(e) { directionWarning += " Directions 載入失敗："+errText(e)+"；測試版仍可檢查題目。"; }
      step="更新測驗紀錄";
      await updateSession("in_progress",0);
      step="顯示第一題"; index=0; phase="speaking"; renderCurrent();
    } catch (e) {
      phase="load-error"; assessmentStageText.textContent="測試載入失敗";
      assessmentPromptText.textContent=step+"失敗："+errText(e);
      assessmentPromptText.classList.remove("hidden");
      warn(step,e);
    } finally { busy=false; controls(); }
  }
  async function beginRecording() {
    if(!isManual()||busy||phase!=="speaking"||recording||pendingRecording) return;
    busy=true; stopAudio(); controls();
    try {
      recording=await startAssessmentRecording(data.speakingQuestions[index]);
      assessmentRecordingDot.classList.add("active");
      assessmentStageText.textContent="正在錄音";
      const tick=()=>status("正在錄音 "+formatAssessmentTime(Math.floor((performance.now()-recording.startedAt)/1000))+" · 按下一題或結束測試會儲存錄音");
      tick(); elapsedTimer=setInterval(tick,1000);
    } catch(e) { try{stopMediaStream();}catch{} recording=null; warn("無法開始錄音",e); }
    finally { busy=false; controls(); }
  }
  async function saveSpeaking() {
    clearTimer(); stopAudio();
    if(recording) {
      const ctx=recording; const durationSeconds=Number(((performance.now()-ctx.startedAt)/1000).toFixed(2)); recording=null; let timer;
      assessmentRecordingDot.classList.remove("active");
      try {
        if(mediaRecorder && mediaRecorder.state!=="inactive") mediaRecorder.stop();
        const blob=await Promise.race([ctx.stoppedPromise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("錄音停止逾時，請重新錄音")),8000);})]);
        if(!blob?.size) throw new Error("錄音為空，請重新錄音。");
        pendingRecording={audioBlob:blob,durationSeconds};
      } finally { clearTimeout(timer); stopMediaStream(); }
    }
    if(pendingRecording) {
      status("正在上傳及儲存錄音…");
      await persistAssessmentResponse(data.speakingQuestions[index],pendingRecording);
      pendingRecording=null; savedSpeaking++; return true;
    }
    return false;
  }
  async function openWriting() {
    phase="transition-error"; writingReady=false;
    try{
      await updateSession("in_progress",data.speakingQuestions.length);
      await startWritingAssessmentPhase(data.writingQuestions);
      phase="writing";
      // Part directions stay in the existing interface, with manual Continue and no timers.
      writingReady=true;
      writingNextButton.disabled=false;
    } catch(e) {
      showPage("speaking"); warn("進入寫作失敗",e);
      assessmentStageText.textContent="寫作載入失敗";
    }
  }
  async function next() {
    if(!isManual()||busy||phase!=="speaking"||pendingFinish) return;
    busy=true; controls();
    try {
      if(!(await saveSpeaking())) skippedSpeaking++;
      index++;
      if(index===data.speakingQuestions.length) await openWriting();
      else renderCurrent();
    } catch(e) { warn("本題尚未完成儲存，請重試",e); assessmentStageText.textContent="尚未儲存"; }
    finally { busy=false; controls(); }
  }
  async function finishRecord(early,current) {
    // A finish request is sticky on failure. Retrying never re-uploads completed responses.
    pendingFinish={early,current};
    await updateSession("completed",current);
    phase="finished"; pendingFinish=null; writingReady=false; clearTimer(); stopAudio();
    deactivateAssessmentSecurityMode(); stopWritingCountdown();
    completedStudentName.textContent=testData.studentName;
    completedTestId.textContent=testData.testId;
    completedRecordingStatus.textContent=(early?"測試已提前結束":"完整測試已結束")+ `｜口說錄音 ${savedSpeaking} 題、略過 ${skippedSpeaking} 題；寫作已儲存 ${savedWriting} 題`;
    showPage("completed");
  }
  async function finishEarly() {
    if(!isManual()||busy||!["speaking","writing","load-error","transition-error"].includes(phase)) return;
    if(!pendingFinish && !window.confirm("確定結束本次測試？目前作答將儲存，後續未作答題目不需完成。")) return;
    busy=true; controls();
    try{
      if(pendingFinish) {await finishRecord(pendingFinish.early,pendingFinish.current); return;}
      let current=0;
      if(phase==="speaking"){const saved=await saveSpeaking();current=index+(saved?1:0);}
      else if(phase==="transition-error") current=data?.speakingQuestions.length||0;
      else if(phase==="writing"){
        const q=writingQuestions[currentWritingQuestionIndex];
        if(writingReady&&pages.writing.classList.contains("active")&&q){
          const key=String(q.id||q.code||q.order||"");
          if(!savedWritingQuestionKeys.has(key)){await saveWritingResponse(q,writingAnswer.value);savedWriting++;}
        }
        current=(data?.speakingQuestions.length||0)+savedWriting;
      }
      await finishRecord(true,current);
    }catch(e){warn("結束測試失敗",e); if(phase==="writing")alert("結束測試失敗："+errText(e)+"。請重試，勿關閉頁面。");}
    finally{busy=false;controls();}
  }
  async function submitWriting(){
    if(!isManual()||busy||phase!=="writing"||!writingReady||pendingFinish) return;
    const q=writingQuestions[currentWritingQuestionIndex];if(!q)return;
    busy=true;writingQuestionSubmitting=true;controls();
    try{
      const key=String(q.id||q.code||q.order||"");
      if(!savedWritingQuestionKeys.has(key)){await saveWritingResponse(q,writingAnswer.value);savedWriting++;}
      if(currentWritingQuestionIndex===writingQuestions.length-1){await finishRecord(false,data.speakingQuestions.length+writingQuestions.length);return;}
      const previous=getWritingPartNumber(q,currentWritingQuestionIndex);
      const following=currentWritingQuestionIndex+1, newQ=writingQuestions[following];
      currentWritingQuestionIndex=following;
      if(getWritingPartNumber(newQ,following)!==previous){writingCurrentPartKey=null;showWritingPartDirections(following);}
      else renderWritingQuestion(newQ,following,writingQuestions.length);
    }catch(e){console.error("RC9.1 writing save",e);alert("本題儲存或結束失敗："+errText(e)+"。請重試，勿關閉頁面。");}
    finally{busy=false;writingQuestionSubmitting=false;controls();}
  }
  function reset() {
    clearTimer();stopAudio();try{if(recording&&mediaRecorder?.state!=="inactive")mediaRecorder?.stop();}catch{}try{if(recording)stopMediaStream();}catch{}
    phase="idle";busy=false;data=null;directions=new Map();index=0;recording=null;pendingRecording=null;savedSpeaking=0;skippedSpeaking=0;writingReady=false;savedWriting=0;pendingFinish=null;
    panel.hidden=true;writeEnd.hidden=true;for(const b of writeInterEnds)b.hidden=true;for(const id of ["writingStartContinueButton","writingDirectionsContinueButton","writingDirectionsContinueButtonBottom"]) $(id).disabled=false;writingAnswer.readOnly=false;audioBox.replaceChildren();
  }
  recordBtn.onclick=beginRecording;nextBtn.onclick=next;finishBtn.onclick=finishEarly;writeEnd.onclick=finishEarly;for(const b of writeInterEnds)b.onclick=finishEarly;
  retryBtn.onclick=async()=>{if(phase==="load-error"){await start();return;}if(phase==="transition-error"&&!busy&&!pendingFinish){busy=true;controls();try{await openWriting();}finally{busy=false;controls();}}};
  window.AssessmentTestRC91={start,submitWriting,reset};
})();
