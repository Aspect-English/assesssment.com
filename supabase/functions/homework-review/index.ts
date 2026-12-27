// RC8.9: teacher-only POST, public GET restricted to a random expiring report token.
// Deploy this new function with verify_jwt=false ONLY for this function.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json","X-Content-Type-Options":"nosniff"}});
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const hash=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const uuid=(s:unknown):s is string=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
function allowedUrl(raw:unknown,url:string):string|null {
 if(typeof raw!=="string"||!raw.trim())return null;
 try {const p=new URL(raw,"https://aspect-english.github.io/assesssment.com/");
  return p.protocol==="https:"&&!p.username&&!p.password&&[new URL(url).hostname,"aspect-english.github.io"].includes(p.hostname)?p.href:null;
 }catch{return null;}
}
function commonAudio(q:any){return String(q.directions||"").match(/(?:P3_SITUATION_AUDIO|P4_INFO_AUDIO_URL)\s*=\s*(\S+)/i)?.[1];}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if(!url||!anon||!key)return json({error:"伺服器設定不完整"},503);
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  if(req.method==="GET"){
   const token=new URL(req.url).searchParams.get("token")||"";
   if(!/^[a-f0-9]{64}$/.test(token))return json({error:"無效音檔連結"},400);
   const {data:l,error}=await admin.from("v9189_audio_links").select("allocation_id,kind,object_path,public_url,expires_at,revoked_at").eq("token_hash",await hash(token)).maybeSingle();
   if(error||!l||l.revoked_at||Date.parse(l.expires_at)<=Date.now())return json({error:"音檔連結已失效"},410);
   const {data:allocation}=await admin.from("hw_v804_allocations").select("assignment_id").eq("id",l.allocation_id).maybeSingle();
   if(!allocation)return json({error:"音檔已失效"},410);
   const {data:a}=await admin.from("hw_v804_assignments").select("status").eq("id",allocation.assignment_id).maybeSingle();
   if(!a||a.status==="cancelled")return json({error:"作業已取消"},410);
   let target:string|null=null;
   if(l.kind==="student"){
    const {data:r}=await admin.from("v904_recordings").select("object_path").eq("allocation_id",l.allocation_id).maybeSingle();
    if(!r||r.object_path!==l.object_path)return json({error:"原始錄音已變更"},410);
    const z=await admin.storage.from("hw-v904-recordings").createSignedUrl(l.object_path,120);
    if(z.error||!z.data?.signedUrl)return json({error:"音檔無法載入"},404);
    target=z.data.signedUrl;
   }else target=allowedUrl(l.public_url,url);
   if(!target)return json({error:"音檔無法載入"},404);
   return new Response(null,{status:302,headers:{...cors,Location:target}});
  }
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer "))return json({error:"請先登入教師帳號"},401);
  const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:ue}=await client.auth.getUser();
  if(ue||!user)return json({error:"請重新登入"},401);
  const {data:profile,error:pe}=await admin.from("profiles").select("role,status").eq("id",user.id).maybeSingle();
  if(pe||profile?.status!=="active"||!["teacher","admin"].includes(profile.role))return json({error:"需要教師權限"},403);
  const b=await req.json();
  if(!uuid(b.assignmentId)||!["speaking","writing"].includes(b.section))return json({error:"作業識別無效"},400);
  const {data:a,error:ae}=await admin.from("hw_v804_assignments").select("id,status,student_id").eq("id",b.assignmentId).maybeSingle();
  if(ae||!a||a.status==="cancelled")return json({error:"作業不存在或已取消"},404);
  const {data:submission,error:se}=await admin.from("v906_submissions").select("submitted_at").eq("assignment_id",a.id).eq("section_type",b.section).maybeSingle();
  if(se||(!submission&&!["submitted","reviewed"].includes(a.status)))return json({error:"此科目尚未繳交"},409);
  // Use the same teacher-authenticated detail RPC as the review screen; never accept arbitrary recording paths.
  const {data:detail,error:de}=await client.rpc("v9189_detail",{p_assignment:a.id,p_section:b.section});
  if(de||!Array.isArray(detail))return json({error:"讀取作業明細失敗"},400);
  if(b.action==="transcribe"){
   if(b.section!=="speaking"||!uuid(b.allocationId))return json({error:"錄音識別無效"},400);
   const q=detail.find((x:any)=>x.id===b.allocationId);
   if(!q?.recording||!String(q.recording).startsWith(a.student_id+"/"+q.id+"/"))return json({error:"找不到學生錄音"},404);
   // Avoid a repeated API charge unless the teacher explicitly requests regeneration.
   if(q.ai_transcript&&!b.regenerate)return json({transcript:q.ai_transcript,cached:true});
   const openai=Deno.env.get("OPENAI_API_KEY");
   if(!openai)return json({error:"尚未設定 OPENAI_API_KEY；可先人工批改"},503);
   const {data:audio,error:ad}=await admin.storage.from("hw-v904-recordings").download(q.recording);
   if(ad||!audio||audio.size<1000||audio.size>25*1024*1024)return json({error:"錄音取得失敗、過短或超過 25 MB"},400);
   const ext=String(q.recording).split(".").pop()?.toLowerCase()||"webm";
   const suffix=["webm","mp4","m4a","mp3","wav","ogg"].includes(ext)?ext:"webm";
   const mime=audio.type||({"webm":"audio/webm","mp4":"audio/mp4","m4a":"audio/mp4","mp3":"audio/mpeg","wav":"audio/wav","ogg":"audio/ogg"} as Record<string,string>)[suffix];
   const form=new FormData();
   form.append("file",new File([audio],"recording."+suffix,{type:mime}));const model=Deno.env.get("OPENAI_TRANSCRIPTION_MODEL")||"gpt-4o-transcribe";
   form.append("model",model);
   if(model==="gpt-transcribe")form.append("languages[]","en");else form.append("language","en");
   form.append("response_format","json");
   if(!model.includes("diarize"))form.append("prompt","English exam candidate recording. Return spoken words in the original language, never translate English into Chinese. Preserve audible repeated phrases, fillers, stutters, false starts, incomplete sentences, nonstandard grammar, self-corrections and final words. Never add words, rewrite the answer, summarize or copy question text. Do not guess inaudible words.");
   const response=await fetch("https://api.openai.com/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+openai},body:form,signal:AbortSignal.timeout(100000)});
   const result=await response.json();
   if(!response.ok)return json({error:"逐字稿服務未成功，請確認 OpenAI API 設定或稍後再試"},502);
   const transcript=String(result?.text||"").trim();
   if(!transcript||transcript.length>30000)return json({error:"辨識結果空白或超過長度限制，請人工核對"},422);
   const save=await client.rpc("v9189_transcript_save",{p_id:q.id,p_path:q.recording,p_text:transcript});
   if(save.error)return json({error:"辨識完成但錄音／作業狀態已變更，請重新載入"},409);
   return json({transcript});
  }
  if(b.action==="links"){
   if(detail.length>200)return json({error:"題數過多，請分批處理"},400);
   const links:Record<string,string>={},warnings:string[]=[],rows:any[]=[];
   const expiresAt=new Date(Date.now()+30*24*3600*1000).toISOString();
   for(const q of detail){
    if(!uuid(q.id))continue;
    const sources=[["student",q.recording],["question",q.audio],["shared",commonAudio(q)]];
    for(const [kind,raw] of sources){
     if(!raw)continue;
     const isStudent=kind==="student";
     if(isStudent&&(!String(raw).startsWith(a.student_id+"/"+q.id+"/")||b.section!=="speaking")){warnings.push("Q"+q.position+" 錄音路徑不符");continue;}
     const publicUrl=isStudent?null:allowedUrl(raw,url);
     if(!isStudent&&!publicUrl){warnings.push("Q"+q.position+" 題目音檔網址不支援報告連結");continue;}
     const token=hex(crypto.getRandomValues(new Uint8Array(32)));
     rows.push({token_hash:await hash(token),allocation_id:q.id,kind,object_path:isStudent?raw:null,public_url:publicUrl,expires_at:expiresAt,created_by:user.id});
     links[q.id+":"+kind]=token;
    }
   }
   if(rows.length){const {error}=await admin.from("v9189_audio_links").insert(rows);if(error)return json({error:"無法建立 PDF 音檔連結"},503);}
   return json({links,warnings,expiresAt});
  }
  return json({error:"不支援的操作"},400);
 }catch(e){console.error("homework-review failed",e instanceof Error?e.name:"unknown");return json({error:"作業批改服務暫時無法使用"},500);}
});
