import fs from 'node:fs'
import assert from 'node:assert/strict'
const source=fs.readFileSync('api/workspace.js','utf8').replace("import {get,put,del} from '@vercel/blob';","const {get,put,del}=global.store;")
const db=new Map();
global.store={async get(k){return db.has(k)?{statusCode:200,stream:db.get(k),blob:{etag:'v1'}}:null},async put(k,v,o){assert.equal(o.access,'private');db.set(k,v)},async del(k){db.delete(k)}}
const handler=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default
let cookie='',origin=process.env.SITE_ORIGIN='https://sentrylattice-sandbox.vercel.app';
async function call(action,extra={},expected=200){
 const res={status(n){this.code=n;return this},json(v){this.body=v},setHeader(n,v){if(n==='Set-Cookie')cookie=v.split(';')[0]}}
 await handler({method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:{action,...extra}},res)
 assert.equal(res.code,expected,action+' '+JSON.stringify(extra));return res.body
}
await call('state',{},401)
const account=await call('create')
const approval={confirmed:true,version:account.version}
await call('simulate',{},428)
await call('event',{source:'lab-unit',denied:true},428)
await call('exercise',{confirmed:true,version:'prior'},428)
const before=await call('simulate',approval)
assert.equal(before.receipts.length,1)
assert.equal(before.receipts[0].notice,account.notice)
console.log('PASS missing and stale consent rejected, approved scope recorded')
assert.deepEqual(before.simulation.checks.map(x=>x.pass),[true,false,false,false,true])
assert.equal(before.blocked,0);assert.equal(before.freeUsed,false)
await call('fix',{control:'all'},402)
assert.ok((await call('fix',{control:'mask'})).mask)
await call('fix',{control:'short'},402)
await call('undo')
await call('fix',{control:'mask'},402)
await call('logout')
await call('state',{},401)
await call('login',{key:account.issued})
await call('fix',{control:'short'},402)
await call('subscribe')
const fixed=await call('fix',{control:'all'})
assert.ok(fixed.short&&fixed.mask&&fixed.isolate)
assert.equal(fixed.simulation,undefined)
const after=await call('simulate',approval)
assert.ok(after.simulation.checks.every(c=>c.pass))
assert.equal(after.blocked,0)
assert.equal((await call('state')).simulation.at,after.simulation.at)
console.log('PASS five simulations before and after fixes, persistence, no quota or block changes')
const events=await call('exercise',approval)
assert.equal(events.blocked,1);assert.match(events.history[0].event,/Blocked event from .redacted./)
await call('cancel')
await call('fix',{control:'all'},402)
await call('logout')
origin=process.env.SITE_ORIGIN='https://beta.sentrylattice.com'
await call('create')
await call('subscribe',{},400)
await call('fix',{control:'all',subscribed:true},402)
console.log('PASS login, logout, session, free quota, undo, resubmission, plan enforcement, redaction, blocking, cancellation, beta isolation')
process.env.STRIPE_PRICE_ID='price_mock'
process.env.STRIPE_SECRET_KEY='fake'
let ref,status='active'
global.fetch=async(url,options)=>{
 const params=options.body
 if(url.endsWith('/checkout/sessions')){
  ref=params.get('client_reference_id');assert.equal(params.get('mode'),'subscription');assert.equal(params.get('line_items[0][price]'),'price_mock')
  return Response.json({id:'cs_test',url:'https://checkout.stripe.com/example'})
 }
 if(url.includes('billing_portal'))return Response.json({url:'https://billing.stripe.com/mock'})
 return Response.json({client_reference_id:ref,customer:'customer',status:'complete',subscription:{status,items:{data:[{price:{id:'price_mock'}}]}}})
}
assert.match((await call('checkout')).url,/checkout.stripe/)
assert.ok((await call('fix',{control:'all'})).subscribed)
assert.match((await call('checkout')).url,/billing.stripe/)
status='canceled';await call('fix',{control:'all'},402)
console.log('PASS mocked checkout, active entitlement, portal and cancellation')
