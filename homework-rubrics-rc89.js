'use strict';
window.HomeworkRubricsRC89 = (() => {
 const specs={
 'speaking:1':{name:'口說 Part 1 · 朗讀',criteria:'發音、重音、語調、流暢度及原文完整性',levels:['未作答、無可理解語音或離題。','發音、重音或停頓嚴重影響理解，內容多處遺漏。','大致可理解，但發音、節奏或完整性仍有明顯問題。','整體清楚流暢，重音語調自然，少量錯誤不影響理解。']},
 'speaking:2':{name:'口說 Part 2 · 圖片描述',criteria:'圖片細節、組織、文法、字彙與可理解度',levels:['無有效描述或離題。','僅零碎描述，細節不足，錯誤影響理解。','描述主要畫面，部分細節或語言表達不足。','描述清楚有組織，包含相關細節，語言大致正確。']},
 'speaking:3':{name:'口說 Part 3 · 回答問題',criteria:'切題程度、資訊完整性、語言及流暢度',levels:['無有效回應或離題。','回應不完整，理解困難或缺少重要資訊。','大致切題，內容或語言表達尚有不足。','直接且完整回應問題，相關細節清楚，語言可理解。']},
 'speaking:4':{name:'口說 Part 4 · 資訊回答',criteria:'資料正確性、資訊完整性、切題與口語表達',levels:['未回答或答案與資料無關。','多項資料錯誤或不足，回應難以理解。','提供主要正確資訊，但有遺漏或表達問題。','準確且完整運用資料回答，表達清楚。']},
 'speaking:5':{name:'口說 Part 5 · 意見表達',criteria:'立場、理由與例證、組織、語言及流暢度',levels:['未作答或離題。','立場不清、幾乎無理由，難以理解。','有基本立場，但理由有限、組織或語言薄弱。','立場與理由大致清楚，細節與語言仍可改善。','立場明確，理由及例子相關，組織完整，語言大致流暢。','立場明確有說服力，理由充分、結構清楚且表達流暢自然。']},
 'writing:1':{name:'寫作 Part 1 · 看圖造句',criteria:'指定單字、圖片關聯、完整句子與文法',levels:['無有效句子、離題或未作答。','未完整使用指定字詞，或錯誤嚴重影響句意。','句意與圖片相關，使用指定字詞，仍有部分文法錯誤。','完整符合圖片與指定字詞，句子自然且文法大致正確。']},
 'writing:2':{name:'寫作 Part 2 · Email 回覆',criteria:'完成要求、資訊、語氣、組織及文法',levels:['無有效回覆或離題。','未完成主要要求，語言難以理解。','完成部分要求，但資訊、語氣或組織不足。','大致完成要求，語氣適當，部分語言錯誤。','完整回覆各項要求，資訊具體、語氣適當、組織與語言清楚。']},
 'writing:3':{name:'寫作 Part 3 · 意見作文',criteria:'立場、論證、例證、段落組織與語言',levels:['未作答、離題或無可理解內容。','立場及內容不清，語言錯誤嚴重。','有基本立場但支持不足，組織或語言薄弱。','有清楚立場和部分理由，組織尚可但細節有限。','論述清楚，理由與例子充足，組織及語言良好。','論述完整有說服力、例證充分、段落連貫，語言自然準確。']}
 };
 return {specs, async load(){const r=await supabaseClient.rpc('v9189_rubrics_list');if(r.error)throw r.error;return r.data||{};}, get(section,part,custom={},snapshot){const key=section+':'+part,s=specs[key];if(!s)throw Error('不支援的題型 '+key);const levels=Array.isArray(snapshot)&&snapshot.length===s.levels.length?snapshot:Array.isArray(custom[key])&&custom[key].length===s.levels.length?custom[key]:s.levels;return {...s,levels:[...levels],max:levels.length-1};}};
})();
