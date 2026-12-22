import {put} from '@vercel/blob';
import {inspect} from '../lib/monitor.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||!process.env.CRON_SECRET||req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)return res.status(401).end();
 const report=await inspect();
 const opts={access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json'};
 const slot=Math.floor(Date.parse(report.checkedAt)/86400000)%14;
 await Promise.all(['latest','day-'+slot].map(name=>put('operations/'+name+'.json',JSON.stringify(report),opts)));
 if(!report.ok)console.error('Production policy check failed',JSON.stringify(report));
 return res.status(report.ok?200:503).json({ok:report.ok});
}
