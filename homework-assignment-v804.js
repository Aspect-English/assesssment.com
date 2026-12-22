"use strict";
/* V8.0.4 teacher-only assignment panel. No student exam flow yet. */
(()=>{
 const $=id=>document.getElementById(id); if(!$('hwAssignPanel'))return;
 let students=[], codeInfo=new Map(), codeError=false, testIds=new Set(); const isTest=id=>testIds.has(id); const audience=(type,id)=>type==="all"||(type==="test"?isTest(id):!isTest(id));
 const translate=t=>({'Homework already assigned to this student':'此學生已被指派本週作業','Student entitlement missing or expires before due date':'學生權益不足或早於截止日','Invalid assignment dates':'作業日期無效','Already cancelled':'作業已取消','Selection no longer eligible':'題目已不符合條件，請重新預覽','Teacher permission required':'需要教師權限'}[String(t)]||String(t));
 const say=t=>{$('hwAssignMessage').textContent=t; if($('rc5HistoryMessage')) $('rc5HistoryMessage').textContent=t;};
 const showTab=name=>{document.querySelectorAll('[data-hw-page]').forEach(p=>p.hidden=p.dataset.hwPage!==name);document.querySelectorAll('[data-hw-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hwTab===name)));};
 document.querySelectorAll('[data-hw-tab]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.hwTab))); 
 const dt=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString();};
 async function refresh(){
  if(typeof supabaseClient==='undefined'){say('Supabase client 未載入');return;}
  const {data,error}=await supabaseClient.rpc('hw_v804_students');
  if(error){say('學生清單讀取失敗：'+error.message);$('hwStudentMessage').textContent='學生清單讀取失敗：'+error.message;return false;}
  const marker=await supabaseClient.rpc('v9189_test_students_list');if(marker.error){say('學生類型讀取失敗：'+marker.error.message);return false;}testIds=new Set(marker.data||[]);students=data||[]; const result=await supabaseClient.rpc("v901d_student_code_list"); codeError=!!result.error; codeInfo=new Map((result.data||[]).map(x=>[x.student_id,x])); const sel=$('hwAssignStudent');const previous=sel.value;sel.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='請選擇學生';sel.append(blank);
  for(const x of data||[]){const o=document.createElement('option');o.value=x.id;o.textContent=(isTest(x.id)?'測試｜':'')+(x.display_name||'學生');sel.append(o);}
  if(previous && students.some(x=>x.id===previous))sel.value=previous;
  const manage=$('hwManageStudent');const previousManage=manage.value;manage.replaceChildren();
  const mblank=document.createElement('option');mblank.value='';mblank.textContent='請選擇學生';manage.append(mblank);
  for(const x of students){const o=document.createElement('option');o.value=x.id;o.textContent=(isTest(x.id)?'測試｜':'')+(x.display_name||'學生');manage.append(o);}
  if(previousManage && students.some(x=>x.id===previousManage))manage.value=previousManage;syncName();renderStudents();
  if(!data?.length)say('目前沒有學生帳號。請至學生管理新增學生。');
  await history();return true;
 }
 async function history(){const set=Number(($('hwCurrentTitle')?.textContent||'').match(/\d+/)?.[0]);if(!set)return;
  const {data,error}=await supabaseClient.from('hw_v804_assignments').select('id,student_id,set_number,status,opens_at,due_at,cancel_reason').eq('set_number',set).order('created_at',{ascending:false}).limit(30);
  const target=$('hwAssignHistory');target.replaceChildren();if(error){say('指派紀錄讀取失敗：'+error.message);return;}
  const filter=$('hwHistoryFilter').value; const scoped=(data||[]).filter(x=>audience($('hwHistoryAudience').value,x.student_id));const visible=scoped.filter(x=>filter==='all'||(filter==='cancelled'?x.status==='cancelled':x.status!=='cancelled'));
  const heading=document.createElement('strong');heading.textContent=`Homework ${set} 有效 ${scoped.filter(x=>x.status!=='cancelled').length||0} 筆 · 已取消 ${scoped.filter(x=>x.status==='cancelled').length||0} 筆（最近 30 筆）`;target.append(heading);
  const labels={assigned:'尚未開始',in_progress:'作答中',submitted:'已繳交',reviewed:'已批改',cancelled:'已取消'};
  for(const x of visible){const row=document.createElement('div');row.className='v91-history-row';row.dataset.status=x.status;const name=students.find(s=>s.id===x.student_id)?.display_name||'未列於學生清單';const p=document.createElement('p');p.textContent=`${name}｜${labels[x.status]||x.status}｜截止 ${new Date(x.due_at).toLocaleString('zh-TW')}`;row.append(p);if(x.cancel_reason){const note=document.createElement('p');note.textContent='取消原因：'+x.cancel_reason;row.append(note);}
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){say('操作失敗：'+translate(e.message||e));}finally{b.disabled=false;}};row.append(b);};
  const manage=async(action,reason,opens,due)=>{const r=await supabaseClient.rpc('v9083_manage',{p_id:x.id,p_action:action,p_reason:reason,p_opens:opens,p_due:due});if(r.error)throw r.error;await history();say(action==='cancel'?'已取消，歷史紀錄保留。':'期限已更新。');};
  if(x.status==='cancelled'){button('重新指派',async()=>{$('hwAssignStudent').value=x.student_id;if(!$('hwAssignStudent').value)throw Error('學生不在清單中');showTab('assign');$('hwAssignButton').focus();say('請設定新期限，再點選預覽及選擇作業題目。');});}else{button('取消指派',async()=>{if(!confirm(`確定取消 ${name} 的作業？已儲存作答及錄音保留。`))return;const reason=prompt('取消原因（選填）','');if(reason===null)return;if(!confirm('確認停止學生使用此份作業？'))return;await manage('cancel',reason,null,null);});if(['assigned','in_progress'].includes(x.status))button('修改期限',async()=>{const local=t=>{const d=new Date(t);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};const o=prompt('開放時間（YYYY-MM-DDTHH:mm）',local(x.opens_at));if(o===null)return;const d=prompt('截止時間（YYYY-MM-DDTHH:mm）',local(x.due_at));if(d===null)return;if(!dt(o)||!dt(d))throw Error('日期格式錯誤');await manage('dates',null,dt(o),dt(d));});}target.append(row);}

 }

 function syncName(){const item=students.find(x=>x.id===$('hwManageStudent').value);$('hwStudentName').value=item?.display_name||'';}
 function renderStudents(){
  const q=$('hwStudentSearch').value.trim().toLowerCase();const rows=$('hwStudentRows');rows.replaceChildren();
  const scoped=students.filter(x=>audience($('hwStudentAudience').value,x.id));const filtered=scoped.filter(x=>[x.display_name].some(v=>String(v||'').toLowerCase().includes(q)));
  $('hwStudentCount').textContent=`${filtered.length} / ${scoped.length} 人`;
  for(const x of filtered){const tr=document.createElement('tr');for(const value of [(isTest(x.id)?'測試｜':'')+(x.display_name||'未設定姓名'),codeInfo.get(x.id)?.expires?new Date(codeInfo.get(x.id).expires).toLocaleString('zh-TW'):'—',codeError?'讀取失敗':!codeInfo.has(x.id)?'未發放':codeInfo.get(x.id).revoked?'已停用':Date.parse(codeInfo.get(x.id).expires)<=Date.now()?'已到期':'使用中']){const td=document.createElement('td');td.textContent=value;tr.append(td);}const td=document.createElement('td'),b=document.createElement('button');b.type='button';b.textContent='編輯';b.addEventListener('click',()=>{$('hwManageStudent').value=x.id;syncName();$('hwStudentMessage').textContent='';$('hwStudentName').focus();});const del=document.createElement('button');del.type='button';del.textContent='刪除';del.classList.add('student-delete');del.addEventListener('click',async e=>{e.stopPropagation();if(!confirm(`確定刪除（封存）「${x.display_name||'學生'}」？將撤銷代碼及作業權益，保留歷史紀錄。`))return;del.disabled=true;const m=$('d6StudentMsg');m.textContent='處理中…';try{const {error}=await supabaseClient.rpc('v901d_archive_student',{p_student:x.id});if(error)throw error;const ok=await refresh();m.textContent=ok?'學生已封存，歷史紀錄保留。':'已封存，請重新載入清單。';}catch(e){m.textContent='刪除失敗：'+(e.message||e);}finally{del.disabled=false;}});const actions=document.createElement('div');actions.className='student-row-actions';const done=document.createElement("button");done.type="button";done.textContent="已完成題目";done.onclick=()=>completed(x.id).catch(e=>alert(e.message));actions.append(b,done,del);td.append(actions);tr.append(td);rows.append(tr);}
  if(!filtered.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=4;td.textContent=q?'找不到符合的學生':'目前沒有學生';tr.append(td);rows.append(tr);}
 }
 document.addEventListener('d5-refresh-codes',async()=>{const r=await supabaseClient.rpc('v901d_student_code_list');codeError=!!r.error;codeInfo=new Map((r.data||[]).map(x=>[x.student_id,x]));renderStudents();});
 $('hwStudentSearch').addEventListener('input',renderStudents);$('hwStudentAudience').addEventListener('change',renderStudents);$('hwHistoryAudience').addEventListener('change',history);
 $('hwManageStudent').addEventListener('change',syncName);
 $('hwStudentReload').addEventListener('click',async()=>{if(await refresh())$('hwStudentMessage').textContent='學生清單已重新載入';});
 $('hwStudentRename').addEventListener('click',async()=>{
  const id=$('hwManageStudent').value,name=$('hwStudentName').value.trim();
  if(!id){$('hwStudentMessage').textContent='請先選擇學生';return;}
  if(!name||name.length>80){$('hwStudentMessage').textContent='請輸入 1～80 字的學生姓名';return;}
  const btn=$('hwStudentRename');btn.disabled=true;
  try{
   const {error}=await supabaseClient.rpc('hw_v804_rename_student',{p_student:id,p_name:name});
   if(error)throw error;
   if(await refresh())$('hwStudentMessage').textContent='學生姓名已儲存至 Supabase';
  }catch(e){$('hwStudentMessage').textContent='修改失敗：'+(e.message||e);}
  finally{btn.disabled=false;}
 });
 $('hwHistoryFilter').addEventListener('change',history);
 $('hwAssignSearch').addEventListener('input',()=>{const q=$('hwAssignSearch').value.trim().toLowerCase();const sel=$('hwAssignStudent');for(const o of sel.options)o.hidden=!!o.value&&!o.textContent.toLowerCase().includes(q)&&o.value!==sel.value;});
 $('hwSevenDays').addEventListener('click',()=>{const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);const start=new Date($('hwAssignOpen').value||Date.now());if(!Number.isFinite(start.getTime()))return;const end=new Date(start);end.setDate(end.getDate()+7);$('hwAssignOpen').value=local(start);$('hwAssignDue').value=local(end);say('已設定七天，仍須符合學生代碼期限。');});
 async function completed(student){
  if(!student){say('請先選擇學生');return;}
  const r=await supabaseClient.rpc('v9103_completed_list',{p_student:student});if(r.error)throw r.error;
  const d=document.createElement('dialog');d.className='v91-preview';const el=(tag,t,parent=d)=>{const e=document.createElement(tag);e.textContent=t;parent.append(e);return e;};
  el('h2','已完成題目｜'+(students.find(x=>x.id===student)?.display_name||'學生'));
  el('p','勾選紙本已完成題目，儲存後自動排除。線上已使用題目仍受原有去重規則保護。');
  const search=el('input','');search.type='search';search.placeholder='搜尋題本、頁碼、題型或題目';const body=el('div','');body.className='v91-preview-body';const status=el('p','');const rows=(r.data||[]).map(q=>{const line=el('div','',body);line.className='v91-unit';const label=el('label','',line);const c=document.createElement('input');c.type='checkbox';c.checked=q.manual;label.append(c,document.createTextNode(' '+[q.code,q.section,q.kind,q.title].filter(Boolean).join('｜')));if(q.used)el('small','線上已使用／已指派',line);const details=el('details','',line);el('summary','查看題目',details);el('p',q.content||'圖片或音檔題，請依題目代碼確認',details);return {q,c,line};});
  const show=()=>{for(const x of rows)x.line.hidden=!x.line.textContent.toLowerCase().includes(search.value.toLowerCase());status.textContent=`紙本已完成 ${rows.filter(x=>x.c.checked).length} 題`;};search.oninput=show;d.addEventListener('change',show);show();
  const footer=el('div','');footer.className='v91-preview-footer';const all=el('button','勾選搜尋結果',footer);all.onclick=()=>{rows.filter(x=>!x.line.hidden).forEach(x=>x.c.checked=true);show();};const close=el('button','取消',footer);close.onclick=()=>d.close();const save=el('button','儲存完成紀錄',footer);save.className='v91-primary';save.onclick=async()=>{save.disabled=true;close.disabled=true;try{const changes=rows.filter(x=>x.c.checked!==x.q.manual).map(x=>({id:x.q.id,done:x.c.checked}));const z=await supabaseClient.rpc('v9103_completed_save',{p_student:student,p_changes:changes});if(z.error)throw z.error;d.close();say('已儲存完成紀錄');}catch(e){status.textContent='儲存失敗：'+e.message;}finally{save.disabled=false;close.disabled=false;}};d.addEventListener('cancel',e=>{if(save.disabled)e.preventDefault();});d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();
 }
 $('hwCompletedButton').onclick=()=>completed($('hwAssignStudent').value).catch(e=>say('讀取失敗：'+e.message));
 async function preview(mode,copyFrom){
  const building=mode==='build', template=mode==='template';
  const student=$('hwAssignStudent').value,set=Number(($('hwCurrentTitle')?.textContent||'').match(/\d+/)?.[0]);
  const opens=dt($('hwAssignOpen').value),due=dt($('hwAssignDue').value);
  if(!building&&(!student||!set||!opens||!due||new Date(due)<=new Date(opens))){say('請選學生並設定有效的開放及截止時間');return;}
  const btn=$(building?'hwWeekBuild':'hwAssignButton');btn.disabled=true;
  const custom=building||template||mode==='custom';
  const args={p_student:student,p_set:set,p_opens:opens,p_due:due};
  try{
   const {data,error}=await supabaseClient.rpc(building?'v9104_bank':custom?'v9102_candidates':'v9082_candidates',building?{p_set:set}:args);if(error)throw error;
   let bankParts=null; if(!building){const baseline=await supabaseClient.rpc('v9104_bank',{p_set:set});if(!baseline.error)bankParts=baseline.data?.parts||null;} let saved=null, skipped=0; if(building||template){const r=await supabaseClient.rpc('v9104_load',{p_set:copyFrom||set});if(r.error)throw r.error;saved=r.data;if((template||copyFrom)&&!saved)throw Error('此週尚未建立共用組題'); if(saved){const available=new Set(data.parts.flatMap(p=>p.units.map(u=>JSON.stringify(u))));skipped=Object.values(saved).flat().filter(u=>!available.has(JSON.stringify(u))).reduce((n,u)=>n+u.length,0);}} 
   const dialog=document.createElement('dialog');dialog.className='v91-preview';
   const el=(tag,text,parent=dialog)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;};
   el('h2',`WEEK ${set} ${building?"共用組題":"指派前預覽"}`);el('p',custom?'自由勾選本週要做的題目；不必每個 Part 都選。個別指派時會排除學生已完成題目。Part 3、4 仍以完整題組選取。':'自動預選，可手動勾選替換。Part 3、4 以完整題組為單位。');
   if(saved)el('p',`已載入共用組題；${skipped} 題因已使用或不再符合資格而排除，可手動補選。`);
   const controls=[]; const tabs=el('div','');tabs.className='v91-tabs';const search=el('input','');search.type='search';search.placeholder='搜尋目前 Part 的題目或內容';search.setAttribute('aria-label','搜尋題目');const body=el('div','');body.className='v91-preview-body';const status=el('p','');status.className='v91-validation';
   for(const part of data.parts){const field=el('fieldset','',body);el('legend',`${part.section==='speaking'?'口說':'寫作'} Part ${part.part}：${custom?'自由選題':`需 ${part.needed} 組／單位`}，可用 ${part.units.length} 組／單位`,field);if(bankParts){const base=bankParts.find(p=>p.section===part.section&&p.part===part.part);if(base){const available=new Set(part.units.map(u=>JSON.stringify(u)));const excluded=base.units.filter(u=>!available.has(JSON.stringify(u))).reduce((n,u)=>n+u.length,0);if(excluded)el('p',`此學生有 ${excluded} 題因已使用或其他資格限制而排除。`,field);}}if(!part.units.length)el('p','沒有可用題目：請確認題目已啟用、用途為學生作業或共用題庫；口說 P3/P4 須為完整題組。',field);
    const shuffled=[...part.units];for(let j=shuffled.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[shuffled[j],shuffled[k]]=[shuffled[k],shuffled[j]];}
    const boxes=[];for(const unit of shuffled){const line=el('div','',field);line.className='v91-unit';const label=el('label','',line);const c=document.createElement('input');c.type='checkbox';c.checked=saved? (saved[`${part.section}:${part.part}`]||[]).some(u=>JSON.stringify(u)===JSON.stringify(unit)):!custom&&boxes.length<part.needed;label.append(c,document.createTextNode(' '+unit.map(id=>data.questions[id]?.code||id).join(' / ')));boxes.push({c,unit,line});const details=el('details','',line);el('summary','查看題目與素材',details);for(const id of unit){const q=data.questions[id];if(!q)continue;el('p',[q.code,q.title,q.passage,q.prompt].filter(Boolean).join('｜'),details);for(const [key,tag] of [['image','img'],['audio','audio']]){if(!q[key])continue;try{const url=new URL(q[key]);if(!['https:','http:'].includes(url.protocol))continue;const media=document.createElement(tag);media.src=url.href;if(tag==='audio'){media.controls=true;media.preload='none';}else{media.loading='lazy';media.style.maxWidth='100%';}details.append(media);}catch{}}}}
    controls.push({part,boxes,field});}
   let active=0;const tabButtons=controls.map((x,i)=>{const b=el('button','',tabs);b.type='button';b.onclick=()=>{active=i;search.value='';show();};return b;});
   const show=()=>{controls.forEach((x,i)=>{x.field.hidden=i!==active;tabButtons[i].setAttribute('aria-pressed',String(i===active));tabButtons[i].textContent=`${x.part.section==='speaking'?'口說':'寫作'} P${x.part.part} · ${x.boxes.filter(b=>b.c.checked).length}${custom?'':`/${x.part.needed}`}`;for(const b of x.boxes)b.line.hidden=i===active&&!b.line.textContent.toLowerCase().includes(search.value.toLowerCase());});};search.oninput=show;
   const footer=el('div','');footer.className='v91-preview-footer';const reroll=el('button',custom?'清除全部選取':'重新抽題',footer);reroll.type='button';reroll.onclick=()=>{for(const x of controls){const a=[...x.boxes];for(let j=a.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[a[j],a[k]]=[a[k],a[j]];}a.forEach((b,i)=>b.c.checked=!custom&&i<x.part.needed);}validate();};const cancel=el('button','取消',footer);cancel.type='button';const submit=el('button',building?'儲存本週組題':'確認指派',footer);submit.type='button';submit.className='v91-primary';
   const validate=()=>{const errors=controls.filter(x=>x.boxes.filter(b=>b.c.checked).length!==x.part.needed);status.textContent=errors.map(x=>`${x.part.section} P${x.part.part}：需 ${x.part.needed}，已選 ${x.boxes.filter(b=>b.c.checked).length}，可用 ${x.boxes.length}`).join('；');if(custom){const n=controls.flatMap(x=>x.boxes.filter(b=>b.c.checked).flatMap(b=>b.unit)).length;status.textContent=`本週已選 ${n} 題（跨 Part 保留選取）`;submit.disabled=n===0;}else submit.disabled=errors.length>0;show();};
   dialog.addEventListener('change',validate);validate();document.body.append(dialog);
   await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});cancel.onclick=()=>dialog.close();submit.onclick=async()=>{if(!confirm(building?'確定儲存本週共用組題？不影響已指派作業。':'確定指派預覽中的題目？'))return;submit.disabled=true;cancel.disabled=true;reroll.disabled=true;try{const selection=Object.fromEntries(controls.map(x=>[`${x.part.section}:${x.part.part}`,x.boxes.filter(b=>b.c.checked).map(b=>b.unit)]));const r=await supabaseClient.rpc(building?'v9104_save':custom?'v9102_confirm':'v9082_confirm',building?{p_set:set,p_selection:selection}:{...args,p_selection:selection});if(r.error)throw r.error;if(building){$('hwWeekStatus').textContent=`WEEK ${set} 共用組題已儲存`;dialog.close();}else{say('學生作業指派成功！');dialog.close();await history();}}catch(e){cancel.disabled=false;reroll.disabled=false;validate();status.textContent='指派失敗：'+translate(e.message||e);}};dialog.addEventListener('cancel',e=>{if(cancel.disabled)e.preventDefault();});dialog.showModal();});dialog.remove();
  }catch(e){(building?$('hwWeekStatus'):$('hwAssignMessage')).textContent='預覽失敗：'+translate(e.message||e);}finally{btn.disabled=false;}
 }
 $('hwAssignButton').onclick=()=>preview($('hwAssignMode').value);
 $('hwWeekBuild').onclick=()=>preview('build');
 $('hwWeekCopy').onclick=()=>{const v=prompt('輸入要複製的來源週次（1–15）');if(v===null)return;const n=Number(v);if(!Number.isInteger(n)||n<1||n>15){alert('請輸入 1–15');return;}preview('build',n);};
 const observer=new MutationObserver(()=>{history();});if($('hwCurrentTitle'))observer.observe($('hwCurrentTitle'),{childList:true});
 refresh();
})();
