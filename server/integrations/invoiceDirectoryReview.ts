import {createHash} from 'node:crypto';
import type {Express,Request} from 'express';
import {and,eq,sql} from 'drizzle-orm';
import {z} from 'zod';
import {contactos,entidades} from '@shared/schema';
import {directoryIdentity,type DirectoryIdentity,type DirectoryKind,type DirectoryReceipt} from '@shared/invoiceDirectoryReview';
import {ensureAuthenticated,getUserContext} from '../authContext';
import {contactAccessWhere} from '../contactAccessSql';
import {db,pool} from '../db';

type Actor=Awaited<ReturnType<typeof getUserContext>> & {empresaId:string};
type PersonalRequest=(req:Request,action:string,body:unknown,optional:boolean,expectedScope?:string)=>Promise<{scope:string;result:any}|null>;
type Services={personalRequest:PersonalRequest;sourceIdentity:(company:string)=>Promise<string>};
const recordKind=z.enum(['entity','person']);
const localId=z.string().min(1).max(300);
const selection=z.object({kind:recordKind,localId}).strict();
const scope=z.string().regex(/^[a-f0-9]{64}$/);
const identityFields=z.object({name:z.string().max(255),email:z.string().max(255),phone:z.string().max(50),
  taxId:z.string().max(50),countryCode:z.string().max(2),address:z.string().max(1000),postalCode:z.string().max(20),
  city:z.string().max(100),website:z.string().max(500),jobTitle:z.string().max(255),entityLocalId:z.string().max(300)}).strict();
const problem=(message:string,status:number)=>Object.assign(new Error(message),{status});
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const jobKey=(kind:DirectoryKind,id:string)=>'directory-review:'+kind+':'+id;
const status=z.enum(['submitted','needs_information','approved','rejected']);
const receipt=z.object({id:localId,sourceId:localId,revision:z.number().int().positive(),status,message:z.string().default(''),entity:z.object({id:localId}).nullish(),contact:z.object({id:localId}).nullish()});

async function actorFor(req:Request):Promise<Actor>{
  const actor=await getUserContext(req);
  if(!actor.empresaId)throw problem('Empresa obrigatória.',403);
  Object.assign(req,{userContext:actor});
  return {...actor,empresaId:actor.empresaId};
}
async function record(actor:Actor,kind:DirectoryKind,id:string){
  const where=contactAccessWhere(kind,actor.empresaId,actor.userId,actor.userRole);
  const rows=kind==='entity'?await db.select().from(entidades).where(and(eq(entidades.id,id),where)):
    await db.select().from(contactos).where(and(eq(contactos.id,id),where));
  if(!rows[0])throw problem('Ficha indisponível para esta conta.',404);
  return directoryIdentity(rows[0],kind);
}
async function activeConnection(company:string){
  const result=await pool.query('SELECT base_url FROM invoice_connections WHERE empresa_id=$1 AND enabled',[company]);
  return result.rows[0]?.base_url as string|undefined;
}

async function visibleIds(actor:Actor,kind:DirectoryKind,source:string):Promise<string[]> {
  const hasDirectory=await pool.query("SELECT to_regclass('invoice_directory_sources') IS NOT NULL AS ready");
  const table=kind==='entity'?entidades:contactos;
  const allowed=contactAccessWhere(kind,actor.empresaId,actor.userId,actor.userRole);
  if(!hasDirectory.rows[0].ready)return [];
  const rows=await db.execute(sql`SELECT r.source_id FROM ${table}
    JOIN invoice_directory_records r ON r.local_id=${table.id} AND r.empresa_id=${table.empresaId}
    JOIN invoice_directory_sources s ON s.empresa_id=r.empresa_id
    WHERE ${allowed} AND r.kind=${kind} AND r.status='active' AND s.identity=${source} ORDER BY r.source_id`);
  return rows.rows.map(r=>String(r.source_id));
}
function entityData(data:DirectoryIdentity,sourceId:string){
  return {sourceId,name:data.name,taxId:data.taxId,countryCode:data.countryCode,email:data.email,phone:data.phone,
    website:data.website,address:data.address,postalCode:data.postalCode,city:data.city};
}
async function packet(actor:Actor,kind:DirectoryKind,data:DirectoryIdentity,id:string){
  if(kind==='entity')return {kind:'entity' as const,entity:entityData(data,id)};
  const parent=data.entityLocalId?await record(actor,'entity',data.entityLocalId):null;
  return {kind:'contact' as const,...(parent?{entity:entityData(parent,data.entityLocalId)}:{}),
    contact:{sourceId:id,name:data.name,email:data.email,mobile:data.phone,jobTitle:data.jobTitle}};
}

