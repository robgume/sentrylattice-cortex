const pages=[
 ['CORTEX beta','https://beta.sentrylattice.com/','CORTEX'],
 ['Main site','https://sentrylattice.com/','APEX'],
 ['Client preview','https://sentrylattice.com/client/','APEX'],
 ['ARTEX demo','https://sentrylattice.com/artex-demo/?scenario=web','ARTEX']
];
export default async function handler(req,res){
 if(req.method!=='GET') return res.status(405).end();
 const checkedAt=new Date().toISOString();
 const results=await Promise.all(pages.map(async ([name,url,marker])=>{
   const start=Date.now();
   let status=0,ok=false;
   try{
     const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(6000)});
     status=response.status;
     ok=status===200 && (await response.text()).includes(marker);
   }catch{}
   return {name,url,status,ok,ms:Date.now()-start};
 }));
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=15');
 return res.status(200).json({checkedAt,results});
}