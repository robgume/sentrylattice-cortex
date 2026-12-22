const byId=id=>document.getElementById(id);
function node(tag,text,cls=''){const x=document.createElement(tag);x.textContent=text;x.className=cls;return x}
function card(site){
 const panel=node('section','','panel');
 const title=node('a',site.name);title.href=site.url;
 const h=node('h2','');h.append(title);
 panel.append(h,node('p',site.status?'HTTP '+site.status+' · '+site.ms+' ms':'No response'));
 for(const [label,passed] of Object.entries({'Expected homepage':site.online,...site.policy})){
  const row=node('div','','check');
  row.append(node('div',label),node('strong',passed?'Pass':'Review',passed?'pass':'fail'));panel.append(row);
 }
 if(!site.policy)panel.append(node('p','Browser protections could not be checked.'));
 return panel;
}
async function update(){
 const button=byId('refresh'),summary=byId('summary');
 if(button.disabled)return;
 button.disabled=true;
 try{
  const r=await fetch('/api/operations',{signal:AbortSignal.timeout(14000)});
  if(!r.ok)throw Error();
  const {ok,checkedAt,sites,daily}=await r.json();
  byId('sites').replaceChildren(...sites.map(card));
  summary.textContent=(ok?'All listed checks passed':'Review required')+' · '+new Date(checkedAt).toLocaleString();
  summary.className=ok?'pass':'fail';
  byId('daily').textContent=daily.checkedAt?'Scheduled report · '+new Date(daily.checkedAt).toLocaleString()+' · '+(daily.ok?'Passed':'Review required')+(daily.state==='late'?' · Overdue':''):daily.state==='pending'?'First scheduled report pending.':'Scheduled report unavailable.';
 }catch{summary.textContent='Status unavailable. Try again shortly.';summary.className='fail';byId('sites').replaceChildren();byId('daily').textContent=''}
 finally{button.disabled=false}
}
byId('refresh').onclick=update;update();setInterval(()=>{if(!document.hidden)update()},60000);
