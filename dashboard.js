const byId=id=>document.getElementById(id);
const form=byId('form'), feedback=byId('receipt');
form.onsubmit=async event=>{
 event.preventDefault();
 const button=form.querySelector('button');
 button.disabled=true;
 feedback.textContent='Saving…';
 try{
   const payload=Object.fromEntries(['name','email','org','msg'].map(k=>[k,byId('f-'+k).value.trim()]));
   const response=await fetch('/api/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
   const result=await response.json();
   if(!response.ok||!result.id){feedback.textContent=result.error||'Unable to confirm receipt.';return}
   feedback.textContent='Request saved. Reference '+result.id;
   form.reset();
 }catch{feedback.textContent='Receipt unconfirmed. Please retry in a minute or email beta@sentrylattice.com.'}
 finally{button.disabled=false}
};
const run=byId('run'),summary=byId('summary'),download=byId('download'),rows=byId('results');
let report;
function render(data){
 rows.replaceChildren();
 for(const r of data.results){
   const row=document.createElement('div');
   for(const label of [r.name,r.ok?'Available':r.status===200?'Unexpected page':'Unavailable',r.status?'HTTP '+r.status:'No response',r.ms+' ms']){
     const cell=document.createElement('span');
     cell.textContent=label;
     row.append(cell);
   }
   row.children[1].style.color=r.ok?'var(--brand)':'#ffb580';
   rows.append(row);
 }
 summary.textContent=data.results.filter(r=>r.ok).length+' of '+data.results.length+' available · '+new Date(data.checkedAt).toLocaleString();
 report=data;
 download.hidden=false;
}
try{const saved=JSON.parse(localStorage.getItem('cortex.last'));if(saved) render(saved)}catch{}
run.onclick=async()=>{
 run.disabled=true;download.hidden=true;rows.replaceChildren();summary.textContent='Checking public pages…';
 try{
   const response=await fetch(location.hostname==='sentrylattice.com'?'/api/cortex-status':'/api/status',{signal:AbortSignal.timeout(12000)});
   if(!response.ok) throw Error();
   const data=await response.json();
   render(data);
   try{localStorage.setItem('cortex.last',JSON.stringify(data))}catch{}
 }catch{summary.textContent='Check failed. Please retry.'}
 finally{run.disabled=false}
};
download.onclick=()=>{
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 a.download='cortex-availability.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
const requested=new URLSearchParams(location.search).get('workspace');if(/^[0-9a-f]{12}$/.test(requested||''))byId('f-msg').value='Pro subscription inquiry for workspace '+requested;
