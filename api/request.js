import {put} from '@vercel/blob';
import {createHmac,randomUUID} from 'node:crypto';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const fail=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST') return fail(405,'POST required');
  if(!['https://beta.sentrylattice.com','https://sentrylattice.com'].includes(req.headers.origin))return fail(403,'Use SentryLattice');
  if(req.headers['content-type']?.split(';')[0]!=='application/json') return fail(415,'Expected JSON');
  if(Number(req.headers['content-length'])>8192) return fail(413,'Request too large');
  const data={};
  for(const [key,max] of Object.entries({name:100,email:254,org:160,msg:1000})){
    const value=req.body?.[key]??'';
    if(typeof value!=='string'||value.length>max) return fail(400,'Check the form fields');
    data[key]=value.trim();
  }
  if(!data.name||!/^\S+@[^@\s]+\.[^@\s]+$/.test(data.email)||data.email.split('@').length!==2)
    return fail(400,'Enter a name and valid work email');
  const token=process.env.BLOB_READ_WRITE_TOKEN;
  if(!token) return fail(503,'Storage unavailable');
  const ip=req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown';
  const bucket=Math.floor(Date.now()/60000);
  const key=createHmac('sha256',token).update(bucket+'|'+ip).digest('hex');
  const id=randomUUID();
  try {
    await put('requests/'+bucket+'-'+key+'.json',JSON.stringify({...data,id,received:new Date().toISOString()}),
      {access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:false});
    return res.status(201).json({id});
  } catch(e) {
    if(/already exists/i.test(e.message)) return fail(429,'Please wait one minute before submitting again.');
    return fail(503,'Could not save your request. Try again later.');
  }
}