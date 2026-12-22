import {createHash} from 'node:crypto';

// ── Live, read-only security posture assessment ──────────────────────────────
// Same category as SSL Labs / securityheaders.com. The ONLY live network actions
// are DNS-over-HTTPS lookups and a SINGLE HTTPS GET of the target's homepage.
// No port scans, no fuzzing, no exploitation, no logins, no multi-page crawling.
// Every target must prove ownership with a DNS TXT token before anything runs.

const UA='SentryLattice-CORTEX-Assessment/1.0 (+https://beta.sentrylattice.com; read-only security posture check)';
const DOH='https://cloudflare-dns.com/dns-query';
const sha256=s=>createHash('sha256').update(s).digest('hex');

// Deterministic ownership token. Re-queried server-side before any target request.
export function expectedToken(domain){
  return 'sentrylattice-site-verification='+sha256('sentrylattice:'+domain).slice(0,24);
}

// Normalise user input to a bare, public, assessable hostname. Returns '' if invalid.
export function normalizeDomain(input){
  if(typeof input!=='string')return '';
  let d=input.trim().toLowerCase();
  d=d.replace(/^[a-z][a-z0-9+.-]*:\/\//,''); // strip scheme
  d=d.split(/[/?#]/)[0];                      // strip path/query/fragment
  d=d.replace(/^[^@]*@/,'');                   // strip any userinfo
  d=d.replace(/:\d+$/,'');                     // strip port
  d=d.replace(/\.$/,'');                       // strip trailing dot
  if(d.length>253)return '';
  // Must be a proper FQDN with an alphabetic TLD. Rejects IPs, localhost, bare labels.
  if(!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d))return '';
  if(/(^|\.)(localhost|local|internal|test|example|invalid|localdomain)$/.test(d))return '';
  return d;
}

// Strip DoH JSON TXT quoting / chunk joins so a token can be matched reliably.
export function cleanTxt(data){
  return String(data).replace(/\\"/g,'"').replace(/"\s+"/g,'').replace(/^"|"$/g,'').trim();
}
export function txtHasToken(records,token){
  return records.some(r=>cleanTxt(r).includes(token));
}

// Block requests that would resolve to loopback / private / link-local space (SSRF guard).
export function isPrivateIp(ip){
  if(typeof ip!=='string')return false;
  const v4=ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if(v4){
    const [a,b]=v4.slice(1).map(Number);
    if([a,b].some(n=>n>255))return true;
    if(a===10||a===127||a===0)return true;
    if(a===169&&b===254)return true;
    if(a===172&&b>=16&&b<=31)return true;
    if(a===192&&b===168)return true;
    if(a===100&&b>=64&&b<=127)return true; // CGNAT
    return false;
  }
  const v6=ip.toLowerCase();
  if(v6==='::1'||v6==='::')return true;
  if(/^f[cd][0-9a-f]{2}:/.test(v6))return true; // unique-local fc00::/7
  if(/^fe[89ab][0-9a-f]:/.test(v6))return true; // link-local fe80::/10
  return false;
}

export const SEVERITY_ORDER=['high','medium','low','info','good'];
export function sortFindings(list){
  return list.slice().sort((a,b)=>SEVERITY_ORDER.indexOf(a.severity)-SEVERITY_ORDER.indexOf(b.severity));
}

// Pure header/status analysis. `headers` is a lowercased-key map of header values.
export function analyze({reachable,status,finalUrl,headers={}}){
  const out=[];
  if(!reachable){
    out.push({severity:'high',title:'Homepage not reachable over HTTPS',
      detail:'No successful HTTPS response was received. Confirm the site serves HTTPS and enforces it.'});
    return sortFindings(out);
  }
  const h=k=>headers[k]||'';
  const csp=h('content-security-policy');
  if(!h('strict-transport-security'))
    out.push({severity:'high',title:'Missing HSTS',detail:'No Strict-Transport-Security header. Browsers may be downgraded to HTTP on future visits.'});
  if(!csp)
    out.push({severity:'high',title:'Missing Content-Security-Policy',detail:'No Content-Security-Policy header. A CSP is the primary defence against injected scripts and content.'});
  if(!h('x-frame-options') && !/frame-ancestors/i.test(csp))
    out.push({severity:'medium',title:'No clickjacking protection',detail:'Neither X-Frame-Options nor a CSP frame-ancestors directive is set. The page can be framed by other origins.'});
  if(!h('x-content-type-options'))
    out.push({severity:'low',title:'Missing X-Content-Type-Options',detail:'Add "X-Content-Type-Options: nosniff" to stop browsers MIME-sniffing responses.'});
  if(!h('referrer-policy'))
    out.push({severity:'low',title:'Missing Referrer-Policy',detail:'No Referrer-Policy header. Full URLs may leak to third parties in the Referer header.'});
  if(!h('permissions-policy'))
    out.push({severity:'low',title:'Missing Permissions-Policy',detail:'No Permissions-Policy header to restrict powerful browser features (camera, geolocation, etc).'});
  if(typeof finalUrl==='string' && /^http:\/\//i.test(finalUrl))
    out.push({severity:'high',title:'Not enforcing HTTPS',detail:'The HTTPS homepage ended on an http:// URL ('+finalUrl+'). Traffic is not kept encrypted.'});
  if(h('server'))
    out.push({severity:'info',title:'Server banner disclosed',detail:'Server header reveals: '+h('server')+'. Consider suppressing version/software detail.'});
  if(h('x-powered-by'))
    out.push({severity:'info',title:'Technology disclosed',detail:'X-Powered-By reveals: '+h('x-powered-by')+'. Consider removing this header.'});
  if(!out.some(f=>f.severity==='high'||f.severity==='medium'||f.severity==='low'))
    out.push({severity:'good',title:'Core security headers present',detail:'The homepage returned the expected transport and content-security headers. No header gaps were found.'});
  return sortFindings(out);
}

// ── live helpers (network) ───────────────────────────────────────────────────
async function doh(name,type){
  try{
    const r=await fetch(DOH+'?name='+encodeURIComponent(name)+'&type='+encodeURIComponent(type),
      {headers:{accept:'application/dns-json','user-agent':UA},signal:AbortSignal.timeout(6000)});
    if(!r.ok)return [];
    const j=await r.json();
    return Array.isArray(j.Answer)?j.Answer:[];
  }catch{return []}
}

// ── per-IP rate limit (in-memory, per instance; mirrors api/workspace.js) ─────
const limits=new Map();
function rateLimited(ip,now){
  for(const [k,v] of limits)if(v.until<now)limits.delete(k);
  const w=limits.get(ip)||{until:now+60000,n:0};
  limits.set(ip,w);
  return ++w.n>6;
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const fail=(status,error,extra={})=>res.status(status).json({error,...extra});
  if(req.method!=='POST')return fail(405,'POST required');
  const allowed=[process.env.SITE_ORIGIN,'https://beta.sentrylattice.com','https://sentrylattice.com'].filter(Boolean);
  if(!allowed.includes(req.headers.origin))return fail(403,'Use the official CORTEX console');
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'Expected JSON');
  if(Number(req.headers['content-length'])>2048)return fail(413,'Request too large');

  const now=Date.now();
  const ip=req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown';
  if(rateLimited(sha256(String(ip)),now))return fail(429,'Rate limit reached. Wait a minute and try again.');

  const domain=normalizeDomain(req.body?.domain);
  if(!domain)return fail(400,'Enter a valid public domain, e.g. example.com');

  const token=expectedToken(domain);
  const ranAt=new Date().toISOString();
  try{
    // Ownership gate — re-query TXT and confirm the token BEFORE any target request.
    const txt=(await doh(domain,'TXT')).filter(a=>a.type===16).map(a=>a.data);
    if(!txtHasToken(txt,token)){
      return res.status(200).json({domain,authorized:false,ranAt,
        record:{host:domain,type:'TXT',value:token},
        hint:'Add this TXT record at your DNS provider, then run the assessment again.'});
    }

    // Authorized: resolve DNS (read-only) in parallel.
    const [aA,aAAAA,aMX,aNS]=await Promise.all([
      doh(domain,'A'),doh(domain,'AAAA'),doh(domain,'MX'),doh(domain,'NS')]);
    const a=aA.filter(x=>x.type===1).map(x=>x.data);
    const aaaa=aAAAA.filter(x=>x.type===28).map(x=>x.data);
    const mx=aMX.filter(x=>x.type===15).map(x=>cleanTxt(x.data).replace(/\.$/,''));
    const ns=aNS.filter(x=>x.type===2).map(x=>cleanTxt(x.data).replace(/\.$/,''));
    const dns={a,aaaa,mx,ns};

    // SSRF guard: never fetch a homepage that resolves into private space.
    const resolved=[...a,...aaaa];
    if(resolved.length && resolved.some(isPrivateIp)){
      const findings=analyze({reachable:false});
      return res.status(200).json({domain,authorized:true,ranAt,status:0,finalUrl:null,dns,
        headers:{},findings,note:'Target resolves to a private address; homepage fetch was skipped.'});
    }

    // Single HTTPS GET of the homepage. One request, short timeout, honest UA.
    let status=0,finalUrl=null,reachable=false,headers={};
    const wanted=['strict-transport-security','content-security-policy','x-frame-options',
      'x-content-type-options','referrer-policy','permissions-policy','server','x-powered-by'];
    try{
      const resp=await fetch('https://'+domain+'/',{
        method:'GET',redirect:'follow',headers:{'user-agent':UA,accept:'text/html'},
        signal:AbortSignal.timeout(7000)});
      status=resp.status;finalUrl=resp.url;reachable=true;
      for(const k of wanted){const v=resp.headers.get(k);if(v)headers[k]=v;}
    }catch{reachable=false;}

    const findings=analyze({reachable,status,finalUrl,headers});
    return res.status(200).json({domain,authorized:true,ranAt,status,finalUrl,dns,headers,findings});
  }catch(e){
    console.error('Assessment error',e?.name);
    return fail(503,'Assessment service unavailable. Retry shortly.');
  }
}
