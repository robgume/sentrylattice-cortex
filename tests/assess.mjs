import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
  expectedToken, normalizeDomain, cleanTxt, txtHasToken,
  isPrivateIp, analyze, sortFindings, SEVERITY_ORDER
} from '../api/assess.js';

// ── expectedToken: deterministic, correct shape ──────────────────────────────
const t=expectedToken('example.com');
const want='sentrylattice-site-verification='+createHash('sha256').update('sentrylattice:example.com').digest('hex').slice(0,24);
assert.equal(t,want,'token matches sha256 spec');
assert.match(t,/^sentrylattice-site-verification=[0-9a-f]{24}$/,'token shape');
assert.equal(expectedToken('example.com'),expectedToken('example.com'),'deterministic');
assert.notEqual(expectedToken('a.com'),expectedToken('b.com'),'domain-specific');

// ── normalizeDomain: strips scheme/path/port, validates FQDN, rejects junk ────
assert.equal(normalizeDomain('https://Example.com/path?x=1'),'example.com');
assert.equal(normalizeDomain('http://sub.example.co.uk:8443/'),'sub.example.co.uk');
assert.equal(normalizeDomain('user@mail.example.com'),'mail.example.com');
assert.equal(normalizeDomain('example.com.'),'example.com');
for(const bad of ['localhost','127.0.0.1','::1','not a domain','just',''
  ,'foo.localhost','a.test','http://10.0.0.1/',null,42]){
  assert.equal(normalizeDomain(bad),'', 'rejects '+String(bad));
}

// ── cleanTxt / txtHasToken: unquotes DoH TXT and joins chunks ─────────────────
assert.equal(cleanTxt('"'+t+'"'),t);
assert.equal(cleanTxt('\\"'+t+'\\"'),t);
assert.ok(txtHasToken(['"'+t+'"'],t));
assert.ok(txtHasToken(['"v=spf1 -all"','"'+t+'"'],t),'finds among many records');
assert.ok(!txtHasToken(['"v=spf1 -all"'],t),'absent token not matched');

// ── isPrivateIp: SSRF guard ──────────────────────────────────────────────────
for(const ip of ['10.1.2.3','127.0.0.1','192.168.0.1','172.16.5.4','169.254.1.1',
  '100.64.0.1','0.0.0.0','::1','fc00::1','fe80::1'])
  assert.ok(isPrivateIp(ip),'private: '+ip);
for(const ip of ['8.8.8.8','1.1.1.1','203.0.113.9','2606:4700:4700::1111'])
  assert.ok(!isPrivateIp(ip),'public: '+ip);

// ── analyze: unreachable short-circuits to a single high finding ─────────────
let f=analyze({reachable:false});
assert.equal(f.length,1);assert.equal(f[0].severity,'high');

// Fully hardened site → one 'good' finding, no high/medium/low.
f=analyze({reachable:true,status:200,finalUrl:'https://x.com/',headers:{
  'strict-transport-security':'max-age=63072000',
  'content-security-policy':"default-src 'self'; frame-ancestors 'none'",
  'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
  'permissions-policy':'geolocation=()'}});
assert.ok(f.some(x=>x.severity==='good'));
assert.ok(!f.some(x=>['high','medium','low'].includes(x.severity)),'no gaps on hardened site');

// Bare site → HSTS + CSP high, clickjacking medium, three lows, no good.
f=analyze({reachable:true,status:200,finalUrl:'https://x.com/',headers:{}});
const titles=f.map(x=>x.title);
assert.ok(titles.includes('Missing HSTS'));
assert.ok(titles.includes('Missing Content-Security-Policy'));
assert.ok(titles.includes('No clickjacking protection'));
assert.ok(!f.some(x=>x.severity==='good'),'no good when gaps exist');

// CSP frame-ancestors satisfies clickjacking even without X-Frame-Options.
f=analyze({reachable:true,status:200,finalUrl:'https://x.com/',headers:{'content-security-policy':"frame-ancestors 'self'"}});
assert.ok(!f.some(x=>x.title==='No clickjacking protection'),'frame-ancestors counts');

// HTTPS downgrade and banner disclosure.
f=analyze({reachable:true,status:200,finalUrl:'http://x.com/',headers:{'server':'nginx/1.2.3','x-powered-by':'PHP/8'}});
assert.ok(f.some(x=>x.title==='Not enforcing HTTPS'&&x.severity==='high'));
assert.ok(f.some(x=>x.title==='Server banner disclosed'&&x.severity==='info'));
assert.ok(f.some(x=>x.title==='Technology disclosed'));

// ── sortFindings: severity order high→good ───────────────────────────────────
const sorted=sortFindings([{severity:'good'},{severity:'high'},{severity:'low'},{severity:'info'},{severity:'medium'}]);
assert.deepEqual(sorted.map(x=>x.severity),SEVERITY_ORDER);

console.log('PASS token, normalize, txt gate, ssrf guard, header analysis, severity sort');
