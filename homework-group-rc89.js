'use strict';
window.HomeworkGroupRC89=(()=>{
 const src=v=>{if(!v)return '';try{const u=new URL(String(v),location.href);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
 const sharedAudio=q=>src(String(q.directions||'').match(/(?:P3_SITUATION_AUDIO|P4_INFO_AUDIO_URL)\s*=\s*(\S+)/i)?.[1]);
 const cleanDirections=d=>String(d||'').split(/\r?\n/).filter(t=>!/^\s*(P3_|P4_)[A-Z_]+\s*=/i.test(t)).join('\n').trim();
 const groupKey=(q,section)=>section==='speaking'&&[3,4].includes(Number(q.part))?(String(q.code||'').match(/^(SPK-P[34]-.+)-Q0*(?:5|6|7|8|9|10)$/i)?.[1]||''):section==='writing'&&Number(q.part)===1&&q.image?'image:'+q.image:section==='writing'&&Number(q.part)===2&&q.passage?'mail:'+q.passage:'';
 function members(rows,index,section){const k=groupKey(rows[index],section);if(!k)return [index];let first=index,last=index;while(first>0&&groupKey(rows[first-1],section)===k)first--;while(last+1<rows.length&&groupKey(rows[last+1],section)===k)last++;return Array.from({length:last-first+1},(_,i)=>first+i);}
 function render(host,rows,index,section,onSelect,disabled){const q=rows[index],list=members(rows,index,section),grouped=list.length>1;const add=(tag,text,parent)=>{const e=document.createElement(tag);e.textContent=text||'';parent.append(e);return e;};const wrap=add('div','',host);wrap.className='rc89-group-layout'+(grouped?' grouped':'');const common=add('div','',wrap);common.className='rc89-common';const current=add('div','',wrap);current.className='rc89-current';const media=(tag,url,parent,label)=>{const link=src(url);if(!link)return;const m=add(tag,'',parent);m.src=link;if(tag==='img')m.alt=label;else{m.controls=true;m.preload='none';m.setAttribute('aria-label',label);}};
 const part=Number(q.part),shared=section==='speaking'&&[3,4].includes(part)||section==='writing'&&[1,2].includes(part);
 if(shared){add('h3',section==='writing'&&part===2?'Email / Written request':section==='speaking'&&part===3?'Situation':section==='speaking'&&part===4?'Provided information':'Picture',common);
 if(q.passage)add('p',q.passage,common).className='rc89-passage';media('img',q.image,common,'共用題目圖片');if(sharedAudio(q)){add('small','共用情境／資訊音檔',common);media('audio',sharedAudio(q),common,'共用情境音檔');}
 }else common.hidden=true;
 let tabs=[];if(grouped){const nav=add('div','',current);nav.className='rc89-group-tabs';nav.setAttribute('aria-label','題組題目');list.forEach(j=>{const b=add('button','Q'+(j+1)+(rows[j].saved||String(rows[j].answer||'').trim()?' ✓':''),nav);b.type='button';b.setAttribute('aria-current',String(j===index));b.disabled=j===index||!!disabled(j);b.onclick=()=>onSelect(j);tabs.push([b,j]);});}
 add('h3',grouped?'Current question · '+(index+1):'Question '+(index+1),current);const directions=cleanDirections(q.directions);if(directions)add('p',directions,current).className='rc89-passage';if(!shared&&q.passage)add('p',q.passage,current).className='rc89-passage';if(q.prompt&&q.prompt!==q.passage)add('p',q.prompt,current).className='rc89-passage';if(!shared)media('img',q.image,current,'題目圖片');if(q.audio){add('small','題目音檔',current);media('audio',q.audio,current,'題目音檔');}
 return {wrap,current,common,refresh(){tabs.forEach(([b,j])=>{b.textContent='Q'+(j+1)+(rows[j].saved||String(rows[j].answer||'').trim()?' ✓':'');b.disabled=j===index||!!disabled(j);});}};}
 return {src,sharedAudio,cleanDirections,members,render};
})();
