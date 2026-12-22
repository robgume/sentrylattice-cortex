import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
const source=readFileSync(new URL('../api/xavi-live.js',import.meta.url),'utf8').replace("import {get,put} from '@vercel/blob';","const {get,put}=globalThis.mockBlob;");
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
await call('POST',{secret,message:''});assert.equal((await call('GET')).message,'');
await call('POST',{secret,message:'timed'});const now=Date.now;Date.now=()=>now()+7201000;
assert.equal((await call('GET')).message,'');Date.now=now;
console.log('PASS shared state, separate rooms, origin check, size limit, text updates, restore, expiry');
