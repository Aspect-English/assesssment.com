"use strict";
/* V8.0.4 teacher-only assignment panel. No student exam flow yet. */
(()=>{
 const $=id=>document.getElementById(id); if(!$('hwAssignPanel'))return;
 let students=[], codeInfo=new Map(), codeError=false;
 const translate=t=>({'Homework already assigned to this student':'此學生已被指派本週作業','Student entitlement missing or expires before due date':'學生權益不足或早於截止日','Invalid assignment dates':'作業日期無效','Already cancelled':'作業已取消','Selection no longer eligible':'題目已不符合條件，請重新預覽','Teacher permission required':'需要教師權限'}[String(t)]||String(t));
 const say=t=>{$('hwAssignMessage').textContent=t;};
 const dt=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString();};
 async function refresh(){
  if(typeof supabaseClient==='undefined'){say('Supabase client 未載入');return;}
  const {data,error}=await supabaseClient.rpc('hw_v804_students');
  if(error){say('學生清單讀取失敗：'+error.message);$('hwStudentMessage').textContent='學生清單讀取失敗：'+error.message;return false;}
  students=data||[]; const result=await supabaseClient.rpc("v901d_student_code_list"); codeError=!!result.error; codeInfo=new Map((result.data||[]).map(x=>[x.student_id,x])); const sel=$('hwAssignStudent');const previous=sel.value;sel.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='請選擇學生';sel.append(blank);
  for(const x of data||[]){const o=document.createElement('option');o.value=x.id;o.textContent=(x.display_name||x.email||'學生')+' ('+(x.email||x.id)+')';sel.append(o);}
  if(previous && students.some(x=>x.id===previous))sel.value=previous;
  const manage=$('hwManageStudent');const previousManage=manage.value;manage.replaceChildren();
  const mblank=document.createElement('option');mblank.value='';mblank.textContent='請選擇學生';manage.append(mblank);
  for(const x of students){const o=document.createElement('option');o.value=x.id;o.textContent=(x.display_name||x.email||'學生')+' ('+(x.email||x.id)+')';manage.append(o);}
  if(previousManage && students.some(x=>x.id===previousManage))manage.value=previousManage;syncName();renderStudents();
  if(!data?.length)say('目前沒有學生帳號。請至學生管理新增學生。');
  await history();return true;
 }
 async function history(){const set=Number(($('hwCurrentTitle')?.textContent||'').match(/\d+/)?.[0]);if(!set)return;
  const {data,error}=await supabaseClient.from('hw_v804_assignments').select('id,student_id,set_number,status,opens_at,due_at,cancel_reason').eq('set_number',set).order('created_at',{ascending:false}).limit(30);
  const target=$('hwAssignHistory');target.replaceChildren();if(error){say('指派紀錄讀取失敗：'+error.message);return;}
  const heading=document.createElement('strong');heading.textContent=`Homework ${set} 已指派 ${data?.length||0} 筆（最多顯示 30 筆）`;target.append(heading);
  const labels={assigned:'尚未開始',in_progress:'作答中',submitted:'已繳交',reviewed:'已批改',cancelled:'已取消'};
  for(const x of data||[]){const row=document.createElement('div');row.style.cssText='padding:10px 0;border-bottom:1px solid #ddd';const name=students.find(s=>s.id===x.student_id)?.display_name||'未列於學生清單';const p=document.createElement('p');p.textContent=`${name}｜${labels[x.status]||x.status}｜截止 ${new Date(x.due_at).toLocaleString('zh-TW')}`;row.append(p);if(x.cancel_reason){const note=document.createElement('p');note.textContent='取消原因：'+x.cancel_reason;row.append(note);}
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){say('操作失敗：'+translate(e.message||e));}finally{b.disabled=false;}};row.append(b);};
  const manage=async(action,reason,opens,due)=>{const r=await supabaseClient.rpc('v9083_manage',{p_id:x.id,p_action:action,p_reason:reason,p_opens:opens,p_due:due});if(r.error)throw r.error;await history();say(action==='cancel'?'已取消，歷史紀錄保留。':'期限已更新。');};
  if(x.status==='cancelled'){button('重新指派',async()=>{$('hwAssignStudent').value=x.student_id;if(!$('hwAssignStudent').value)throw Error('學生不在清單中');$('hwAssignButton').focus();say('請設定新期限，再點選預覽及選擇作業題目。');});}else{button('取消指派',async()=>{if(!confirm(`確定取消 ${name} 的作業？已儲存作答及錄音保留。`))return;const reason=prompt('取消原因（選填）','');if(reason===null)return;if(!confirm('確認停止學生使用此份作業？'))return;await manage('cancel',reason,null,null);});if(['assigned','in_progress'].includes(x.status))button('修改期限',async()=>{const local=t=>{const d=new Date(t);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};const o=prompt('開放時間（YYYY-MM-DDTHH:mm）',local(x.opens_at));if(o===null)return;const d=prompt('截止時間（YYYY-MM-DDTHH:mm）',local(x.due_at));if(d===null)return;if(!dt(o)||!dt(d))throw Error('日期格式錯誤');await manage('dates',null,dt(o),dt(d));});}target.append(row);}

 }

 function syncName(){const item=students.find(x=>x.id===$('hwManageStudent').value);$('hwStudentName').value=item?.display_name||'';}
 function renderStudents(){
  const q=$('hwStudentSearch').value.trim().toLowerCase();const rows=$('hwStudentRows');rows.replaceChildren();
  const filtered=students.filter(x=>[x.display_name,x.email].some(v=>String(v||'').toLowerCase().includes(q)));
  $('hwStudentCount').textContent=`${filtered.length} / ${students.length} 人`;
  for(const x of filtered){const tr=document.createElement('tr');for(const value of [x.display_name||'未設定姓名',codeInfo.get(x.id)?.expires?new Date(codeInfo.get(x.id).expires).toLocaleString('zh-TW'):'—',codeError?'讀取失敗':!codeInfo.has(x.id)?'未發放':codeInfo.get(x.id).revoked?'已停用':Date.parse(codeInfo.get(x.id).expires)<=Date.now()?'已到期':'使用中']){const td=document.createElement('td');td.textContent=value;tr.append(td);}const td=document.createElement('td'),b=document.createElement('button');b.type='button';b.textContent='編輯';b.addEventListener('click',()=>{$('hwManageStudent').value=x.id;syncName();$('hwStudentMessage').textContent='';$('hwStudentName').focus();});const del=document.createElement('button');del.type='button';del.textContent='刪除';del.classList.add('student-delete');del.addEventListener('click',async e=>{e.stopPropagation();if(!confirm(`確定刪除（封存）「${x.display_name||'學生'}」？將撤銷代碼及作業權益，保留歷史紀錄。`))return;del.disabled=true;const m=$('d6StudentMsg');m.textContent='處理中…';try{const {error}=await supabaseClient.rpc('v901d_archive_student',{p_student:x.id});if(error)throw error;const ok=await refresh();m.textContent=ok?'學生已封存，歷史紀錄保留。':'已封存，請重新載入清單。';}catch(e){m.textContent='刪除失敗：'+(e.message||e);}finally{del.disabled=false;}});const actions=document.createElement('div');actions.className='student-row-actions';actions.append(b,del);td.append(actions);tr.append(td);rows.append(tr);}
  if(!filtered.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=4;td.textContent=q?'找不到符合的學生':'目前沒有學生';tr.append(td);rows.append(tr);}
 }
 document.addEventListener('d5-refresh-codes',async()=>{const r=await supabaseClient.rpc('v901d_student_code_list');codeError=!!r.error;codeInfo=new Map((r.data||[]).map(x=>[x.student_id,x]));renderStudents();});
 $('hwStudentSearch').addEventListener('input',renderStudents);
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
 $('hwAssignButton').addEventListener('click',async()=>{
  const student=$('hwAssignStudent').value,set=Number(($('hwCurrentTitle')?.textContent||'').match(/\d+/)?.[0]);
  const opens=dt($('hwAssignOpen').value),due=dt($('hwAssignDue').value);
  if(!student||!set||!opens||!due||new Date(due)<=new Date(opens)){say('請選學生並設定有效的開放及截止時間');return;}
  const btn=$('hwAssignButton');btn.disabled=true;
  const args={p_student:student,p_set:set,p_opens:opens,p_due:due};
  try{
   const {data,error}=await supabaseClient.rpc('v9082_candidates',args);if(error)throw error;
   const dialog=document.createElement('dialog');dialog.style.cssText='width:min(850px,92vw);max-height:85vh;overflow:auto;padding:24px;border:1px solid #aaa;border-radius:12px';
   const el=(tag,text,parent=dialog)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;};
   el('h2',`WEEK ${set} 指派前預覽`);el('p','自動預選，可手動勾選替換。Part 3、4 以完整題組為單位。');
   const controls=[]; const status=el('p','');
   for(const part of data.parts){const field=el('fieldset','');el('legend',`${part.section} Part ${part.part}：需 ${part.needed} 組／單位，可用 ${part.units.length}`,field);
    const shuffled=[...part.units];for(let j=shuffled.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[shuffled[j],shuffled[k]]=[shuffled[k],shuffled[j]];}
    const boxes=[];for(const unit of shuffled){const line=el('div','',field);const label=el('label','',line);const c=document.createElement('input');c.type='checkbox';c.checked=boxes.length<part.needed;label.append(c,document.createTextNode(' '+unit.map(id=>data.questions[id]?.code||id).join(' / ')));boxes.push({c,unit});const details=el('details','',line);el('summary','查看題目與素材',details);for(const id of unit){const q=data.questions[id];if(!q)continue;el('p',[q.code,q.title,q.passage,q.prompt].filter(Boolean).join('｜'),details);for(const [key,tag] of [['image','img'],['audio','audio']]){if(!q[key])continue;try{const url=new URL(q[key]);if(!['https:','http:'].includes(url.protocol))continue;const media=document.createElement(tag);media.src=url.href;if(tag==='audio'){media.controls=true;media.preload='none';}else{media.loading='lazy';media.style.maxWidth='100%';}details.append(media);}catch{}}}}
    controls.push({part,boxes});}
   const cancel=el('button','取消');cancel.type='button';const submit=el('button','確認指派');submit.type='button';
   const validate=()=>{const errors=controls.filter(x=>x.boxes.filter(b=>b.c.checked).length!==x.part.needed);status.textContent=errors.map(x=>`${x.part.section} P${x.part.part}：需 ${x.part.needed}，已選 ${x.boxes.filter(b=>b.c.checked).length}，可用 ${x.boxes.length}`).join('；');submit.disabled=errors.length>0;};
   dialog.addEventListener('change',validate);validate();document.body.append(dialog);
   await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});cancel.onclick=()=>dialog.close();submit.onclick=async()=>{if(!confirm('確定指派預覽中的題目？'))return;submit.disabled=true;cancel.disabled=true;try{const selection=Object.fromEntries(controls.map(x=>[`${x.part.section}:${x.part.part}`,x.boxes.filter(b=>b.c.checked).map(b=>b.unit)]));const r=await supabaseClient.rpc('v9082_confirm',{...args,p_selection:selection});if(r.error)throw r.error;say('指派成功！作業 ID：'+r.data);dialog.close();await history();}catch(e){status.textContent='指派失敗：'+translate(e.message||e);cancel.disabled=false;submit.disabled=false;}};dialog.addEventListener('cancel',e=>{if(cancel.disabled)e.preventDefault();});dialog.showModal();});dialog.remove();
  }catch(e){say('預覽失敗：'+translate(e.message||e));}finally{btn.disabled=false;}
 });
 const observer=new MutationObserver(()=>{history();});if($('hwCurrentTitle'))observer.observe($('hwCurrentTitle'),{childList:true});
 refresh();
})();
