import {get,put} from '@vercel/blob';
import {createHash} from 'node:crypto';
const valid=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const ttl=2*60*60*1000;
const writes=new Map();
const base='https://xavi.bodybanker.com/sandbox';
async function inspectSite(){
 async function read(path){
  const start=Date.now();
  try{
   const response=await fetch(base+path,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(4500)});
   const text=response.status===200?await response.text():'';
   return {code:response.status,ms:Date.now()-start,text};
  }catch{return {code:0,ms:Date.now()-start,text:''}}
 }
 const [page,script,feed]=await Promise.all([read(''),read('/live.js'),read('/feed?room='+'0'.repeat(64))]);
 const title=page.text.match(/<title>([^<]{1,150})<\/title>/i)?.[1]||'';
 const headline=(page.text.match(/<h1 class="original">(.+?)<\/h1>/i)?.[1]||'').replace(/<br\s*\/?>/gi,' ').replace(/<[^>]+>/g,'').trim();
 const pageOK=!!(title.includes('Xavi')&&headline&&page.text.includes('/sandbox/live.js'));
 const scriptOK=script.text.includes('/sandbox/feed?room=');
 let feedOK=false;
 try{const data=JSON.parse(feed.text);feedOK=typeof data.message==='string'&&Number.isFinite(data.until)}catch{}
 return {site:base,title,headline,status:page.code,ms:page.ms,pageOK,scriptOK,feedOK,ready:pageOK&&scriptOK&&feedOK,checkedAt:new Date().toISOString()};
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('X-Content-Type-Options','nosniff');
 const fail=(code,error)=>res.status(code).json({error});
 try{
  if(req.method==='GET'){
   if(req.query.analysis==='1')return res.status(200).json(await inspectSite());
   const room=req.query.room;
   if(!valid(room))return fail(400,'Invalid viewer link');
   const result=await get('xavi-live/'+room+'.json',{access:'private',useCache:false});
   if(!result)return res.status(200).json({message:'',until:0});
   if(result.statusCode!==200)throw Error();
   const {message,until}=await new Response(result.stream).json();
   return res.status(200).json({message:until>Date.now()?message:'',until});
  }
  if(req.method!=='POST')return fail(405,'Unsupported method');
  if(req.headers.origin!=='https://beta.sentrylattice.com')return fail(403,'Use the beta presenter');
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'Expected JSON');
  if(Number(req.headers['content-length'])>4096)return fail(413,'Message too long');
  const {secret,message}=req.body||{};
  if(!valid(secret)||typeof message!=='string'||message.length>280)return fail(400,'Use up to 280 characters');
  const now=Date.now();
  for(const [k,v] of writes)if(v.until<now)writes.delete(k);
  const ip=req.headers['x-real-ip']||'unknown';
  const rate=writes.get(ip)||{n:0,until:now+60000};
  writes.set(ip,rate);
  if(++rate.n>40)return fail(429,'Wait a minute before updating again.');
  const room=createHash('sha256').update(secret).digest('hex');
  const analysis=message.trim()?await inspectSite():null;
  if(analysis&&!analysis.ready)return res.status(409).json({analysis,error:'Site check failed. The viewer was not changed.'});
  const state={message:message.trim(),until:now+ttl};
  await put('xavi-live/'+room+'.json',JSON.stringify(state),{access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json'});
  return res.status(200).json({room,...state,analysis});
 }catch{return fail(503,'Demo storage unavailable. Retry shortly.')}
}
