(()=>{
  'use strict';
  const root=document.getElementById('v901dExamPanel');
  if(!root)return;
  root.innerHTML=`
    <style>
      #v901dExamPanel{margin:0 0 24px;padding:24px;background:white;border:1px solid #e1dcec;border-radius:18px;color:#242039}
      #v901dExamPanel .cgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:14px 0}
      #v901dExamPanel label{display:block}
      #v901dExamPanel select,#v901dExamPanel input[type=number],#v901dExamPanel input[readonly]{width:100%;box-sizing:border-box;padding:12px;border:1px solid #d5cce6;border-radius:9px;background:white}
      #v901dExamPanel .ctype{padding:14px;border:1px solid #d5cce6;border-radius:10px;background:#f5f1fb;display:flex;align-items:center;gap:8px}
      #v901dExamPanel .ctype.test{border-color:#dcb571;background:#fff8e8;color:#7b4d0b}
      #v901dExamPanel button{padding:12px 18px;border:0;border-radius:9px;background:#6948b7;color:white;cursor:pointer}
      #v901dExamPanel button:disabled{opacity:.5;cursor:default}
      #v901dExamPanel [hidden]{display:none!important}
      #v901dExamPanel .exam-note{margin:10px 0;color:#625774;line-height:1.6}
      #v901dExamPanel .exam-result{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;margin-top:12px}
    </style>
    <h3>發放一次性測驗代碼</h3>
    <p>正式測驗與測試版共用現有程度檢測系統。每組代碼仍只可啟動一次。</p>
    <div class="cgrid">
      <label>學生類型<select data-audience>
        <option value="formal">正式學生</option>
        <option value="test">測試學生</option>
        <option value="pending">待登記測試帳號</option>
      </select></label>
      <label>選擇學生<select data-student><option value="">請選擇學生</option></select></label>
      <label>有效期限（小時）<input data-hours type="number" min="1" max="8760" value="24"></label>
    </div>
    <button data-load type="button">重新載入學生</button>
    <p data-scope-note class="exam-note"></p>
    <button data-register type="button" hidden>確認登記為測試學生</button>
    <div class="cgrid" data-types></div>
    <button data-issue type="button" disabled>產生測驗代碼</button>
    <p data-msg role="status" aria-live="polite"></p>
    <div data-result class="exam-result" hidden><input data-code readonly aria-label="本次測驗代碼"><button data-copy type="button">複製代碼</button></div>`;
  const q=s=>root.querySelector(s);
  const sel=q('[data-student]'),scope=q('[data-audience]'),msg=q('[data-msg]'),issue=q('[data-issue]'),register=q('[data-register]'),types=q('[data-types]'),note=q('[data-scope-note]');
  const kinds={quick:'快速程度檢測',full:'完整口說寫作',speaking:'完整口說測驗',writing:'完整寫作測驗'};
  let all=[],ids=new Set(),generation=0,loadGeneration=0,busy=false,ready=false,selectedTest=false,loaded=false;
  const pending=s=>!ids.has(String(s.id))&&String(s.display_name||'').startsWith('【測試】');
  const eligible=s=>scope.value==='test'?ids.has(String(s.id)):scope.value==='pending'?pending(s):!ids.has(String(s.id))&&!pending(s);
  const clear=()=>{q('[data-result]').hidden=true;q('[data-code]').value='';};
  function state(){
    const chosen=[...types.querySelectorAll('input:checked')].map(x=>x.value);
    issue.disabled=busy||!ready||!sel.value||!chosen.length||scope.value==='pending'||(selectedTest&&chosen.includes('full')&&chosen.length!==1);
    register.disabled=busy||!loaded||!sel.value;
    sel.disabled=busy||!loaded;scope.disabled=busy;
    q('[data-load]').disabled=busy;q('[data-hours]').disabled=busy;
    for(const checkbox of types.querySelectorAll('input'))checkbox.disabled=busy||checkbox.dataset.completed==='true';
  }
  function renderStudents(keep=''){
    generation++;ready=false;selectedTest=false;clear();types.replaceChildren();
    register.hidden=scope.value!=='pending';
    sel.replaceChildren(new Option('請選擇學生',''));
    for(const s of all.filter(eligible))sel.add(new Option(s.display_name||s.email,s.id));
    if([...sel.options].some(o=>o.value===keep))sel.value=keep;
    note.textContent=scope.value==='test'?'完整口說寫作（測試版）使用原本測驗內容。可重新發放代碼反覆測試，不占正式學生的完成紀錄。':scope.value==='pending'?'僅供修復已建立但尚未完成登記的測試帳號。具既有測驗、作業或代碼的帳號不會被重新分類。':'正式學生維持既有一次性測驗與已完成限制。';
    msg.textContent=sel.options.length===1?(scope.value==='test'?'尚無已登記測試學生。請先至學生管理新增專用測試學生。':scope.value==='pending'?'沒有待登記測試帳號。':'沒有符合條件的正式學生。'):'';
    state();
    if(sel.value)refresh();
  }
  async function refresh(){
    const n=++generation,id=sel.value;
    ready=false;selectedTest=false;clear();types.replaceChildren();msg.textContent='';state();
    if(!id||scope.value==='pending')return;
    try{
      const {data,error}=await supabaseClient.rpc('v9190_exam_status',{p_student:id});
      if(n!==generation)return;
      if(error||!data||!Array.isArray(data.completed))throw Error(error?.message||'測驗狀態不完整');
      selectedTest=Boolean(data.is_test_student);
      if(selectedTest!==(scope.value==='test'))throw Error('學生分類已變更，請重新載入學生清單。');
      for(const [k,t] of Object.entries(kinds)){
        const label=document.createElement('label');label.className='ctype'+(selectedTest&&k==='full'?' test':'');
        const input=document.createElement('input');input.type='checkbox';input.value=k;
        input.dataset.completed=String(data.completed.includes(k));
        input.disabled=input.dataset.completed==='true';
        input.checked=!input.disabled&&(!selectedTest||k==='full');
        input.onchange=()=>{
          if(selectedTest&&input.checked){
            if(k==='full')for(const x of types.querySelectorAll('input')){if(x!==input)x.checked=false;}
            else for(const x of types.querySelectorAll('input')){if(x.value==='full')x.checked=false;}
          }
          clear();state();
        };
        label.append(input,document.createTextNode((selectedTest&&k==='full'?'完整口說寫作（測試版）':t)+(input.disabled?'（已完成）':'')));
        types.append(label);
      }
      ready=true;
    }catch(e){if(n===generation)msg.textContent=e.message||String(e);}
    finally{if(n===generation)state();}
  }
  async function load(){
    if(busy)return;
    const n=++loadGeneration,keep=sel.value;generation++;loaded=false;ready=false;all=[];ids=new Set();clear();types.replaceChildren();
    sel.replaceChildren(new Option('讀取中…',''));msg.textContent='正在讀取學生…';state();
    try{
      const [students,registry]=await Promise.all([supabaseClient.rpc('hw_v804_students'),supabaseClient.rpc('v9189_test_students_list')]);
      if(n!==loadGeneration)return;
      if(students.error||registry.error||!Array.isArray(students.data)||!Array.isArray(registry.data))throw Error(students.error?.message||registry.error?.message||'學生清單格式異常');
      all=students.data;ids=new Set(registry.data.map(String));loaded=true;renderStudents(keep);
    }catch(e){if(n===loadGeneration){sel.replaceChildren(new Option('無法載入學生',''));msg.textContent='讀取失敗：'+(e.message||String(e));state();}}
  }
  sel.onchange=refresh;scope.onchange=()=>{if(loaded)renderStudents();};
  q('[data-load]').onclick=load;
  register.onclick=async()=>{
    const id=sel.value,s=all.find(x=>String(x.id)===id);
    if(busy||!s||!pending(s)||scope.value!=='pending')return;
    if(!confirm('確定將此尚無歷史紀錄的帳號登記為測試學生？\n'+s.display_name))return;
    busy=true;state();msg.textContent='正在登記…';
    try{
      const r=await supabaseClient.rpc('v9189_register_test',{p_student:id});
      if(r.error)throw r.error;
      scope.value='test';
      busy=false;await load();
      if([...sel.options].some(o=>o.value===id)){sel.value=id;await refresh();}
      msg.textContent='已登記測試學生。';
      document.getElementById('hwStudentReload')?.click();
    }catch(e){msg.textContent='登記失敗：'+(e.message||String(e));}
    finally{busy=false;state();}
  };
  issue.onclick=async()=>{
    if(busy||!ready||issue.disabled)return;
    const id=sel.value,h=Number(q('[data-hours]').value),ks=[...types.querySelectorAll('input:checked')].map(i=>i.value);
    if(!Number.isInteger(h)||h<1||h>8760){msg.textContent='請輸入有效小時';return;}
    const testFull=selectedTest&&ks.includes('full');
    if(testFull&&ks.length!==1){msg.textContent='完整測試版請獨立發放代碼。';return;}
    busy=true;clear();state();msg.textContent='正在產生代碼…';
    try{
      const {data,error}=testFull
        ?await supabaseClient.rpc('v9190_issue_test_full',{p_student:id,p_hours:h})
        :await supabaseClient.rpc('v902c_issue_exam',{p_student:id,p_kinds:ks,p_hours:h});
      if(error)throw error;
      if(!/^\d{6}$/.test(String(data)))throw Error('代碼格式不是六位數，請確認 RC8.8 安裝狀態。');
      q('[data-code]').value=String(data);q('[data-result]').hidden=false;
      msg.textContent=testFull?'測試版代碼已產生。每組只能使用一次；下次可重新產生。':'代碼已產生，請妥善交付學生。';
    }catch(e){msg.textContent='發碼失敗：'+(e.message||String(e));}
    finally{busy=false;state();}
  };
  q('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(q('[data-code]').value);msg.textContent='已複製';}catch{q('[data-code]').select();}};
  supabaseClient.auth.onAuthStateChange((event,session)=>{if(session)setTimeout(load,0);});
  document.addEventListener('rc9-students-updated',load);
})();

;(()=>{
 const root=document.getElementById('v901dHomeworkPanel'),sel=document.getElementById('hwManageStudent');if(!root||!sel)return;
 root.innerHTML=`<h3>學生專屬代碼</h3><p>設定此學生的固定作業代碼及有效期限。</p><p data-name></p><p data-status role="status"></p><label>代碼到期日（當地時間）<input type="datetime-local" data-date></label><div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button type="button" data-action="issue">首次發放</button><button type="button" data-action="extend">儲存到期日</button><button type="button" data-action="reset">重設代碼</button><button type="button" data-action="revoke">停用代碼</button></div><input data-code readonly hidden aria-label="目前專屬代碼"><button type="button" data-copy hidden>複製代碼</button><p data-msg role="status"></p><small>新版發放的代碼可於此查閱；舊代碼若無法顯示，須重設一次。修改到期日不更換代碼，到期後禁止重新登入。作業權益自動同步專屬代碼期限。</small>`;
 const q=s=>root.querySelector(s),buttons=[...root.querySelectorAll('[data-action]')],msg=q('[data-msg]'),code=q('[data-code]');let seq=0,busy=false,current=null;
 function clear(){code.value='';code.hidden=true;q('[data-copy]').hidden=true;}
 function state(){for(const b of buttons)b.disabled=busy||!sel.value||!current||(b.dataset.action==='issue'?current.exists:!current.exists)||(b.dataset.action==='extend'&&current.revoked);}
 async function refresh(){const n=++seq,id=sel.value;current=null;clear();msg.textContent='';q('[data-name]').textContent=sel.selectedOptions[0]?.textContent||'';q('[data-status]').textContent=id?'讀取中…':'尚未選擇學生';state();if(!id)return;try{const {data,error}=await supabaseClient.rpc('v901d_manage_homework',{p_student:id,p_action:'status',p_until:null});if(n!==seq)return;if(error)throw error;current=data;if(data.code){code.value=data.code;code.hidden=false;q('[data-copy]').hidden=false;}else if(data.exists&&!data.revoked){msg.textContent='舊代碼僅存雜湊，無法顯示；如需查閱請重設一次。';}q('[data-status]').textContent=!data.exists?'尚未發放':data.revoked?'已停用':Date.parse(data.expires)<=Date.now()?'已到期':'使用中';const d=data.expires?new Date(data.expires):new Date(Date.now()+90*86400000);q('[data-date]').value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}catch(e){if(n===seq)msg.textContent=e.message||String(e);}finally{if(n===seq)state();}}
 sel.addEventListener('change',refresh);new MutationObserver(refresh).observe(sel,{childList:true});const dialog=document.getElementById('studentEditDialog');const rows=document.getElementById('hwStudentRows');rows?.addEventListener('click',e=>{const tr=e.target.closest('tr');if(!tr)return;const b=tr.querySelector('button');if(!b)return;if(!e.target.closest('button')){b.click();return;}if(!sel.value)return;if(dialog&&!dialog.open)dialog.showModal();document.getElementById('hwStudentName')?.focus();refresh();});document.getElementById('studentEditClose')?.addEventListener('click',()=>dialog.close());dialog?.addEventListener('close',()=>{seq++;current=null;clear();msg.textContent='';sel.value='';sel.dispatchEvent(new Event('change'));});
 for(const b of buttons)b.onclick=async()=>{const action=b.dataset.action,id=sel.value;if(busy||!id)return;const d=new Date(q('[data-date]').value);if(action!=='revoke'&&(!Number.isFinite(+d)||+d<=Date.now())){msg.textContent='請設定未來的到期日';return;}if(['reset','revoke'].includes(action)&&!confirm('確定？舊代碼將失效。'))return;busy=true;state();clear();try{const {data,error}=await supabaseClient.rpc('v901d_manage_homework',{p_student:id,p_action:action,p_until:action==='revoke'?null:d.toISOString()});if(error)throw error;if(sel.value!==id)return;await refresh();if(sel.value!==id)return;if(data.code){code.value=data.code;code.hidden=false;q('[data-copy]').hidden=false;}document.dispatchEvent(new Event('d5-refresh-codes'));msg.textContent='操作成功'+(data.code?'，可隨時查閱新代碼。':'。');}catch(e){msg.textContent=e.message||String(e);}finally{busy=false;state();}};
 q('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(code.value);msg.textContent='已複製';}catch{code.select();msg.textContent='請手動複製';}};refresh();
})();

;(()=>{const $=id=>document.getElementById(id),d=$('d5CreateDialog'),f=$('d5CreateForm');if(!d||!f)return;let busy=false;$('d5AddStudent').onclick=()=>{f.reset();$('d5CreateMsg').textContent='';d.showModal();};$('d5Cancel').onclick=()=>{if(!busy)d.close();};d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});f.onsubmit=async e=>{e.preventDefault();if(busy)return;let name=$('d5Name').value.trim();const isTest=$('d5TestStudent').checked,m=$('d5CreateMsg'),b=f.querySelector('[type=submit]');if(!name)return;if(isTest){name='【測試】'+name.slice(0,65)+'-'+crypto.randomUUID().slice(0,8);}else if(name.startsWith('【測試】')){m.textContent='請勾選建立專用測試學生';return;}busy=true;b.disabled=true;m.textContent='建立中…';try{const {data,error}=await supabaseClient.functions.invoke('staff-create-student',{body:{name}});if(error||data?.error)throw Error(data?.error||error?.message||'建立未確認，請先重新載入清單，避免重複建立');let studentId=data?.id||data?.student_id||data?.student?.id;if(!studentId&&isTest){const found=await supabaseClient.rpc('hw_v804_students');const exact=(found.data||[]).filter(x=>x.display_name===name);if(!found.error&&exact.length===1)studentId=exact[0].id;}if(!studentId)throw Error('建立未確認，請重新載入清單，避免重複建立。測試帳號可至測驗管理的「待登記測試帳號」確認。');if(isTest){const reg=await supabaseClient.rpc('v9189_register_test',{p_student:studentId});if(reg.error)throw Error('帳號 '+name+' 已建立，但測試標記未完成。請勿發放代碼，可到測驗管理 → 待登記測試帳號修復。'+reg.error.message);$('hwStudentAudience').value='test';}d.close();$('hwStudentReload').click();document.dispatchEvent(new Event('rc9-students-updated'));if(isTest)alert('已建立測試學生：'+name+'。請使用此完整姓名及新產生的代碼測試。');}catch(e){m.textContent=e.message;}finally{busy=false;b.disabled=false;}};})();
