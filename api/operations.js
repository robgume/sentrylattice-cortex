import {get} from '@vercel/blob';
import {inspect} from '../lib/monitor.js';
async function last(){
 try{
  const f=await get('operations/latest.json',{access:'private',useCache:false});
  if(!f)return {state:'pending'};
  if(f.statusCode!==200)throw Error();
  const {ok,checkedAt}=await new Response(f.stream).json();
  return {state:Date.now()-Date.parse(checkedAt)>27*3600000?'late':'recorded',ok,checkedAt};
 }catch{return {state:'unavailable'}}
}
export default async function handler(req,res){
 if(req.method!=='GET')return res.status(405).end();
 const [live,daily]=await Promise.all([inspect(),last()]);
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=60');
 return res.status(200).json({...live,daily});
}
