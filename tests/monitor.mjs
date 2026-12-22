import assert from 'node:assert/strict';
import {controls,inspect} from '../lib/monitor.js';
const h=new Headers({'strict-transport-security':'max-age=31536000','content-security-policy':"default-src 'self'; script-src 'self'; frame-ancestors 'none';",'x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'no-referrer','permissions-policy':'camera=(), microphone=(), geolocation=()'});
assert.ok(Object.values(controls(h)).every(Boolean));
for(const key of h.keys()){const clone=new Headers(h);clone.delete(key);assert.ok(!Object.values(controls(clone)).every(Boolean))}
global.fetch=async url=>new Response(url.includes('beta.')?'<title>CORTEX':'<title>APEX',{headers:h});
assert.ok((await inspect()).ok);
global.fetch=async()=>new Response('wrong page',{headers:h});
assert.equal((await inspect()).ok,false);
global.fetch=async()=>{throw Error()};
assert.equal((await inspect()).sites[0].status,0);
console.log('PASS production policy checks, missing headers, incorrect pages and outages')
import {readFileSync} from 'node:fs';
const saved=[];
global.testDaily={put:async(path,value,opts)=>saved.push({path,value,opts}),inspect};
const source=readFileSync(new URL('../api/daily.js',import.meta.url),'utf8').replace("import {put} from '@vercel/blob';","const {put,inspect}=global.testDaily;").replace("import {inspect} from '../lib/monitor.js';","");
const daily=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
process.env.CRON_SECRET='test-fixture';
const res={setHeader(){},status(code){this.code=code;return this},end(){},json(){}};
await daily({method:'GET',headers:{}},res);assert.equal(res.code,401);assert.equal(saved.length,0);
global.fetch=async url=>new Response(url.includes('beta.')?'<title>CORTEX':'<title>APEX',{headers:h});
await daily({method:'GET',headers:{authorization:'Bearer test-fixture'}},res);
assert.equal(res.code,200);assert.equal(saved.length,2);assert.ok(saved.every(x=>x.opts.access==='private'));
console.log('PASS scheduled job authorization and private report storage with local fixtures')
