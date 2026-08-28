const RESPONSES_URL = "https://api.openai.com/v1/responses";

function loadLocalEnv() {
  if (process.env.OPENAI_API_KEY || process.env.VERCEL_ENV === "production") return;
  try {
    const fs = require("node:fs"), path = require("node:path");
    for (const line of fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || process.env[match[1]]) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[match[1]] = value;
    }
  } catch {}
}
loadLocalEnv();

function send(res, status, body) { res.statusCode=status; res.setHeader("Content-Type","application/json; charset=utf-8"); res.setHeader("Cache-Control","no-store"); res.end(JSON.stringify(body)); }
function bodyOf(req) { if (typeof req.body !== "string") return req.body; try { return JSON.parse(req.body); } catch { return null; } }
function text(value, max) { return typeof value === "string" && value.trim() && value.trim().length <= max ? value.trim() : null; }
function safeLog(scope,event,details={}) { console.error(`[${scope}]`,event,details); }
function cleanError(payload) { const e=payload&&payload.error||{}; const clean=(v,f)=>typeof v==="string"?v.replace(/sk-[A-Za-z0-9_-]+/g,"[REDACTED]").slice(0,400):f; return {type:clean(e.type,"unknown_error"),code:clean(e.code,"unknown_code"),message:clean(e.message,"OpenAI request failed")}; }
function statusFor(status) { return [400,401,403,404,429].includes(status)?status:502; }
function outputText(response) { if(typeof response?.output_text==="string")return response.output_text; for(const item of response?.output||[])for(const c of item.content||[])if(c.type==="output_text"&&typeof c.text==="string")return c.text; return ""; }

async function structuredResponse({scope,instructions,input,schema,name}) {
  const model=process.env.OPENAI_MODEL||"gpt-5-mini";
  if(!process.env.OPENAI_API_KEY)return {status:503,error:"service_unavailable"};
  try {
    const response=await fetch(RESPONSES_URL,{method:"POST",headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model,store:false,instructions,input,text:{format:{type:"json_schema",name,strict:true,schema}}})});
    const payload=await response.json().catch(()=>null);
    if(!response.ok){safeLog(scope,"OpenAI request failed",{status:response.status,model,...cleanError(payload)});return {status:statusFor(response.status),error:"generation_failed"};}
    const raw=outputText(payload); if(!raw){safeLog(scope,"Missing output text",{status:response.status,model});return {status:502,error:"generation_failed"};}
    try{return {status:200,data:JSON.parse(raw)}}catch{safeLog(scope,"JSON parse failed",{model});return {status:502,error:"generation_failed"};}
  } catch(error){safeLog(scope,"Connection failed",{model,type:error?.name||"Error",code:error?.cause?.code||"unknown_code",message:String(error?.message||"Connection failed").slice(0,400)});return {status:502,error:"generation_failed"};}
}

module.exports={send,bodyOf,text,structuredResponse,cleanError,statusFor,safeLog};