const candidate=z.object({id:localId,name:z.string(),reasons:z.array(z.string())});
const resultSchema=z.object({contract:z.literal('invoice-directory/v1'),entities:z.array(candidate),contacts:z.array(candidate)});
type Job={id:string;state:string;payload:{owner:string;baseUrl:string;scope?:string;delivery?:Delivery};result?:{receipt?:DirectoryReceipt;links?:unknown}};
type DirectoryPacket=Awaited<ReturnType<typeof packet>>;
type Delivery=DirectoryPacket & {sourceId:string;idempotencyKey:string;expectedRevision?:number};
const jobState=(job:Job|null):DirectoryReceipt|undefined=>job?.result?.receipt ?? (job?{status:'local'}:undefined);

// The local transaction has already committed. A network failure must never turn it into a failed CRM save.
export async function savedDirectoryRecord<T extends {id?:string|null} | null | undefined>(req:Request,kind:DirectoryKind,row:T){
  if(!row?.id || !req.app.locals.submitSavedDirectoryReview)return row;
  try {
    const invoiceReview=await req.app.locals.submitSavedDirectoryReview(req,kind,row.id);
    return invoiceReview?{...row,invoiceReview}:row;
  }catch{
    return {...row,invoiceReview:{status:'local',message:'Liga-te ao InvoiceStudio para enviar o pedido.'}};
  }
}

