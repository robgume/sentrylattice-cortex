(()=>{
 const el=id=>document.getElementById('xl-'+id);
 const msg=el('message'),link=el('url'),status=el('status'),send=el('send'),reset=el('restore');
 let secret,room;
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
   send.disabled=reset.disabled=false;
   status.textContent='Ready. Open the viewer link in the other browser.';
  }catch{status.textContent='Unable to start the demo. Reload in a secure browser.'}
 }
 async function publish(message){
  send.disabled=reset.disabled=true;
  status.textContent='Updating viewer…';
  try{
   const response=await fetch('/api/xavi-live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret,message}),signal:AbortSignal.timeout(12000)});
   const result=await response.json();
   if(!response.ok||result.room!==room)throw Error(result.error||'Could not confirm the update.');
   status.textContent=message?'Message published. The viewer updates automatically.':'Original sandbox restored.';
  }catch(e){status.textContent=e.message}
  finally{send.disabled=reset.disabled=false}
 }
 el('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(link.value);status.textContent='Viewer link copied.'}
  catch{link.select();status.textContent='Copy the selected link.'}
 };
 send.onclick=()=>{if(!msg.value.trim()){msg.focus();status.textContent='Enter a message first.';return}publish(msg.value.trim())};
 reset.onclick=()=>publish('');
 msg.oninput=()=>el('count').textContent=msg.value.length+' / 280';
 msg.oninput();setup();
})();
