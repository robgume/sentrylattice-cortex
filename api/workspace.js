import {get,put,del} from '@vercel/blob';
import {randomBytes,createHash} from 'node:crypto';
const token=()=>randomBytes(32).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('hex');
const cookie='__Host-cortex';
const limits=new Map();
async function read(path){
 const r=await get(path,{access:'private',useCache:false});
 if(!r||r.statusCode!==200)return null;
 return {value:await new Response(r.stream).json(),etag:r.blob.etag};
}
async function save(path,data,etag){
 await put(path,JSON.stringify(data),{access:'private',contentType:'application/json',addRandomSuffix:false,
  allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})});
}
const notice='I control this workspace and authorize this synthetic test only. It uses generated events, records results in this workspace and grants no permission to test live systems or third parties.';
const version='SIM-2026-12-22.1';
const settings=['short','mask','isolate'];
function record(s,event){
 s.history.unshift({time:new Date().toISOString(),event});
 s.history.length=Math.min(30,s.history.length);
}
export function processEvent(s,source,denied){
 const now=Date.now();
 s.blocks=s.blocks.filter(x=>x.until>now);
 s.denials=s.denials.filter(x=>x.at>now-60000);
 const id=hash(source);
 const label=s.mask?'[redacted]':source;
 if(s.blocks.some(x=>x.id===id))return record(s,'Blocked event from '+label);
 if(!denied)return record(s,'Accepted event from '+label);
 s.denials.push({id,at:now});
 s.denials=s.denials.slice(-250);
 if(s.denials.filter(x=>x.id===id).length>=3){
   if(s.isolate&&!s.blocks.some(x=>x.id===id)){
     s.blocks.push({id,until:now+300000});
     record(s,'Alert · Isolated '+label+' for five minutes');
   }else record(s,'Alert · Repeated denials from '+label);
 }else record(s,'Denied event from '+label);
}
const lifetime=s=>s.short?900000:3600000;
const expired=(s,age)=>age>=lifetime(s);
function simulate(settings){
 const sim={mask:settings.mask,isolate:settings.isolate,short:settings.short,blocks:[],denials:[],history:[]};
 const source='lab-synthetic';
 for(let i=0;i<3;i++)processEvent(sim,source,true);
 const alerted=sim.history[0].event.startsWith('Alert');
 processEvent(sim,source,false);
 const contained=sim.history[0].event.startsWith('Blocked');
 const hidden=sim.history.every(row=>!row.event.includes(source));
 processEvent(sim,'lab-independent',false);
 const independent=sim.history[0].event.startsWith('Accepted');
 const timeout=expired(sim,16*60000);
 return {at:new Date().toISOString(),checks:[
   {name:'Repeated access denials',pass:alerted,detail:alerted?'Alert raised after three denials.':'No alert recorded.'},
   {name:'Repeat activity after alert',pass:contained,detail:contained?'Follow-up event blocked.':'Follow-up event accepted. Enable isolation.'},
   {name:'Source label exposure',pass:hidden,detail:hidden?'Test identity was masked in the log.':'Test identity was visible. Enable redaction.'},
   {name:'Stale session reuse',pass:timeout,detail:timeout?'A 16-minute-old session would be rejected.':'Session would remain active. Shorten its lifetime.'},
   {name:'Unrelated traffic',pass:independent,detail:independent?'Independent test source remained available.':'Independent source was affected.'}
 ]};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const send=(status,error)=>res.status(status).json({error});
 if(req.method!=='POST')return send(405,'Use POST');
 const origin=process.env.SITE_ORIGIN==='https://beta.sentrylattice.com'&&req.headers.origin==='https://sentrylattice.com'?req.headers.origin:process.env.SITE_ORIGIN;
 if(!origin||req.headers.origin!==origin)return send(403,'Open the official workspace');
 if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,'Use JSON');
 if(Number(req.headers['content-length'])>4096)return send(413,'Request too large');
 const {action,key,control,source,denied}=req.body||{};
 const now=Date.now();
 const sid=req.headers.cookie?.split('; ').find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
 const sessionPath='sessions/'+hash(sid||'')+'.json';
 const setCookie=(val,ttl)=>res.setHeader('Set-Cookie',cookie+'='+val+'; Path=/; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=Strict');
 try{
  if(action==='logout'){
   if(sid)await del(sessionPath);
   setCookie('',0);return res.status(200).json({signedOut:true});
  }
  let id,start,issued,entry;
  if(action==='create'||action==='login'){
   const addr=hash(req.headers['x-real-ip']||'unknown');
   for(const [k,v] of limits)if(v.until<now)limits.delete(k);
   const window=limits.get(addr)||{until:now+60000,n:0};
   limits.set(addr,window);
   if(++window.n>8)return send(429,'Wait a minute and try again.');
   if(action==='create')issued=token();
   else if(typeof key!=='string'||!/^[-_a-zA-Z0-9]{43}$/.test(key))return send(401,'Invalid workspace key');
   id=hash(issued||key);
   start=now;
  }else{
   const session=sid&&await read(sessionPath);
   if(!session||now-session.value.start>=3600000)return send(401,'Sign in to your workspace');
   ({id,start}=session.value);
  }
  const path='workspaces/'+id+'.json';
  if(issued){
   const initial={short:false,mask:false,isolate:false,history:[],blocks:[],denials:[],previous:null};
   record(initial,'Test workspace created');
   await save(path,initial);
  }
  entry=await read(path);
  if(!entry)return send(401,'Invalid workspace key');
  let s=entry.value;
  if(expired(s,now-start))return send(401,'Session expired. Sign in again.');
  const sandbox=origin==='https://sentrylattice-sandbox.vercel.app';
  const price=process.env.STRIPE_PRICE_ID;
  const billing=!!(!sandbox&&price&&process.env.STRIPE_SECRET_KEY);
  async function stripe(route,params){
    const response=await fetch('https://api.stripe.com/v1/'+route,{
      method:params?'POST':'GET',signal:AbortSignal.timeout(6500),
      headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded'},
      body:params?new URLSearchParams(params):undefined
    });
    if(!response.ok)throw Error('Billing unavailable');
    return response.json();
  }
  let paid=sandbox&&s.planUntil>now;
  let manage=false,checkout;
  if(billing&&s.checkout){
   checkout=await stripe('checkout/sessions/'+s.checkout+'?expand%5B%5D=subscription');
   const sub=checkout.subscription;
   if(checkout.client_reference_id!==id) return send(403,'Subscription mismatch');
   manage=!!(sub&& !['canceled','incomplete_expired'].includes(sub.status));
   paid=!!(checkout.status==='complete'&&sub&&sub.status==='active'&&sub.items.data.some(i=>i.price.id===price));
  }
  if(action==='login'||issued){
   const fresh=token();
   await save('sessions/'+hash(fresh)+'.json',{id,start});
   setCookie(fresh,3600);
  }else if(action!=='state'){
   if(['simulate','exercise','event'].includes(action)){
     if(req.body.confirmed!==true||req.body.version!==version)return send(428,'Review the current simulation notice and confirm.');
     s.receipts=[{version,notice,action,at:new Date().toISOString(),workspace:id.slice(0,12)},...(s.receipts||[])].slice(0,30);
    }
    if(action==='checkout'&&billing){
    const back=origin+'/console.html';
    if(manage){
      const portal=await stripe('billing_portal/sessions',{customer:checkout.customer,return_url:back});
      return res.status(200).json({url:portal.url});
    }
    if(checkout?.status==='open')return res.status(200).json({url:checkout.url});
    const session=await stripe('checkout/sessions',{mode:'subscription',client_reference_id:id,
     'line_items[0][price]':price,'line_items[0][quantity]':'1',success_url:back,cancel_url:back});
    s.checkout=session.id;await save(path,s,entry.etag);
    return res.status(200).json({url:session.url});
   }else if(action==='subscribe'&&sandbox){
    s.planUntil=now+86400000;record(s,'Test subscription activated for 24 hours');
   }else if(action==='cancel'&&sandbox){
    s.planUntil=0;record(s,'Test subscription cancelled');
   }else if(action==='fix'){
    if(!paid&&(control==='all'||s.freeUsed))return send(402,'Subscription required');
    if(control!=='all'&&!settings.includes(control))return send(400,'Unknown control');
    const keys=settings.filter(k=>!s[k]&&(control==='all'||k===control));
    if(keys.length){
     delete s.simulation;
     if(!paid)s.freeUsed=true;
     s.previous=Object.fromEntries(settings.map(k=>[k,s[k]]));
     for(const k of keys)s[k]=true;
     record(s,'Enabled '+keys.map(k=>({short:'15-minute sessions',mask:'redaction',isolate:'auto-isolation'})[k]).join(', '));
    }
   }else if(action==='undo'&&s.previous){
    delete s.simulation;Object.assign(s,s.previous);s.previous=null;record(s,'Restored previous settings');
   }else if(action==='event'){
    if(typeof source!=='string'||!/^lab-[a-z0-9-]{1,32}$/.test(source)||typeof denied!=='boolean')return send(400,'Use a synthetic lab source');
    processEvent(s,source,denied);
   }else if(action==='simulate'){
    s.simulation=simulate(s);
    record(s,'Simulation · '+s.simulation.checks.filter(c=>c.pass).length+' of 5 checks passed');
   }else if(action==='exercise'){
    const name='lab-'+randomBytes(3).toString('hex');
    for(let i=0;i<3;i++)processEvent(s,name,true);
    processEvent(s,name,false);
   }else return send(400,'Invalid action');
   await save(path,s,entry.etag);
   s=(await read(path)).value;
   if(action==='fix'&&!settings.filter(k=>control==='all'||k===control).every(k=>s[k]))return send(409,'Refresh to verify settings');
  }
  return res.status(200).json({workspace:id.slice(0,12),billing,manage,issued,sandbox,freeUsed:!!s.freeUsed,subscribed:sandbox?s.planUntil>now:paid,planUntil:sandbox?s.planUntil:undefined,short:s.short,mask:s.mask,isolate:s.isolate,
   undo:!!s.previous,history:s.history,blocked:s.blocks.filter(b=>b.until>now).length,
   notice,version,receipts:s.receipts||[],simulation:s.simulation,expires:start+lifetime(s)});
 }catch(e){
   if(e.name?.includes('Precondition'))return send(409,'Workspace changed. Refresh and retry.');
   console.error('Workspace storage',e.name);return send(503,'Storage unavailable. Retry shortly.');
 }
}
