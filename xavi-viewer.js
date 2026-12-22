(()=>{
 const room=location.hash.match(/^#live=([0-9a-f]{64})$/)?.[1];
 if(!room)return;
 const stage=document.querySelector('.notice'),home=document.querySelector('main');
 const title=stage.querySelector('h1');
 const badge=document.createElement('small');
 stage.querySelector('a').replaceWith(badge);
 document.querySelector('aside').remove();
 const indicator=document.querySelector('header small');
 const update=value=>{indicator.textContent=badge.textContent=value};
 let previous=null,timer,pending=false;
 function fit(){
  if(!previous)return;
  let size=Math.min(innerWidth*.1,innerHeight*.18,160);
  title.style.fontSize=size+'px';
  while(size>16&&(title.scrollHeight>innerHeight*.65||title.scrollWidth>innerWidth*.91)){
   size=Math.max(16,size-4);title.style.fontSize=size+'px';
  }
 }
 function show(value){
  if(previous===value)return;
  previous=value;
  stage.style.display=value?'grid':'none';home.style.display=value?'none':'block';
  title.textContent=value;fit();window.scrollTo(0,0);
 }
 async function poll(){
  if(pending||document.hidden)return;
  pending=true;clearTimeout(timer);
  try{
   const r=await fetch('/sandbox/feed?room='+room,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(6500)});
   if(!r.ok)throw Error();
   const data=await r.json();
   if(typeof data.message!=='string')throw Error();
   show(data.message);update('● LIVE DEMO  /  XAVI SANDBOX');
  }catch{update('RECONNECTING  /  XAVI SANDBOX')}
  finally{pending=false;timer=setTimeout(poll,1500)}
 }
 addEventListener('resize',fit);
 addEventListener('hashchange',()=>location.reload());
 document.addEventListener('visibilitychange',poll);
 update('CONNECTING  /  XAVI SANDBOX');poll();
})();
