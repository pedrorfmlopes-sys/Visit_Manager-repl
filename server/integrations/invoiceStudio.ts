import {setupInvoiceFollowers} from './invoiceFollowers';
import {setupInvoiceProjectPortfolio} from './invoiceProjectPortfolio';
import {defaultProjectRoles,projectRoleLabel} from '../../shared/projectParticipantRoles';
import {invoiceProjectDetail,stageProjectImport} from '../invoiceProjectImport';
import {entityProjectSummaries,projectPublications, type DirectoryContact} from '../publishedProjects';
import {contactKind} from '../../shared/publishedProjects';
import crypto from 'node:crypto';
import type { Express } from 'express';
import { Router } from 'express';
import { pool } from '../db';
import { ContactAccessService } from '../contactAccessService';
import { ensureAuthenticated, getUserContext, requireAdmin } from '../authContext';
import { encryptSecret, decryptSecret } from '../secretCrypto';
import { z } from 'zod';
import { assertEmpresaModuleEnabled } from '../modules';
import {directorySnapshot,importInvoiceDirectory} from '../invoiceDirectoryImport';
import {beginContactOperation,contactMaintenanceEnabled} from '../contactMaintenance';

const importPreviews=new Map<string,{company:string;user:string;expires:number;fingerprint:string;source:string}>();
async function sourceIdentity(company:string, config?:Awaited<ReturnType<typeof connection>>) {
  config ??= await connection(company);
  const status=await remote(company,'status',undefined,config);
  const identity=z.object({connectionId:z.string().min(1),organizationId:z.string().min(1),workspaceId:z.string().min(1)}).parse(status.sourceIdentity);
  return JSON.stringify({origin:origin(config.base_url),...identity});
}
async function readDirectory(company:string) {
  const snapshot:Record<string,any[]>={entities:[],contacts:[],assignments:[]};
  for(const kind of Object.keys(snapshot)) {
    let after='';
    for(;;) {
      const page=await remote(company,'directory-export',{kind,after});
      if(!Array.isArray(page.items) || page.kind!==kind) throw error('Resposta de contactos inválida.',502);
      snapshot[kind].push(...page.items);
      if(snapshot[kind].length>100000) throw error('O diretório excede o limite de importação.',413);
      if(page.next===null) break;
      if(typeof page.next!=='string' || page.next<=after) throw error('Paginação de contactos inválida.',502);
      after=page.next;
    }
  }
  return directorySnapshot.parse(snapshot);
}
const directoryFingerprint=(value:unknown)=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

