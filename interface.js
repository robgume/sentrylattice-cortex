'use strict';
const $ = id => document.getElementById(id);
let activeDomain = null; let lastReport = null;
function el(tag,text,cls) { const node=document.createElement(tag); if(text!==undefined)node.textContent=text; if(cls)node.className=cls;return node; }
function showError(holder,message){holder.replaceChildren(el('p',message));holder.classList.remove('hidden');}
async function getJSON(url,opts={}) { const r=await fetch(url,{cache:'no-store',...opts});let body;try{body=await r.json()}catch{throw new Error('The assessment service returned an unreadable response.')}if(!r.ok)throw new Error(body.error||'Request failed');return body;}
$('proof-form')?.addEventListener('submit',async e=>{
 e.preventDefault();const btn=e.currentTarget.querySelector('button'); const holder=$('proof-result');
 $('assessment-form').classList.add('hidden');$('assessment-result').classList.add('hidden');activeDomain=null;
 btn.disabled=true;btn.textContent='CREATING DNS PROOF...';
 try {const data=await getJSON('/api/challenge?domain='+encodeURIComponent($('domain').value.trim()));activeDomain=data.domain;
  const heading=el('p','1. Add the following DNS record in your DNS provider:');
  const type=el('p',`Record type: ${data.type}`);const host=el('code',data.record);const val=el('code',data.value);
  const info=el('p','2. Allow DNS propagation, then tick the authorization box and run the snapshot.');
  holder.replaceChildren(heading,type,host,val,info);holder.classList.remove('hidden');$('assessment-form').classList.remove('hidden');
 }catch(err){showError(holder,err.message)}finally{btn.disabled=false;btn.innerHTML='GET DNS PROOF <span>↗</span>';}
});
$('assessment-form')?.addEventListener('submit',async e=>{
 e.preventDefault();const btn=e.currentTarget.querySelector('button'); const holder=$('assessment-result');
 if(!activeDomain)return; btn.disabled=true;btn.textContent='VERIFYING & ASSESSING...';holder.classList.add('hidden');
 try{lastReport=await getJSON('/api/assess',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({domain:activeDomain,consent:$('consent').checked})});renderReport(lastReport,holder)}catch(err){showError(holder,err.message)}finally{btn.disabled=false;btn.innerHTML='VERIFY DNS & RUN SNAPSHOT <span>↗</span>';}
});
function renderReport(r,holder){
 const score=el('strong',String(r.score)+' / 100');const header=el('div',undefined,'report-head');header.append(el('div',r.domain.toUpperCase()),score);
 const sub=el('p','Verified snapshot · '+new Date(r.checkedAt).toLocaleString());
 const title=el('h4','CONTROL REVIEW');const table=el('table');
 for(const f of r.findings){const tr=el('tr');tr.append(el('td',f.label),el('td',f.status==='pass'?'PASS':'REVIEW',f.status==='pass'?'ok':'attention'));table.append(tr)}
 const note=el('p',r.caution);const btn=el('button','EXPORT JSON REPORT ↓');btn.type='button';btn.addEventListener('click',()=>{
  const blob=new Blob([JSON.stringify(lastReport,null,2)],{type:'application/json'});const uri=URL.createObjectURL(blob);const a=document.createElement('a');a.href=uri;a.download=`sentrylattice-${r.domain}-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(uri);
 });holder.replaceChildren(header,sub,title,table,note,btn);holder.classList.remove('hidden');
}
const controls=[...document.querySelectorAll('.ai-control')];function updateAICheck(){const n=controls.filter(c=>c.checked).length;$('ai-score').textContent=`${n} / 6`;const remaining=6-n;$('ai-advice').textContent=remaining===0?'All self-reported controls selected. Independently validate implementation.':`${remaining} governance control${remaining===1?'':'s'} not yet selected. Prioritize least privilege, human oversight, and auditability.`}controls.forEach(c=>c.addEventListener('change',updateAICheck));
document.querySelectorAll('[data-plan]').forEach(a=>a.addEventListener('click',()=>{$('service').value=a.dataset.plan;}));
$('contact-form')?.addEventListener('submit', async event=>{
 event.preventDefault();
 const form=event.currentTarget,button=form.querySelector('button'),receipt=$('contact-receipt');
 const data={name:$('contact-name').value.trim(),email:$('contact-email').value.trim(),org:$('company').value.trim(),msg:$('service').value+' / '+$('notes').value.trim()};
 button.disabled=true;receipt.textContent='Saving request…';
 try{
  const response=await fetch('/api/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(12000)});
  const result=await response.json();
  if(!response.ok||!result.id){receipt.textContent=result.error||'Receipt unconfirmed.';return}
  receipt.textContent='Request received. Reference '+result.id;form.reset();
 }catch{receipt.textContent='Receipt unconfirmed. Check your connection and retry in a minute.'}
 finally{button.disabled=false}
});
const old=location.hash.slice(1);
if(['request','toolchain','pipeline','availability','scope','why'].includes(old))location.replace('/cortex.html'+location.search+location.hash);
