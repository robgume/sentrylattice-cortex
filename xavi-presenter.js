(()=>{
 const el=id=>document.getElementById('xl-'+id);
 const msg=el('message'),link=el('url'),status=el('status'),send=el('send'),reset=el('restore');
 let secret,room;
 const run=el('analyze'),editor=el('edit'),summary=el('summary');
 let ready=false;
 function render(report){
  ready=report.ready===true;
  send.disabled=!ready;editor.hidden=!ready;
  el('page-title').textContent=report.title||'Unavailable';
  el('headline').textContent=report.headline||'Unavailable';
  el('http').textContent=report.status?'HTTP '+report.status+' · '+report.ms+' ms':'No response';
  el('script').textContent=report.scriptOK?'Available':'Unavailable';
  el('feed').textContent=report.feedOK?'Responding':'Unavailable';
  el('results').hidden=false;
  summary.textContent=(ready?'Ready to present':'Check failed. Publishing paused')+' · '+new Date(report.checkedAt).toLocaleTimeString();
  summary.dataset.ready=String(ready);
 }
 async function analyze(){
  ready=false;editor.hidden=true;run.disabled=send.disabled=true;
  el('results').hidden=true;
  summary.textContent='Checking sandbox, viewer script and feed…';
  summary.dataset.ready='pending';
  try{
   const r=await fetch('/api/xavi-live?analysis=1',{cache:'no-store',signal:AbortSignal.timeout(9500)});
   if(!r.ok)throw Error();
   render(await r.json());
  }catch{
   summary.textContent='Analysis unavailable. Run the check again.';
   summary.dataset.ready='false';
  }finally{run.disabled=false}
 }
 const active=el('active'),out=el('active-status'),list=el('active-list');
 active.onclick=async()=>{
  active.disabled=true;
  list.textContent='';
  out.textContent='Publishing and restoring in a separate test room…';
  out.dataset.ready='pending';
  try{
   const response=await fetch('/api/xavi-live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'exerciseFeed',confirmed:true}),signal:AbortSignal.timeout(25000)});
   const result=await response.json();
   if(!response.ok||!Array.isArray(result.checks))throw Error(result.error||'Test could not finish.');
   for(const check of result.checks){
    const li=document.createElement('li');
    li.dataset.ready=String(check.ok);
    li.textContent=(check.ok?'PASS':'FAIL')+' · '+check.name+' · '+check.ms+' ms';
    list.append(li);
   }
   out.dataset.ready=String(result.passed);
   out.textContent=(result.passed?'5 of 5 active checks passed':'Test incomplete. Check the failed step below.')+' · '+new Date(result.checkedAt).toLocaleTimeString();
  }catch(e){out.textContent=e.message;out.dataset.ready='false'}
  finally{active.disabled=false}
 };
 run.onclick=analyze;
 async function setup(){
  try{
   const key='xavi-presenter-v1';
   const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
   try{secret=localStorage.getItem(key)}catch{}
   if(!/^[a-f0-9]{64}$/.test(secret||'')){
    secret=hex(crypto.getRandomValues(new Uint8Array(32)));
    try{localStorage.setItem(key,secret)}catch{}
   }
   room=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))));
   link.value='https://xavi.bodybanker.com/sandbox#live='+room;
   el('open').href=link.value;
   el('copy').disabled=false;
   reset.disabled=false;analyze();
   status.textContent='Ready. Open the viewer link in the other browser.';
  }catch{status.textContent='Unable to start the demo. Reload in a secure browser.'}
 }
 async function publish(message){
  if(message&&!ready)return;
  run.disabled=send.disabled=reset.disabled=true;
  status.textContent=message?'Rechecking the site before publishing…':'Restoring viewer…';
  try{
   const response=await fetch('/api/xavi-live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret,message}),signal:AbortSignal.timeout(12000)});
   const result=await response.json();
   if(result.analysis)render(result.analysis);
   if(!response.ok||result.room!==room)throw Error(result.error||'Could not confirm the update.');
   status.textContent=message?'Message published. The viewer updates automatically.':'Original sandbox restored.';
  }catch(e){status.textContent=e.message}
  finally{send.disabled=!ready;reset.disabled=run.disabled=false}
 }
 el('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(link.value);status.textContent='Viewer link copied.'}
  catch{link.select();status.textContent='Copy the selected link.'}
 };
 send.onclick=()=>{if(!msg.value.trim()){msg.focus();status.textContent='Enter a message first.';return}return publish(msg.value.trim())};
 reset.onclick=()=>publish('');
 msg.oninput=()=>el('count').textContent=msg.value.length+' / 280';
 msg.oninput();setup();
})();
