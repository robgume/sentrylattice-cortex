import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
const source=readFileSync(new URL('../api/xavi-live.js',import.meta.url),'utf8').replace("import {get,put} from '@vercel/blob';","const {get,put}=globalThis.mockBlob;");
let broken='';
global.fetch=async url=>{
 const part=url.includes('/feed?')?'feed':url.endsWith('.js')?'script':'page';
 if(part===broken)return new Response('offline',{status:503});
 if(part==='feed')return Response.json({message:'',until:0});
 return new Response(part==='script'?'/sandbox/feed?room=':'<title>Xavi demo</title><h1 class="original">Nice to<br><i>meet you</i></h1><script src="/sandbox/live.js"></script>');
};
const db=new Map();
globalThis.mockBlob={get:async k=>db.has(k)?{statusCode:200,stream:db.get(k)}:null,put:async(k,v,o)=>{assert.equal(o.access,'private');db.set(k,v)}};
const api=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const secret=randomBytes(32).toString('hex'),room=createHash('sha256').update(secret).digest('hex');
async function call(method,body,code=200,origin='https://beta.sentrylattice.com'){
 const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data}};
 await api({method,headers:{origin,'content-type':'application/json'},body,query:{room}},res);
 assert.equal(res.code,code);return res.data;
}
assert.equal((await call('GET')).message,'');
await call('POST',{secret,message:'Hello'},403,'https://xavi.bodybanker.com');
await call('POST',{secret,message:'a'.repeat(281)},400);
for(const message of ['security is a luxury not guaranteed','Custom text\nDémo 🚀','<b>Plain text</b>']){
 await call('POST',{secret,message});
 await call('POST',{secret:room,message:'other room'});
 const read=await call('GET');assert.equal(read.message,message);assert.equal(read.secret,undefined);
}
for(broken of ['feed','script','page']){
 const blocked=await call('POST',{secret,message:'blocked'},409);
 assert.equal(blocked.analysis.ready,false);
 assert.equal((await call('GET')).message,'<b>Plain text</b>');
}
await call('POST',{secret,message:''});
broken='';assert.equal((await call('GET')).message,'');
await call('POST',{secret,message:'timed'});const now=Date.now;Date.now=()=>now()+7201000;
assert.equal((await call('GET')).message,'');Date.now=now;
console.log('PASS shared state, separate rooms, origin check, size limit, text updates, restore, expiry');
