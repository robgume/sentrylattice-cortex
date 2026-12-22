const $=id=>document.getElementById(id);
const SEV=['high','medium','low','info','good'];
const SEV_LABEL={high:'High',medium:'Medium',low:'Low',info:'Info',good:'Good'};
let busy=false,report=null,activeSev='all',lastDomain='';

function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function show(id,on){$(id).hidden=!on}

function renderVerify(data){
  lastDomain=data.domain;
  show('verify',true);show('report',false);show('detail',false);
  $('score').textContent='?';
  const r=data.record;
  $('record').replaceChildren(
    el('div','Host:  '+r.host),
    el('div','Type:  '+r.type),
    (()=>{const d=el('div','Value: ');d.append(el('b',r.value));return d})()
  );
  $('message').textContent=data.hint||'';
}

function renderReport(data){
  report=data;
  show('verify',false);show('report',true);show('detail',true);
  const counts=Object.fromEntries(SEV.map(s=>[s,data.findings.filter(f=>f.severity===s).length]));
  const actionable=counts.high+counts.medium+counts.low;
  $('score').textContent=actionable;
  $('label').textContent=actionable===0?'CLEAN':actionable+(actionable===1?' ISSUE':' ISSUES');

  // summary chips
  $('chips').replaceChildren(...SEV.filter(s=>counts[s]>0).map(s=>{
    const c=el('span','','chip');c.append(document.createTextNode(SEV_LABEL[s]+' '),el('b',String(counts[s])));return c;
  }));

  // severity filter buttons
  const filter=$('sev-filter');filter.replaceChildren();
  const mk=(key,label)=>{
    const b=el('button',label,'chip');
    b.setAttribute('aria-pressed',String(activeSev===key));
    if(activeSev!==key)b.classList.add('toggle-off');
    b.type='button';
    b.addEventListener('click',()=>{activeSev=key;paintFindings()});
    return b;
  };
  filter.append(mk('all','All'));
  for(const s of SEV)if(counts[s]>0)filter.append(mk(s,SEV_LABEL[s]));

  paintFindings();
  renderMeta(data);
}

function paintFindings(){
  if(!report)return;
  for(const b of $('sev-filter').children){
    const on=b.textContent==='All'?activeSev==='all':b.textContent===SEV_LABEL[activeSev];
    b.setAttribute('aria-pressed',String(on));b.classList.toggle('toggle-off',!on);
  }
  const list=report.findings.filter(f=>activeSev==='all'||f.severity===activeSev);
  $('findings').replaceChildren(...list.map(f=>{
    const row=el('div','','finding');
    row.append(el('span',SEV_LABEL[f.severity],'sev sev-'+f.severity));
    const body=el('div','');body.append(el('strong',f.title),el('p',f.detail));
    row.append(body);return row;
  }));
}

function renderMeta(data){
  const d=data.dns||{};
  const join=a=>a&&a.length?a.join(', '):'—';
  const items=[
    ['Domain',data.domain],
    ['HTTP status',data.status?String(data.status):'No response'],
    ['Final URL',data.finalUrl||'—'],
    ['IPv4 (A)',join(d.a)],
    ['IPv6 (AAAA)',join(d.aaaa)],
    ['Mail (MX)',join(d.mx)],
    ['Nameservers (NS)',join(d.ns)],
    ['Checked',new Date(data.ranAt).toLocaleString()]
  ];
  if(data.note)items.push(['Note',data.note]);
  $('meta').replaceChildren(...items.map(([k,v])=>{
    const cell=el('div','');cell.append(el('span',k),el('b',v));return cell;
  }));
}

async function run(domain){
  if(busy)return;
  const target=(domain||$('domain').value).trim();
  if(!target){$('message').textContent='Enter a domain first.';return}
  busy=true;$('run').disabled=true;$('message').textContent='Verifying ownership and running read-only checks…';
  try{
    const res=await fetch(location.hostname==='sentrylattice.com'?'/api/cortex-assess':'/api/assess',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({domain:target}),signal:AbortSignal.timeout(30000)});
    const data=await res.json();
    if(!res.ok){$('message').textContent=data.error||'Assessment failed.';return}
    $('message').textContent='';
    if(data.authorized===false)renderVerify(data);
    else renderReport(data);
  }catch(e){$('message').textContent=e.name==='TimeoutError'?'The assessment timed out. Try again.':'Assessment failed. Please retry.'}
  finally{busy=false;$('run').disabled=false}
}

$('run-form').addEventListener('submit',e=>{e.preventDefault();run()});
$('retry').addEventListener('click',()=>run(lastDomain));
$('copy').addEventListener('click',async()=>{
  const text=$('record').querySelector('b')?.textContent||'';
  const btn=$('copy');
  try{await navigator.clipboard.writeText(text);btn.textContent='Copied ✓';setTimeout(()=>btn.textContent='Copy record value',1600)}
  catch{btn.textContent='Copy manually from above'}
});
$('export').addEventListener('click',()=>{
  if(!report)return;
  const a=el('a','');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  a.download='cortex-assessment-'+report.domain+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});

// Prefill from ?domain= for convenience (never auto-runs).
const pre=new URLSearchParams(location.search).get('domain');
if(pre)$('domain').value=pre;
