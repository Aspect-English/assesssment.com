'use strict';
window.RC8Review = {mount(list) {
 const cards = [...list.querySelectorAll('[data-rc8-question]')];
 if (!cards.length) return;
 const nav = document.createElement('div'); nav.className='rc8-review-nav';
 const label=document.createElement('strong'); label.setAttribute('aria-live','polite');
 const prev=document.createElement('button'), next=document.createElement('button'), all=document.createElement('button');
 for(const b of [prev,next,all]) b.type='button';
 prev.textContent='上一題'; next.textContent='下一題'; all.textContent='顯示全部';
 const select=document.createElement('select'); select.setAttribute('aria-label','選擇批改題目');
 cards.forEach((card,i)=>{const opt=document.createElement('option');opt.value=String(i);opt.textContent=`第 ${i+1} 題｜${card.querySelector('h3')?.textContent.trim()||''}`;select.append(opt);});
 let index=0, expanded=false;
 function render(){cards.forEach((c,i)=>{c.classList.toggle('rc8-hidden',!expanded&&i!==index);if(!expanded&&i!==index)c.querySelectorAll('audio').forEach(a=>a.pause());});label.textContent=expanded?`全部 ${cards.length} 題`:`第 ${index+1} / ${cards.length} 題`;select.value=String(index);prev.disabled=index===0;next.disabled=index===cards.length-1;all.textContent=expanded?'逐題批改':'顯示全部';}
 prev.onclick=()=>{index=Math.max(0,index-1);expanded=false;render();};next.onclick=()=>{index=Math.min(cards.length-1,index+1);expanded=false;render();};select.onchange=()=>{index=Number(select.value);expanded=false;render();};all.onclick=()=>{expanded=!expanded;render();};
 nav.append(label,select,prev,next,all);list.prepend(nav);render();
}};