export function setupInvoiceDirectoryReview(app:Express,{personalRequest,sourceIdentity}:Services){
  async function call(req:Request,action:string,body:unknown,expectedScope?:string){
    const reply=await personalRequest(req,'directory-'+action,body,false,expectedScope);
    if(!reply)throw problem('Associa a tua conta pessoal do InvoiceStudio.',401);
    return reply;
  }
  async function preview(req:Request,actor:Actor,kind:DirectoryKind,data:DirectoryIdentity,id:string,expected?:string){
    if(!await activeConnection(actor.empresaId))return {enabled:false,items:[]};
    const source=await sourceIdentity(actor.empresaId);
    const getIds=(a:Actor)=>Promise.all([visibleIds(a,'entity',source),visibleIds(a,'person',source)]);
    const [entityIds,contactIds]=await getIds(actor);
    const input=await packet(actor,kind,data,id);
    const response=await call(req,'candidates',{...input,visibleEntityIds:entityIds,visibleContactIds:contactIds},expected);
    const result=resultSchema.parse(response.result);
    const actorNow=await actorFor(req);
    if(actorNow.userId!==actor.userId || actorNow.empresaId!==actor.empresaId || actorNow.userRole!==actor.userRole ||
      await sourceIdentity(actor.empresaId)!==source)throw problem('A tua ligação ou o teu acesso mudou. Repete a verificação.',409);
    const [nowEntities,nowContacts]=await getIds(actorNow);
    function exposed(items:z.infer<typeof candidate>[],before:string[],now:string[],label:string){
      const allowed=new Set(now),sent=new Set(before);
      return items.filter(i=>allowed.has(i.id)&&sent.has(i.id)).map(i=>({name:label+i.name,reasons:i.reasons}));
    }
    return {enabled:true,scope:response.scope,items:[...exposed(result.entities,entityIds,nowEntities,kind==='person'?'Entidade · ':''),
      ...exposed(result.contacts,contactIds,nowContacts,'')]};
  }
  async function alreadyImported(actor:Actor,kind:DirectoryKind,id:string){
    const ready=await pool.query("SELECT to_regclass('invoice_directory_sources') IS NOT NULL AND to_regclass('invoice_directory_records') IS NOT NULL AS ready");
    if(!ready.rows[0].ready)return false;
    const source=await pool.query(`SELECT s.identity FROM invoice_directory_records r
      JOIN invoice_directory_sources s ON s.empresa_id=r.empresa_id
      WHERE r.empresa_id=$1 AND r.kind=$2 AND r.local_id=$3 AND r.status='active'`,[actor.empresaId,kind,id]);
    return !!source.rows.length && source.rows[0].identity===await sourceIdentity(actor.empresaId);
  }
  async function getJob(actor:Actor,kind:DirectoryKind,id:string):Promise<Job|null>{
    const rows=await pool.query('SELECT id,state,payload,result FROM invoice_jobs WHERE empresa_id=$1 AND id=$2 AND kind=$3',
      [actor.empresaId,jobKey(kind,id),'directory-review']);
    return rows.rows[0]??null;
  }
  async function remember(actor:Actor,job:Job,sourceId:string,raw:unknown):Promise<DirectoryReceipt>{
    const value=receipt.safeParse(raw);
    if(!value.success||value.data.sourceId!==sourceId)throw problem('O InvoiceStudio não confirmou este pedido. Verifica o estado antes de repetir.',502);
    const r=value.data;
    const projected:DirectoryReceipt={status:r.status,message:r.message,revision:r.revision};
    // Technical associations live in the review receipt. They never add a VM grant or overwrite a CRM record.
    const result={receipt:projected,links:{entity:r.entity?.id,contact:r.contact?.id}};
    const updated=await pool.query(`UPDATE invoice_jobs SET state=$3,result=$4,updated_at=now() WHERE empresa_id=$1 AND id=$2
      AND COALESCE((result->'receipt'->>'revision')::int,0)<=$5 RETURNING result`,[actor.empresaId,job.id,r.status,JSON.stringify(result),r.revision]);
    if(updated.rowCount)return projected;
    const latest=await pool.query('SELECT result FROM invoice_jobs WHERE empresa_id=$1 AND id=$2',[actor.empresaId,job.id]);
    return latest.rows[0]?.result?.receipt??projected;
  }
  async function statusFor(req:Request,actor:Actor,kind:DirectoryKind,id:string){
    await record(actor,kind,id);
    const job=await getJob(actor,kind,id);
    if(!job){
      const enabled=!!await activeConnection(actor.empresaId);
      return {enabled,alreadyLinked:enabled&&await alreadyImported(actor,kind,id)};
    }
    if(job.payload.owner!==actor.userId)return {enabled:true,otherOwner:true};
    const cached=jobState(job);
    if(!job.payload.scope || !job.payload.delivery)return {enabled:true,receipt:cached};
    try{
      const data=await call(req,'requests',{sourceId:job.id},job.payload.scope);
      await record(await actorFor(req),kind,id);
      const row=z.object({items:z.array(receipt)}).parse(data.result).items.find(r=>r.sourceId===job.id);
      if(!row)return {enabled:true,receipt:cached};
      return {enabled:true,receipt:await remember(actor,job,job.id,row)};
    }catch(error){
      await record(await actorFor(req),kind,id);
      return {enabled:true,receipt:{status:cached?.status??'local',message:'Estado atual por confirmar. '+(error instanceof Error?error.message:'Ligação indisponível.')}};
    }
  }
  async function submitReview(req:Request,actor:Actor,kind:DirectoryKind,id:string,expectedScope?:string){
    const base=await activeConnection(actor.empresaId);
    if(!base)return {enabled:false};
    const data=await record(actor,kind,id);
    if(await alreadyImported(actor,kind,id))throw problem('Esta ficha já existe no InvoiceStudio.',409);
    const key=jobKey(kind,id);
    await pool.query(`INSERT INTO invoice_jobs(id,empresa_id,kind,source_id,state,payload)
      VALUES($1,$2,'directory-review',$3,'local',$4) ON CONFLICT(id) DO NOTHING`,
      [key,actor.empresaId,id,JSON.stringify({recordKind:kind,localId:id,owner:actor.userId,baseUrl:base})]);
    let job=(await getJob(actor,kind,id))!;
    if(job.payload.owner!==actor.userId)throw problem('O pedido desta ficha pertence a outro utilizador do VM.',409);
    if(job.payload.baseUrl!==base)throw problem('A origem deste pedido mudou. Confirma a ligação da empresa.',409);
    if(job.result?.receipt && job.result.receipt.status!=='needs_information')return statusFor(req,actor,kind,id);
    const checked=await preview(req,actor,kind,data,id,job.payload.scope || expectedScope);
    if(!checked.scope || (expectedScope && expectedScope!==checked.scope))throw problem('A ligação pessoal mudou. Repete a pesquisa.',409);
    const current=await packet(actor,kind,await record(actor,kind,id),id);
    const original=await packet(actor,kind,data,id);
    if(hash(current)!==hash(original))throw problem('A ficha mudou. Verifica novamente os dados.',409);
    const revision=job.result?.receipt?.revision;
    const delivery:Delivery={...current,sourceId:key,idempotencyKey:hash([key,revision??0,current]),...(revision?{expectedRevision:revision}:{})};
    // Reserve one immutable payload before networking. A lost reply replays the same request, including across tabs.
    await pool.query(`UPDATE invoice_jobs SET payload=payload || $3::jsonb,updated_at=now() WHERE empresa_id=$1 AND id=$2
      AND (payload->>'scope' IS NULL OR payload->>'scope'=$4)
      AND (payload->'delivery' IS NULL OR (state='needs_information' AND COALESCE((payload->'delivery'->>'expectedRevision')::int,0)<$5))`,
      [actor.empresaId,key,JSON.stringify({scope:checked.scope,delivery}),checked.scope,revision??0]);
    job=(await getJob(actor,kind,id))!;
    if(job.payload.scope!==checked.scope || !job.payload.delivery)throw problem('A conta ou o pedido mudou. Atualiza o estado.',409);
    let chosen=job.payload.delivery;
    // Do not accidentally send previously reserved data after a local edit unless Invoice confirms it was already received.
    if(chosen.idempotencyKey!==delivery.idempotencyKey){
      const lookup=await call(req,'requests',{sourceId:key},checked.scope);
      const known=z.object({items:z.array(receipt)}).parse(lookup.result).items.find(r=>r.sourceId===key);
      if(known && (known.status!=='needs_information' || known.revision!==revision)){
        return {enabled:true,receipt:await remember(actor,job,key,known)};
      }
      const replaced=await pool.query(`UPDATE invoice_jobs SET payload=jsonb_set(payload,'{delivery}',$3::jsonb),updated_at=now()
        WHERE empresa_id=$1 AND id=$2 AND state IN ('local','needs_information') AND payload->>'scope'=$4
        AND payload->'delivery'->>'idempotencyKey'=$5`,[actor.empresaId,key,JSON.stringify(delivery),checked.scope,chosen.idempotencyKey]);
      if(!replaced.rowCount)throw problem('O pedido mudou. Atualiza o estado.',409);
      chosen=delivery;
    }
    const reply=await call(req,'submit',chosen,checked.scope);
    await record(await actorFor(req),kind,id);
    return {enabled:true,receipt:await remember(actor,job,key,reply.result?.request),items:checked.items};
  }

  app.locals.submitSavedDirectoryReview=async(req:Request,kind:DirectoryKind,id:string)=>{
    const actor=await actorFor(req);
    if(!await activeConnection(actor.empresaId))return undefined;
    if(!req.headers.origin || new URL(req.headers.origin).host!==req.headers.host)return {status:'local'};
    try{
      const answer=await submitReview(req,actor,kind,id);
      return answer.receipt && {...answer.receipt,...('items' in answer && answer.items?.length?{matches:answer.items.map(i=>i.name)}:{})};
    }
    catch(error){return {status:'local',message:error instanceof Error && 'status' in error?error.message:'Verificação do InvoiceStudio por concluir. Abre a ficha para repetir.'};}
  };
  app.post('/api/directory-review/:action',ensureAuthenticated,async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    try{
      if(!req.headers.origin || new URL(req.headers.origin).host!==req.headers.host)throw problem('Origem não autorizada.',403);
      const actor=await actorFor(req),action=req.params.action;
      if(action==='mine'){
        z.object({}).strict().parse(req.body);
        const permitted=(kind:DirectoryKind)=>{
          const table=kind==='entity'?entidades:contactos;
          return sql`SELECT ${kind}::text AS kind, ${table.id} AS id, ${table.nome} AS name
            FROM ${table} WHERE ${contactAccessWhere(kind,actor.empresaId,actor.userId,actor.userRole)}`;
        };
        const items=await db.execute(sql`
          SELECT v.kind, v.id AS "localId", v.name, j.state AS status FROM invoice_jobs j
          JOIN (${permitted('entity')} UNION ALL ${permitted('person')}) v
            ON v.kind=j.payload->>'recordKind' AND v.id=j.source_id
          WHERE j.empresa_id=${actor.empresaId} AND j.kind='directory-review' AND j.payload->>'owner'=${actor.userId}
          ORDER BY j.updated_at DESC LIMIT 100`);
        return res.json({items:items.rows});
      }
      if(action==='candidates'){
        const input=z.union([selection,z.object({kind:recordKind,identity:identityFields}).strict()]).parse(req.body);
        const data='localId' in input?await record(actor,input.kind,input.localId):input.identity;
        const {enabled,items,scope}=await preview(req,actor,input.kind,data,'localId' in input?input.localId:'rascunho');
        if('localId' in input)await record(await actorFor(req),input.kind,input.localId);
        return res.json({enabled,items,scope});
      }
      if(action==='status'){const input=selection.parse(req.body);return res.json(await statusFor(req,actor,input.kind,input.localId));}
      if(action==='submit'){const input=selection.extend({scope}).parse(req.body);return res.json(await submitReview(req,actor,input.kind,input.localId,input.scope));}
      throw problem('Operação inexistente.',404);
    }catch(error){
      const e=error as Error & {status?:number};
      return res.status(e instanceof z.ZodError?400:e.status??503).json({message:e instanceof z.ZodError?'Dados de validação inválidos.':e.status?e.message:'A verificação do InvoiceStudio está indisponível.'});
    }
  });
}
