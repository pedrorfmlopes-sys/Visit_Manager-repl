import type {Express} from 'express';
import {z} from 'zod';
import {ensureAuthenticated,getUserContext} from '../authContext';
import {ContactAccessService} from '../contactAccessService';
import {pool} from '../db';
import {projectPublications,projectPortfolioSummaries,type DirectoryContact} from '../publishedProjects';

type Services={
 query:(sql:string,args?:any[])=>Promise<any[]>;
 connection:(company:string)=>Promise<any>;
 sourceIdentity:(company:string,config?:any)=>Promise<string>;
 remote:(company:string,path:string,body?:any,config?:any)=>Promise<any>;
 origin:(url:string)=>string;
 followers:{readProjects:(req:any)=>Promise<any[]>};
};
export function setupInvoiceProjectPortfolio(app:Express,services:Services){

 const {query,connection,sourceIdentity,remote,origin,followers}=services;
 const fail=(message:string,status=409)=>Object.assign(Error(message),{status});
 async function readPortfolio(req:any) {
   const context=req.userContext,company=context.empresaId;
   if(!company)throw fail('Empresa obrigatória.',403);
   const config=await connection(company),source=await sourceIdentity(company,config);
   const stored=(await query('SELECT identity FROM invoice_directory_sources WHERE empresa_id=$1',[company]))[0]?.identity;
   const directoryReady=stored===source;
   const access=new ContactAccessService(pool);
   const allowedContacts=async():Promise<DirectoryContact[]>=>{
    if(!directoryReady)return [];
    const [entities,people,mappings]=await Promise.all([
     access.list(context.userId,'entity'),access.list(context.userId,'person'),
     query("SELECT kind,source_id,local_id FROM invoice_directory_records WHERE empresa_id=$1 AND status='active'",[company]),
    ]);
    const names=new Map([...entities.map(r=>['entity:'+r.id,r.name] as const),...people.map(r=>['person:'+r.id,r.name] as const)]);
    return mappings.flatMap(m=>{
     const name=names.get(m.kind+':'+m.local_id);
     return name===undefined?[]:[{kind:m.kind,sourceId:m.source_id,localId:m.local_id,name}];
    });
   };
   const selected=await allowedContacts();
   const [index,shared]=await Promise.all([
    remote(company,'entity-projects',context.userRole==='admin'?{all:true}:{entityIds:selected.filter(c=>c.kind==='entity').map(c=>c.sourceId)},config),
    selected.length?remote(company,'contact-projects',{contacts:selected.map(c=>({kind:c.kind,id:c.sourceId}))},config):Promise.resolve({items:[]}),
   ]);
   // Read the revocable personal scope after discovery, before returning its names.
   const followed=await followers.readProjects(req);
   const [freshAllowed,actor,current,freshSource]=await Promise.all([
    allowedContacts(),getUserContext(req),connection(company),
    query('SELECT identity FROM invoice_directory_sources WHERE empresa_id=$1',[company]),
   ]);
   const currentMappings=new Map(freshAllowed.map(c=>[c.kind+':'+c.sourceId,c]));
   if(actor.userId!==context.userId||actor.empresaId!==company||actor.userRole!==context.userRole||
    current.base_url!==config.base_url||current.token_encrypted!==config.token_encrypted||freshSource[0]?.identity!==stored||
    selected.some(c=>currentMappings.get(c.kind+':'+c.sourceId)?.localId!==c.localId))
    throw fail('As permissões mudaram. Atualiza a lista de projetos.');
   const permitted=projectPublications(shared,freshAllowed,{});
   return {items:projectPortfolioSummaries(index,new Set(permitted.map(p=>p.id)),followed),
    isAdmin:actor.userRole==='admin',directoryReady,
    invoiceUrl:actor.userRole==='admin'?origin(config.public_url||config.base_url):undefined};
 }
 if(process.env.CONTACT_ACCESS_V2==='true')app.get('/api/contact-access/project-cards',ensureAuthenticated,async(req:any,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  try {
   z.object({}).strict().parse(req.query);
   res.json(await readPortfolio(req));
  }catch(e:any){res.status(e instanceof z.ZodError?400:e.status||500).json({message:e instanceof z.ZodError?'Consulta de projetos inválida.':e.status?e.message:'Não foi possível consultar os projetos.'});}
 });
 return readPortfolio;
}