const query = async (sql: string, args: any[] = []) => (await pool.query(sql, args)).rows as any[];
const error = (message: string, status = 400) => Object.assign(new Error(message), { status });
function origin(value: string, publicOnly = false) {
  const u = new URL(value);
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/') throw error('Usa apenas o endereço base da aplicação.');
  const allowed = (process.env.INVOICE_ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  if (!publicOnly && !allowed.includes(u.origin)) throw error('O endereço não está autorizado em INVOICE_ALLOWED_ORIGINS.');
  if (u.protocol !== 'https:' && !(process.env.INTEGRATION_LAB === 'true' && u.protocol === 'http:')) throw error('A ligação exige HTTPS.');
  return u.origin;
}
async function connection(company: string) {
  const c = (await query('SELECT * FROM invoice_connections WHERE empresa_id=$1', [company]))[0];
  if (!c?.enabled) throw error('Integração InvoiceStudio desativada.', 409);
  return c;
}
async function remote(company: string, path: string, body?: any, configured?: Awaited<ReturnType<typeof connection>>, accountToken?:string) {
  const c = configured ?? await connection(company);
  const response = await fetch(origin(c.base_url) + '/integrations/visit-manager/v1/' + path, {
    method: body ? 'POST':'GET', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+decryptSecret(c.token_encrypted),'X-Visit-Company':company,'Content-Type':'application/json',...(accountToken?{'X-Visit-Account':accountToken}:{})},
    body:body ? JSON.stringify(body):undefined,
  });
  const data = await response.json();
  if (!response.ok) throw error(String(data.error || 'Pedido recusado pelo InvoiceStudio'), response.status);
  return data;
}
const running = new Set<string>();
export async function deliverInvoiceJob(company: string, id: string) {
  if(contactMaintenanceEnabled())throw error('VisitManager em manutenção.',503);
  if (running.has(company)) throw error('Existe uma sincronização em curso.', 409);
  const complete=beginContactOperation();
  running.add(company);
  try {
    const config=await connection(company);
    const j = (await query('SELECT * FROM invoice_jobs WHERE empresa_id=$1 AND id=$2', [company,id]))[0];
    if (!j) throw error('Operação não encontrada.',404);
    if (j.state === 'done') return j.result;
    if (j.state === 'cancelled') throw error('Este envio foi cancelado.',409);
    await query("UPDATE invoice_jobs SET state='sending',attempts=attempts+1,updated_at=now() WHERE id=$1",[id]);
    try {
      if(j.kind==='project' && j.payload.data?.remoteId){
        const [link]=await query("SELECT snapshot->>'importSource' AS source FROM invoice_project_links WHERE empresa_id=$1 AND project_id=$2 AND snapshot->>'pendingImportJob'=$3",[company,j.source_id,j.id]);
        if(link?.source && link.source!==await sourceIdentity(company,config))throw error('A origem do projeto mudou. Revê a ligação antes de repetir o envio.',409);
      }
      const result = await remote(company,'events',j.payload,config);
      if(j.kind==='project') await query(`INSERT INTO invoice_project_links(empresa_id,project_id,remote_id,snapshot) VALUES($1,$2,$3,$4)
        ON CONFLICT(empresa_id,project_id) DO UPDATE SET remote_id=excluded.remote_id,snapshot=(CASE WHEN invoice_project_links.snapshot->>'pendingImportJob'=$5 THEN invoice_project_links.snapshot-'pendingImportJob'
        ELSE invoice_project_links.snapshot END) || excluded.snapshot,synced_at=now()`,[company,j.source_id,result.project.id,JSON.stringify(result.project),j.id]);
      await query("UPDATE invoice_jobs SET state='done',result=$2,error=NULL,updated_at=now() WHERE id=$1",[id,JSON.stringify(result)]);
      return result;
    } catch(e:any) {
      const state = e.status===409 ? 'conflict' : e.status && e.status < 500 ? 'rejected':'pending';
      await query('UPDATE invoice_jobs SET state=$2,error=$3,updated_at=now() WHERE id=$1',[id,state,e.status ? e.message : 'Ligação indisponível. Podes repetir o envio.']);
      throw error(e.status ? e.message : 'Ligação indisponível. O envio ficou guardado.',e.status || 503);
    }
  } finally { running.delete(company);complete(); }
}
async function enqueue(company:string, kind:string, sourceId:string, data:any) {
  const id = crypto.randomUUID();
  await query('INSERT INTO invoice_jobs(id,empresa_id,kind,source_id,payload) VALUES($1,$2,$3,$4,$5)',[id,company,kind,sourceId,JSON.stringify({version:1,id,kind,data})]);
  return {id,state:'pending'};
}
const projectInput = z.object({name:z.string().trim().min(1).max(300), reference:z.string().max(200).default(''),address:z.string().max(1000).default(''),description:z.string().max(10000).default(''),status:z.enum(['active','completed','archived']).default('active'),participants:z.array(z.object({entityId:z.string(),name:z.string().max(300),role:z.string().trim().min(1).max(100)})).max(100).default([])});
export function setupInvoiceStudio(app:Express) {
  const followers=setupInvoiceFollowers(app,{query,connection,sourceIdentity,remote,origin});
  setupInvoiceProjectPortfolio(app,{query,connection,sourceIdentity,remote,origin,followers});
  // Contact-scoped reads are separate from the administrator integration routes.
  // Caller-supplied source identities/contact IDs are never forwarded to Clean.
  if(process.env.CONTACT_ACCESS_V2==='true') app.get(['/api/contact-access/invoice-projects','/api/contact-access/entity-projects'],ensureAuthenticated,async(req:any,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    try {
      const indexOnly=req.path.endsWith('/entity-projects');
      const context=req.userContext,company=context.empresaId;
      if(!company)throw error('Empresa obrigatória.',403);
      const stored=(await query('SELECT identity FROM invoice_directory_sources WHERE empresa_id=$1',[company]))[0];
      const config=await connection(company);
      if(!stored || stored.identity!==await sourceIdentity(company,config))throw error('Importa primeiro os contactos desta origem.',409);
      const access=new ContactAccessService(pool);
      const allowedContacts=async():Promise<DirectoryContact[]>=>{
        const [entities,people,mappings]=await Promise.all([
          access.list(context.userId,'entity'), access.list(context.userId,'person'),
          query("SELECT kind,source_id,local_id FROM invoice_directory_records WHERE empresa_id=$1 AND status='active'",[company]),
        ]);
        const names=new Map([...entities.map(r=>['entity:'+r.id,r.name] as const),...people.map(r=>['person:'+r.id,r.name] as const)]);
        return mappings.flatMap(m=>{
          const name=names.get(m.kind+':'+m.local_id);
          return name===undefined ? [] : [{kind:m.kind,sourceId:m.source_id,localId:m.local_id,name}];
        });
      };
      const scope=z.object({projectId:z.string().min(1).max(300).optional(),kind:contactKind.optional(),localId:z.string().min(1).max(300).optional()})
        .refine(s=>Boolean(s.kind)===Boolean(s.localId)).parse(req.query);
      if(indexOnly && (scope.kind!=='entity' || !scope.localId || scope.projectId || req.query.download))throw error('Escolhe uma entidade.',400);
      const selected=await allowedContacts();
      if(scope.localId && !selected.some(c=>c.kind===scope.kind && c.localId===scope.localId)){
        if(indexOnly)throw error('Não foi possível verificar os projetos desta entidade. Confirma o acesso e a importação dos contactos.',404);
        return res.json({items:[]});
      }
      const body:any={contacts:selected.map(c=>({kind:c.kind,id:c.sourceId})),projectId:scope.projectId};
      if(req.query.download){body.download=z.string().max(300).parse(req.query.download);body.objectType=z.enum(['document','attachment']).parse(req.query.objectType);}
      if(!selected.length) {
        if(body.download)throw error('Documento indisponível.',404);
        return res.json({items:[]});
      }
      const entity=indexOnly ? selected.filter(c=>c.kind==='entity' && c.localId===scope.localId) : [];
      if(indexOnly && entity.length!==1)throw error('Entidade indisponível.',404);
      const index=indexOnly ? await remote(company,'entity-projects',{entityId:entity[0].sourceId},config) : null;
      const followed=indexOnly ? await followers.readProjects(req) : [];
      const result=await remote(company,'contact-projects',body,config).catch(e=>{
        if(e.status===403 || e.status===404)throw error('Conteúdo indisponível.',404);
        throw error('Não foi possível consultar os conteúdos partilhados.',502);
      });
      // Recheck after network I/O, including role/active state, before releasing bytes.
      const [freshAllowed,actor,current,source]=await Promise.all([allowedContacts(),getUserContext(req),connection(company),
        query('SELECT identity FROM invoice_directory_sources WHERE empresa_id=$1',[company])]);
      const currentMappings=new Map(freshAllowed.map(c=>[c.kind+':'+c.sourceId,c]));
      if(actor.userId!==context.userId || actor.empresaId!==company || actor.userRole!==context.userRole || current.base_url!==config.base_url ||
         current.token_encrypted!==config.token_encrypted || source[0]?.identity!==stored.identity ||
         selected.some(c=>currentMappings.get(c.kind+':'+c.sourceId)?.localId!==c.localId)) {
        throw error('As permissões mudaram. Atualiza a página.',409);
      }
      if(body.download) {
        const file=z.object({base64:z.string().max(28*1024*1024),mediaType:z.string(),originalName:z.string()}).parse(result);
        if(!['application/pdf','image/png','image/jpeg'].includes(file.mediaType))throw error('Formato indisponível.',415);
        res.setHeader('Content-Type',file.mediaType);res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.originalName));
        res.setHeader('X-Content-Type-Options','nosniff');return res.send(Buffer.from(file.base64,'base64'));
      }
      const confirmed=selected.map(c=>currentMappings.get(c.kind+':'+c.sourceId)!);
      if(indexOnly)return res.json({items:entityProjectSummaries(index,
        new Set(projectPublications(result,confirmed,{}).map(p=>p.id)),new Set(followed.map(p=>p.id)))});
      res.json({items:projectPublications(result,confirmed,scope)});
    }catch(e:any){res.status(e instanceof z.ZodError ? 400 : e.status || 500).json({message:e.status?e.message:'Não foi possível consultar os projetos.'});}
  });
  const router = Router();
  router.use(requireAdmin);
  router.use((req:any,res,next)=>{if(!req.userContext?.empresaId)return res.status(403).json({message:'Empresa obrigatória.'});next();});
  const route = (method:'get'|'post'|'put',path:string,fn:(req:any,company:string)=>Promise<any>)=>router[method](path,async(req:any,res)=>{try{res.json(await fn(req,req.userContext.empresaId));}catch(e:any){res.status(e instanceof z.ZodError ? 400 : e.status || 500).json({message:e instanceof z.ZodError ? 'Dados inválidos.' : e.status ? e.message:'Não foi possível concluir a operação.'});}});
  route('get','/settings',async(_req,c)=>{
    const row=(await query('SELECT enabled,base_url,public_url,auto_sync,token_encrypted FROM invoice_connections WHERE empresa_id=$1',[c]))[0];
    return {companyId:c,enabled:row?.enabled || false,baseUrl:row?.base_url || '',publicUrl:row?.public_url || '',autoSync:row?.auto_sync || false,hasToken:!!row?.token_encrypted,contactAccessAvailable:process.env.CONTACT_ACCESS_V2==='true'};
  });
  route('put','/settings',async(req,c)=>{
    const body=z.object({enabled:z.boolean(),baseUrl:z.string(),publicUrl:z.string(),token:z.string().max(256).optional(),autoSync:z.boolean().default(false)}).parse(req.body);
    const old=(await query('SELECT * FROM invoice_connections WHERE empresa_id=$1',[c]))[0];
    const baseUrl=body.baseUrl ? origin(body.baseUrl):'';
    const publicUrl=body.publicUrl ? origin(body.publicUrl,true):'';
    const token=body.token ? encryptSecret(body.token):old?.token_encrypted || '';
    if(body.enabled && (!baseUrl || !token))throw error('Configura o endereço e a chave antes de ativar.');
    if(old?.base_url && baseUrl!==old.base_url && !body.token)throw error('Uma alteração de servidor exige uma nova chave.');
    await query(`INSERT INTO invoice_connections(empresa_id,enabled,base_url,public_url,token_encrypted,auto_sync) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(empresa_id) DO UPDATE SET enabled=excluded.enabled,base_url=excluded.base_url,public_url=excluded.public_url,token_encrypted=excluded.token_encrypted,auto_sync=excluded.auto_sync,updated_at=now()`,[c,body.enabled,baseUrl,publicUrl,token,body.autoSync]);return {ok:true};
  });
  route('get','/project-roles',async(_req,c)=>({items:await projectRoles(c)}));
  route('post','/test',async(_req,c)=>remote(c,'status'));
  route('post','/directory-import/preview',async(req,c)=>{
    if(process.env.CONTACT_ACCESS_V2!=='true')throw error('Importação ainda indisponível.',404);
    importPreviews.forEach((value,key)=>{if(value.expires<Date.now())importPreviews.delete(key);});
    const source=await sourceIdentity(c),data=await readDirectory(c),previewId=crypto.randomUUID();
    importPreviews.set(previewId,{company:c,user:req.userContext.userId,expires:Date.now()+15*60000,fingerprint:directoryFingerprint(data),source});
    return {previewId,entities:data.entities.length,contacts:data.contacts.length,assignments:data.assignments.length};
  });
  route('post','/directory-import/apply',async(req,c)=>{
    if(process.env.CONTACT_ACCESS_V2!=='true')throw error('Importação ainda indisponível.',404);
    const id=z.guid().parse(req.body.previewId),preview=importPreviews.get(id);
    if(!preview || preview.company!==c || preview.user!==req.userContext.userId || preview.expires<Date.now())throw error('Volta a preparar a importação.',409);
    importPreviews.delete(id);
    const source=await sourceIdentity(c);
    if(source!==preview.source)throw error('A origem mudou. Revê uma nova importação.',409);
    const data=await readDirectory(c);
    if(directoryFingerprint(data)!==preview.fingerprint)throw error('Os contactos no InvoiceStudio mudaram. Revê uma nova pré-visualização.',409);
    return importInvoiceDirectory(pool,c,data,source);
  });
  route('get','/jobs',async(_req,c)=>({items:await query('SELECT id,kind,source_id,state,attempts,error,created_at FROM invoice_jobs WHERE empresa_id=$1 ORDER BY created_at DESC LIMIT 100',[c])}));
  route('post','/jobs/:id/retry',async(req,c)=>deliverInvoiceJob(c,req.params.id));
  route('post','/jobs/:id/cancel',async(req,c)=>{
    const rows=await query("UPDATE invoice_jobs SET state='cancelled',updated_at=now() WHERE empresa_id=$1 AND id=$2 AND state IN ('pending','conflict','rejected') RETURNING id",[c,req.params.id]);
    if(!rows.length)throw error('O envio não pode ser cancelado neste estado.',409);return {ok:true};
  });
  route('get','/projects',async(_req,c)=>({items:await query(`SELECT p.*,l.remote_id,l.snapshot,l.synced_at FROM commercial_projects p LEFT JOIN invoice_project_links l ON l.empresa_id=p.empresa_id AND l.project_id=p.id WHERE p.empresa_id=$1 ORDER BY p.updated_at DESC`,[c])}));
  route('post','/projects',async(req,c)=>{
    const b=projectInput.parse(req.body);await validateParticipants(c,b.participants);
    const id=crypto.randomUUID();await query('INSERT INTO commercial_projects(id,empresa_id,name,reference,address,description,status,participants) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,c,b.name,b.reference,b.address,b.description,b.status,JSON.stringify(b.participants)]);return {id,...b};
  });
  route('put','/projects/:id',async(req,c)=>{
    const b=projectInput.parse(req.body);await validateParticipants(c,b.participants,(await project(c,req.params.id)).participants);
    const rows=await query('UPDATE commercial_projects SET name=$3,reference=$4,address=$5,description=$6,status=$7,participants=$8,updated_at=now() WHERE empresa_id=$1 AND id=$2 RETURNING id',[c,req.params.id,b.name,b.reference,b.address,b.description,b.status,JSON.stringify(b.participants)]);if(!rows.length)throw error('Projeto não encontrado.',404);return {ok:true};
  });
  route('get','/options',async(_req,c)=>({entities:await query('SELECT id,nome FROM entidades WHERE empresa_id=$1 ORDER BY nome',[c]),leads:await query('SELECT id,titulo FROM leads WHERE empresa_id=$1 ORDER BY titulo',[c]),visits:await query('SELECT id,notas AS objetivo FROM visitas WHERE empresa_id=$1 ORDER BY created_at DESC LIMIT 300',[c]),tasks:await query('SELECT id,titulo FROM tarefas WHERE empresa_id=$1 ORDER BY created_at DESC LIMIT 300',[c])}));
  route('get','/projects/:id/links',async(req,c)=>({items:await query('SELECT object_type,object_id FROM commercial_project_links WHERE empresa_id=$1 AND project_id=$2',[c,req.params.id])}));
  route('post','/projects/:id/links',async(req,c)=>{
    await project(c,req.params.id);
    const b=z.object({type:z.enum(['lead','visit','task']),id:z.string()}).parse(req.body);
    if(b.type==='lead')await assertEmpresaModuleEnabled(c,'leads').catch(()=>{throw error('Módulo oportunidades desativado.',403);});
    const table={lead:'leads',visit:'visitas',task:'tarefas'}[b.type];
    if(!(await query(`SELECT id FROM ${table} WHERE empresa_id=$1 AND id=$2`,[c,b.id])).length)throw error('Registo não encontrado.',404);
    await query('INSERT INTO commercial_project_links(empresa_id,project_id,object_type,object_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[c,req.params.id,b.type,b.id]);return {ok:true};
  });
  route('post','/directory',async(req,c)=>{
    const ids=z.array(z.string()).min(1).max(100).parse(req.body.entityIds);
    const entidades=await query('SELECT id,nome,nif,country_code AS "countryCode",tipo_entidade AS "tipoEntidade",email,telefone,website,notas FROM entidades WHERE empresa_id=$1 AND id=ANY($2::varchar[])',[c,ids]);
    if(entidades.length!==new Set(ids).size)throw error('Entidades fora da empresa.',403);
    const contactos=await query('SELECT id,entidade_id AS "entidadeId",nome,email,telemovel,funcao FROM contactos WHERE empresa_id=$1 AND entidade_id=ANY($2::varchar[])',[c,ids]);
    return enqueue(c,'directory',ids.join(','),{entidades,contactos});
  });
  route('post','/projects/:id/send',async(req,c)=>{
    const p=await project(c,req.params.id);return enqueue(c,'project',p.id,{id:p.id,name:p.name,reference:p.reference,address:p.address,description:p.description,participants:p.participants,remoteId:z.string().max(200).optional().parse(req.body.remoteId)});
  });
  route('get','/remote-projects',async(_req,c)=>remote(c,'projects'));
  route('post','/remote-projects/import',async(req,c)=>{
    const id=z.string().min(1).max(300).parse(req.body.id);
    const config=await connection(c);
    let response;
    try {
      response=await remote(c,'project-details',{projectId:id},config);
    } catch (e:any) {
      if(e.status!==404 || e.message!=='Operação não encontrada.')throw e;
      const [list,status]=await Promise.all([remote(c,'projects',undefined,config),remote(c,'status',undefined,config)]);
      const project=list.items.find((p:{id:string})=>p.id===id);
      if(!project)throw error('Projeto não encontrado.',404);
      response={project,sourceIdentity:status.sourceIdentity,participants:null,legacyHeaderOnly:true};
    }
    const detail=invoiceProjectDetail.parse(response);
    if(detail.project.id!==id)throw error('O InvoiceStudio devolveu um projeto diferente.',502);
    const imported=await stageProjectImport(pool,c,origin(config.base_url),detail,process.env.CONTACT_ACCESS_V2==='true');
    if(imported.jobId)await deliverInvoiceJob(c,imported.jobId);
    return project(c,imported.id);
  });
  route('post','/projects/:id/request',async(req,c)=>{
    await assertEmpresaModuleEnabled(c,'leads').catch(()=>{throw error('Módulo oportunidades desativado.',403);});
    await project(c,req.params.id);const b=z.object({leadId:z.string(),context:z.string().max(10000).default('')}).parse(req.body);
    const lead=(await query('SELECT titulo,descricao FROM leads WHERE empresa_id=$1 AND id=$2',[c,b.leadId]))[0];if(!lead)throw error('Oportunidade não encontrada.',404);
    if(!(await query("SELECT 1 FROM commercial_project_links WHERE empresa_id=$1 AND project_id=$2 AND object_type='lead' AND object_id=$3",[c,req.params.id,b.leadId])).length)throw error('Associa primeiro a oportunidade ao projeto.');
    return enqueue(c,'proposal-request',b.leadId,{id:b.leadId,projectId:req.params.id,title:lead.titulo,context:b.context || lead.descricao || ''});
  });
  route('get','/proposals',async(_req,c)=>remote(c,'requests'));
  app.use('/api/integrations/invoice-studio',router);
  let working=false;
  const timer=setInterval(async()=>{
    if(working || contactMaintenanceEnabled())return;working=true;
    const complete=beginContactOperation();
    try{
      await query("UPDATE invoice_jobs SET state='pending',error='Envio interrompido; aguarda nova tentativa.' WHERE state='sending' AND updated_at<now()-interval '5 minutes'");
      const jobs=await query(`SELECT j.id,j.empresa_id FROM invoice_jobs j JOIN invoice_connections c ON c.empresa_id=j.empresa_id WHERE c.enabled AND c.auto_sync AND j.state='pending' AND j.attempts<5 AND j.updated_at < now()-interval '1 minute' ORDER BY j.created_at LIMIT 10`);
      for(const j of jobs)await deliverInvoiceJob(j.empresa_id,j.id).catch(()=>{});
    }catch{}finally{working=false;complete();}
  },60000);timer.unref();
}
async function project(company:string,id:string){const row=(await query('SELECT * FROM commercial_projects WHERE empresa_id=$1 AND id=$2',[company,id]))[0];if(!row)throw error('Projeto não encontrado.',404);return row;}
async function projectRoles(company:string) {
  const enabled=(await query('SELECT enabled FROM invoice_connections WHERE empresa_id=$1',[company]))[0]?.enabled;
  if(enabled){
    try{
      const status=await remote(company,'status');
      const roles=z.array(z.string().trim().min(1).max(100)).min(1).safeParse(status.projectRoles);
      if(roles.success)return roles.data;
    }catch{ /* Local project editing remains available when the connection is offline. */ }
  }
  return defaultProjectRoles;
}

type LocalParticipant = {entityId:string; role:string};
async function validateParticipants(company:string,items:LocalParticipant[],previous:LocalParticipant[] = []){
  if(!items.length)return;
  const ids=Array.from(new Set(items.map(item=>item.entityId)));
  const entities=await query('SELECT id FROM entidades WHERE empresa_id=$1 AND id=ANY($2::varchar[])',[company,ids]);
  if(entities.length!==ids.length)throw error('Participante fora da empresa.',403);
  const added=items.filter(item=>!previous.some(old=>old.entityId===item.entityId && old.role===item.role));
  if(added.length){
    const roles=await projectRoles(company);
    if(added.some(item=>!roles.includes(projectRoleLabel(item.role))))throw error('Papel de interveniente inválido.');
  }
}
