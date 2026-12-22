const $=id=>document.getElementById(id), modal=$('modal');
const controls=[
 ['mask','Redact source labels','Hide source names in new workspace log entries.'],
 ['isolate','Isolate repeated denials','Block the test source after three denials in 60 seconds.'],
 ['short','Shorten session lifetime','Expire this workspace session after 15 minutes instead of 60.']
];
let state=null,busy=false;
const beta=['beta.sentrylattice.com','sentrylattice.com'].includes(location.hostname);
$('mode').textContent=beta?'WORKSPACE':'SANDBOX';
function el(tag,text,cls){const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node}
function render(){
 const count=controls.filter(([k])=>state?.[k]).length;
 $('score').textContent=count+' / 3';$('ring').setAttribute('stroke-dasharray',count*100/3+' 100');
 $('start').hidden=!!state;
 for(const id of ['actions','logout','events','suite'])$(id).hidden=!state;
 $('label').textContent=state?(count===3?'VERIFIED':(3-count)+' OPEN'):'PREVIEW';
 $('identity').textContent=state?'WORKSPACE / '+state.workspace:'SENTRYLATTICE / CORTEX';
 $('plan').textContent=state?.subscribed?'Manage subscription':'View plans';
 $('checks').replaceChildren();
 for(const [key,name,desc] of controls){
  const ok=state?.[key],row=el('div','','row'),body=el('div','');
  body.append(el('strong',name),el('small',desc));
  const blocked=state?.freeUsed&&!state.subscribed;
  const fix=el('button',ok?'Verified ✓':blocked?'Subscribe':'Fix now');
  fix.disabled=!!ok;fix.setAttribute('aria-label',fix.textContent+' · '+name);
  fix.onclick=()=>blocked?plan():state?api('fix',{control:key}):create(key);
  row.append(el('span',ok?'PASS':'YELLOW','badge'+(ok?' good':'')),body,fix);$('checks').append(row);
 }
 if(!state)return;
 $('all').disabled=count===3;
 $('all').textContent=count===3?'All verified':state.subscribed?'Fix all ↗':'Fix all · Pro ↗';
 $('undo').disabled=!state.undo;
 $('quota').textContent=state.subscribed?(state.sandbox?'Test subscription active · no charge':'Pro subscription active'):state.freeUsed?'Free fix used. Subscribe to fix more.':'One free yellow fix left. Fix all requires Pro.';
 $('blocked').textContent=state.blocked+(state.blocked===1?' isolated source':' isolated sources')+' · session ends '+new Date(state.expires).toLocaleTimeString();
 const report=state.simulation;
 $('outcome').textContent=report?report.checks.filter(c=>c.pass).length+' of 5 passed · '+new Date(report.at).toLocaleString():'Run again after a fix to verify the change.';
 $('evidence').replaceChildren(...(report?.checks||[]).map(c=>{
  const row=el('div','','row'),body=el('div','');
  body.append(el('strong',c.name),el('small',c.detail));
  row.append(el('span',c.pass?'PASS':'REVIEW','badge'+(c.pass?' good':'')),body);
  return row;
 }));
 $('history').replaceChildren(...state.history.map(item=>{const line=el('div','','log');line.append(el('time',new Date(item.time).toLocaleTimeString()),el('div',item.event));return line}));
}
function dialog(title,detail,label,fn,input=false){
 $('heading').textContent=title;$('detail').textContent=detail;$('error').textContent='';
 $('key').hidden=!input;$('key').value='';$('key').readOnly=false;
 $('confirm').textContent=label;$('confirm').onclick=fn;if(!modal.open)modal.showModal();
}
modal.onclose=()=>{$('key').value='';$('confirm').onclick=null};
function plan(){
 if(!state)return dialog('CORTEX Pro','Try one yellow fix free. A subscription unlocks all three controls and Fix all.','Start free demo',()=>create());
 if(state.billing)return dialog(state.manage?'Manage subscription':'Subscribe to Pro',state.manage?'Manage your billing details in Stripe.':'Review recurring pricing and terms in Stripe before subscribing. Return here to apply Fix all.','Continue to Stripe',()=>api('checkout'));
 if(!state.sandbox)return dialog(state.subscribed?'Pro active':'Subscription required','Contact SentryLattice with workspace ID '+state.workspace+' to manage your subscription. No payment is taken here.','Request access',()=>location.assign('/cortex.html?workspace='+state.workspace+'#request'));
 if(state.subscribed)return dialog('Test subscription','Active until '+new Date(state.planUntil).toLocaleString()+'. Cancellation stops additional Pro fixes immediately. Existing fixes stay applied.','Cancel test subscription',()=>api('cancel'));
 dialog('Unlock Fix all','A subscription is required for bulk fixes and additional yellow items. This sandbox subscription lasts 24 hours, costs $0 and does not renew.','Activate test subscription',()=>api('subscribe'));
}
async function api(action,extra={}){
 if(busy)return;
 busy=true;$('message').textContent='';$('error').textContent='';
 try{
  const res=await fetch('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),signal:AbortSignal.timeout(12000)});
  const data=await res.json();
  if(res.status===402){plan();return}
  if(res.status===401&&action!=='login'){state=null;render();if(action!=='state')$('message').textContent=data.error;return}
  if(!res.ok)throw Error(data.error||'Check failed');
  if(action==='checkout'){
   if(!['https://checkout.stripe.com','https://billing.stripe.com'].includes(new URL(data.url).origin))throw Error('Unexpected checkout address');
   location.assign(data.url);return;
  }
  if(modal.open)modal.close();
  state=data.signedOut?null:data;
  render();
  $('message').textContent=({simulate:'Simulation complete. Report ready to export.',fix:'Settings saved and verified.',undo:'Settings restored. The free allowance is unchanged.',exercise:'Test complete. Review the response log.',subscribe:'Test subscription active. Fix all is now available.',cancel:'Test subscription cancelled.',logout:'Signed out.',login:'Signed in.'})[action]||'';
  return data;
 }catch(e){$(modal.open?'error':'message').textContent=e.message}
 finally{busy=false}
}
async function create(key){
 const data=await api('create');if(!data)return;
 const secret=data.issued;delete data.issued;
 if(key)await api('fix',{control:key});
 dialog('Save your workspace key','This private key is your sign-in credential. Save it in a password manager before leaving. It cannot be recovered.','Copy key and continue',async()=>{try{await navigator.clipboard.writeText(secret);modal.close()}catch{$('key').type='text';$('key').select();$('error').textContent='Copy the key manually, then close.'}},true);
 $('key').readOnly=true;$('key').value=secret;
}
$('create').onclick=()=>create();$('login').onclick=()=>{$('key').type='password';dialog('Sign in','Use your private workspace key.','Open workspace',()=>api('login',{key:$('key').value.trim()}),true)};
$('plan').onclick=plan;$('all').onclick=()=>state.subscribed?api('fix',{control:'all'}):plan();
for(const action of ['simulate','exercise'])$(action).onclick=()=>{
 dialog('Confirm test scope',state.notice+' The latest 30 confirmations are included in workspace exports. '+state.version,'I agree and run test',()=>api(action,{confirmed:true,version:state.version}));
};
for(const a of ['undo','logout'])$(a).onclick=()=>api(a);
$('refresh').onclick=()=>api('state');
$('export').onclick=()=>{const a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));a.download='cortex-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
render();api('state');
