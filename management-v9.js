'use strict';
(async()=>{
 const $=id=>document.getElementById(id),detail=$('detail');
 let rows=[],custom={},record=null,questions=[],idx=0,busy=false,dirty=false,sequence=0;
 const labels={assigned:'未繳交',in_progress:'作答中',submitted:'待批改',reviewed:'已批改',cancelled:'已取消'};
 const isScored=q=>q.score!==null&&q.score!==undefined&&q.score!==''&&Number.isFinite(Number(q.score));
 const date=v=>v?new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'未知';
 const el=(tag,t,parent)=>{const x=document.createElement(tag);x.textContent=t??'';parent.append(x);return x;};
 const btn=(t,fn,parent,primary=false)=>{const b=el('button',t,parent);b.type='button';if(primary)b.className='primary';b.onclick=fn;return b;};
 const rpc=async(name,args={})=>{const r=await supabaseClient.rpc(name,args);if(r.error)throw r.error;return r.data;};
 const edge=async body=>{const r=await supabaseClient.functions.invoke('homework-review',{body});if(r.error){let msg=r.error.message;try{const j=await r.error.context?.json();msg=j?.error||msg;}catch{}throw Error(msg);}if(r.data?.error)throw Error(r.data.error);return r.data;};
 const message=(t,error=false)=>{$('status').textContent=t;$('status').classList.toggle('error',error);};
 const permit=()=>!busy&&(!dirty||confirm('本題有尚未儲存的批改內容，確定放棄變更？'));
 const canGrade=()=>record&&['submitted','reviewed'].includes(record.status);
 const scope=()=>rows.filter(x=>($('audience').value==='all'||($('audience').value==='test')===Boolean(x.is_test))&&String(x.name||'').toLowerCase().includes($('search').value.trim().toLowerCase())&&(!$('section').value||x.section===$('section').value)&&(!$('week').value||Number($('week').value)===Number(x.week))&&(!$('state').value||($('state').value==='active'?x.status!=='cancelled':$('state').value==='pending'?['assigned','in_progress'].includes(x.status):x.status===$('state').value)));
 function renderList(){
  const visible=scope(),tbody=$('rows');tbody.replaceChildren();$('stats').replaceChildren();
  for(const [t,n] of [['符合條件',visible.length],['待批改',visible.filter(x=>x.status==='submitted').length],['已批改',visible.filter(x=>x.status==='reviewed').length],['尚未繳交',visible.filter(x=>['assigned','in_progress'].includes(x.status)).length]]){const c=el('div','',$('stats'));c.className='stat';el('span',t,c);el('strong',n,c);}
  visible.sort((a,b)=>Date.parse(b.submitted_at||b.due_at||0)-Date.parse(a.submitted_at||a.due_at||0));
  for(const x of visible){const tr=el('tr','',tbody),name=el('td',x.name||'未識別',tr);if(x.is_test){const t=el('span',' 測試',name);t.className='tag test';}
   el('td','WEEK '+x.week+' · '+(x.section==='speaking'?'口說':'寫作'),tr);
   const tag=el('span',labels[x.status]||x.status,el('td','',tr));tag.className='tag '+x.status;
   el('td',x.question_count!=null?(x.graded_count||0)+' / '+x.question_count:'—',tr);el('td',x.submitted_at?date(x.submitted_at):'—',tr);el('td',date(x.due_at),tr);btn('查看',()=>open(x),el('td','',tr));
  }
  if(!visible.length){const t=el('td','沒有符合條件的紀錄',el('tr','',tbody));t.colSpan=7;t.className='empty';}
 }
 async function open(x){if(!permit())return;dirty=false;const seq=++sequence;detail.hidden=false;detail.textContent='正在載入作業明細…';record=null;
  try{const data=await rpc('v9189_detail',{p_assignment:x.id,p_section:x.section});if(seq!==sequence)return;record=x;questions=data||[];idx=Math.max(0,questions.findIndex(q=>!isScored(q)));renderDetail();detail.scrollIntoView({block:'start',behavior:'smooth'});}catch(e){if(seq===sequence)detail.textContent='載入失敗：'+e.message;}
 }
 function setBusy(v){busy=v;detail.querySelectorAll('button,textarea,input,select').forEach(b=>{if(v){b.dataset.wasDisabled=b.disabled?'1':'0';b.disabled=true;}else if(b.dataset.wasDisabled!==undefined){b.disabled=b.dataset.wasDisabled==='1';delete b.dataset.wasDisabled;}});$('reload').disabled=v;}
 function go(j){if(!permit())return;dirty=false;idx=j;renderDetail();}
 const makeAudio=(q,parent)=>{
  const status=el('p','',parent);
  if(!q.recording){status.textContent='尚未儲存學生錄音';return;}
  const player=el('audio','',parent);player.controls=true;player.preload='none';
  const bar=el('div','',parent);bar.className='actions';
  const play=btn('載入／更新播放連結',async()=>{play.disabled=true;try{const z=await supabaseClient.storage.from('hw-v904-recordings').createSignedUrl(q.recording,300);if(z.error)throw z.error;player.src=z.data.signedUrl;status.textContent='連結有效 5 分鐘';}catch(e){status.textContent=e.message;}finally{play.disabled=false;}},bar);
  const dl=btn('下載錄音',async()=>{dl.disabled=true;try{const z=await supabaseClient.storage.from('hw-v904-recordings').download(q.recording);if(z.error)throw z.error;const u=URL.createObjectURL(z.data),a=document.createElement('a');a.href=u;a.download='WEEK-'+record.week+'-Q'+q.position+'.'+q.recording.split('.').pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}catch(e){status.textContent=e.message;}finally{dl.disabled=false;}},bar);
  play.onclick();
 };
 async function transcribe(q,regenerate=false){const r=await edge({action:'transcribe',assignmentId:record.id,section:record.section,allocationId:q.id,regenerate});q.ai_transcript=r.transcript;return r.transcript;}
 function renderDetail(){
  detail.replaceChildren();if(!record)return;
  const top=el('div','',detail);top.className='row split';el('h2',(record.name||'學生')+' · WEEK '+record.week+' · '+(record.section==='speaking'?'口說':'寫作'),top);
  const bar=el('div','',top);bar.className='actions';if(record.is_test){const b=el('span','測試紀錄',bar);b.className='tag test';}
  el('p',labels[record.status]||record.status,bar);
  const controls=el('div','',detail);controls.className='actions';const overall=el('p','',detail);overall.className='status';
  if(canGrade()){
   btn('匯出 PDF',async()=>{if(busy)return;if(dirty){overall.textContent='請先儲存本題批改，再匯出。';return;}if(!confirm('建立含 30 天有效音檔 QR Code 的報告？持有連結者可播放錄音，請僅傳給對應學生。'))return;const win=window.open('','_blank');if(!win){overall.textContent='請允許彈出視窗後再試';return;}try{win.opener=null;win.document.write('<p>正在建立作業報告…</p>');}catch{}
    setBusy(true);try{let result;try{result=await edge({action:'links',assignmentId:record.id,section:record.section});}catch(e){if(!confirm('音檔連結建立失敗：'+e.message+'。是否匯出不含 QR Code 的報告？')){win.close();return;}result={links:{},warnings:['未建立音檔連結']};}
    // Re-read saved answers and grades so export does not rely on stale or unsaved values.
    const latest=await rpc('v9189_detail',{p_assignment:record.id,p_section:record.section});const html=await HomeworkReportRC89.build(record,latest,custom,result);win.document.open();win.document.write(html);win.document.close();overall.textContent='報告已開啟，請按列印／另存 PDF。'+(result.warnings?.length?'部分音檔連結無法建立，請查看報告提示。':'');}
    catch(e){win.close();overall.textContent='匯出失敗：'+e.message;}finally{setBusy(false);}},controls,true);
   btn('撤銷已發放的音檔連結',async()=>{if(busy||!confirm('確定撤銷此作業科目已建立的 QR 音檔連結？原始錄音及成績會保留。'))return;setBusy(true);try{await rpc('v9189_revoke_audio',{p_assignment:record.id,p_section:record.section});overall.textContent='已撤銷音檔連結';}catch(e){overall.textContent=e.message;}finally{setBusy(false);}},controls);
   if(record.section==='speaking')btn('批次產生缺少的逐字稿',async()=>{if(busy||dirty){overall.textContent='請先儲存本題批改';return;}const pending=questions.filter(q=>q.recording&&!q.ai_transcript);if(!pending.length){overall.textContent='沒有待轉錄音檔';return;}if(!confirm('將 '+pending.length+' 題錄音傳至既有 OpenAI 語音辨識服務，可能產生 API 費用。繼續？'))return;setBusy(true);const failed=[];let n=0;try{for(const q of pending){overall.textContent='轉錄中 '+(n+1)+' / '+pending.length;try{await transcribe(q);}catch(e){failed.push('Q'+q.position+' '+e.message);}n++;}}finally{setBusy(false);renderDetail();const msg=detail.querySelector('.status');msg.textContent='已完成 '+(n-failed.length)+' 題'+(failed.length?'；失敗：'+failed.join('；'):'');}},controls);
  }
  if(!questions.length){el('p','沒有作答明細',detail);return;}
  const count=questions.filter(isScored).length;el('p','批改進度 '+count+' / '+questions.length+' 題',detail);
  const nav=el('div','',detail);nav.className='progressnav';btn('上一題',()=>go(idx-1),nav).disabled=idx===0;
  questions.forEach((q,j)=>{const b=btn('Q'+(j+1)+(isScored(q)?' ✓':''),()=>go(j),nav);b.className=(j===idx?'current ':'')+(isScored(q)?'done':'');b.disabled=j===idx;});btn('下一題',()=>go(idx+1),nav).disabled=idx===questions.length-1;
  const q=questions[idx],spec=HomeworkRubricsRC89.get(record.section,q.part,custom,q.rubric),grid=el('div','',detail);grid.className='review-grid';
  const left=el('section','',grid);left.className='review-block';el('h3','Question '+q.position+' · '+spec.name,left);if(q.code)el('small',q.code,left);
  for(const t of [HomeworkGroupRC89.cleanDirections(q.directions),q.passage,q.prompt])if(t)el('div',t,left).className='review-text';
  if(q.image){const image=el('img','',left);image.src=HomeworkGroupRC89.src(q.image);image.alt='題目圖片';}
  for(const [label,source] of [['共用情境音檔',HomeworkGroupRC89.sharedAudio(q)],['題目音檔',q.audio]])if(source){el('strong',label,left);const audio=el('audio','',left);audio.controls=true;audio.preload='none';audio.src=HomeworkGroupRC89.src(source);}
  if(!q.snapshot||q.metadata_live){const note=el('p',!q.snapshot?'舊作業題目可能取自現有題庫，非完整歷史快照。':'舊作業的附加素材可能取自現有題庫。',left);note.className='warning';}
  el('h3',record.section==='speaking'?'學生錄音':'學生原始作答',left);
  let aiBox=null;
  if(record.section==='speaking'){makeAudio(q,left);const label=el('label','AI 原始逐字稿',left);aiBox=el('textarea','',label);aiBox.readOnly=true;aiBox.value=q.ai_transcript||'';aiBox.placeholder='尚未產生逐字稿';if(canGrade()&&q.recording){btn(q.ai_transcript?'重新自動轉錄':'自動產生逐字稿',async()=>{if(busy)return;const regenerate=!!q.ai_transcript;if(!confirm((regenerate?'重新':'開始')+'使用 OpenAI 辨識此錄音？可能產生 API 費用。'))return;setBusy(true);try{overall.textContent='正在轉錄…';aiBox.value=await transcribe(q,regenerate);overall.textContent='逐字稿已儲存，請播放錄音核對。';}catch(e){overall.textContent='轉錄失敗：'+e.message;}finally{setBusy(false);}},left);}}
  else el('div',q.answer||'尚未儲存作答',left).className='review-text';
  const right=el('section','',grid);right.className='review-block';el('h3','教師評分與批改',right);el('p',spec.criteria,right).className='muted';
  const rubric=el('div','',right);rubric.className='rubric';
  const scoreLabel=el('label','評分（0–'+spec.max+' 分）',right),score=el('select','',scoreLabel);score.add(new Option('請選擇',''));spec.levels.forEach((v,i)=>{score.add(new Option(i+' 分',i));const line=el('div','',rubric);el('strong',i+' 分',line);el('span',v,line);});score.value=isScored(q)?String(q.score):'';
  score.disabled=!canGrade();function selectRubric(){[...rubric.children].forEach((x,i)=>x.classList.toggle('selected',score.value!==''&&i===Number(score.value)));}selectRubric();score.onchange=()=>{dirty=true;selectRubric();};
  const field=(label,value,len)=>{const l=el('label',label,right),t=el('textarea','',l);t.value=value||'';t.maxLength=len;t.disabled=!canGrade();t.oninput=()=>{dirty=true;};return t;};
  const confirmed=record.section==='speaking'?field('老師核對逐字稿（保留原始用詞）',q.confirmed_transcript,30000):null;
  if(confirmed&&canGrade())btn('將 AI 逐字稿帶入核對欄',()=>{if(!q.ai_transcript)return;if(confirmed.value&&!confirm('覆蓋目前核對欄內容？'))return;confirmed.value=q.ai_transcript;dirty=true;},right);
  const corrected=field('Teacher’s Corrected Answer｜老師修正版',q.corrected,50000),feedback=field('Teacher Feedback｜評語',q.feedback,20000);
  if(q.legacy_grade)el('small','已帶入舊版評分；儲存後建立新版批改紀錄。',right);
  if(canGrade()){
   btn('儲存本題批改',async()=>{if(busy||score.value===''){overall.textContent='請選擇分數';return;}setBusy(true);try{await rpc('v9189_review_save',{p_id:q.id,p_score:Number(score.value),p_feedback:feedback.value,p_corrected:corrected.value,p_confirmed:confirmed?.value||'',p_rubric:spec.levels});Object.assign(q,{score:Number(score.value),feedback:feedback.value,corrected:corrected.value,confirmed_transcript:confirmed?.value||'',rubric:spec.levels,legacy_grade:false});dirty=false;record.question_count=questions.length;record.graded_count=questions.filter(isScored).length;record.status=record.graded_count===questions.length?'reviewed':'submitted';renderList();setBusy(false);renderDetail();detail.querySelector('.status').textContent='已儲存本題批改';}catch(e){overall.textContent='儲存失敗：'+e.message;}finally{setBusy(false);}},right,true);
  }else el('p','學生正式繳交後才可儲存批改及產生報告。',right).className='muted';
 }
 async function load(){if(!permit())return;dirty=false;message('載入中…');$('reload').disabled=true;try{if(!await requireTeacherAccess())return;[rows,custom]=await Promise.all([rpc('v9189_admin'),HomeworkRubricsRC89.load()]);rows=rows||[];$('panel').hidden=false;renderList();message('已載入作業紀錄');if(record){const r=rows.find(x=>x.id===record.id&&x.section===record.section);if(r)await open(r);else{record=null;detail.hidden=true;}}}catch(e){message('載入失敗：'+e.message,true);}finally{$('reload').disabled=false;}}
 for(const id of ['audience','search','section','week','state'])$(id).oninput=renderList;$('reload').onclick=load;
 window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
 await load();
})();
