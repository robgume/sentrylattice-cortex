export const targets=[
 ['SentryLattice','https://sentrylattice.com/','<title>APEX'],
 ['CORTEX beta','https://beta.sentrylattice.com/','<title>CORTEX']
];
export function controls(headers){
 const policy=headers.get('content-security-policy')||'';
 const hsts=headers.get('strict-transport-security')||'';
 const permissions=headers.get('permissions-policy')||'';
 return {
  'HTTPS enforcement':Number(hsts.match(/max-age=(\d+)/i)?.[1])>=31536000,
  'Script policy':/(?:^|;)\s*script-src\s+'self'\s*(?:;|$)/i.test(policy),
  'Frame blocking':headers.get('x-frame-options')?.toLowerCase()==='deny'&&/frame-ancestors\s+'none'/i.test(policy),
  'Content type protection':headers.get('x-content-type-options')==='nosniff',
  'Referrer privacy':['strict-origin-when-cross-origin','no-referrer'].includes(headers.get('referrer-policy')),
  'Device permissions':['camera','microphone','geolocation'].every(key=>permissions.includes(key+'=()'))
 };
}
async function check(name,url,marker){
 const start=Date.now();
 try{
  const response=await fetch(url,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(6000)});
  const body=await response.text();
  const online=response.status===200&&body.includes(marker);
  const policy=controls(response.headers);
  return {name,url,ms:Date.now()-start,status:response.status,online,policy,ok:online&&Object.values(policy).every(Boolean)};
 }catch{return {name,url,ms:Date.now()-start,status:0,online:false,policy:null,ok:false}}
}
export async function inspect(){
 const sites=await Promise.all(targets.map(t=>check(...t)));
 return {checkedAt:new Date().toISOString(),ok:sites.every(s=>s.ok),sites};
}
