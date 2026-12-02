import {createHash} from 'node:crypto';
import type {Express} from 'express';
import {z} from 'zod';
import {ensureAuthenticated,getUserContext} from '../authContext';
import {encryptSecret,decryptSecret} from '../secretCrypto';
const fileSchema=z.object({id:z.string(),type:z.enum(['proposal','document','attachment']),title:z.string(),status:z.string(),downloadable:z.boolean()});
const feed=z.object({items:z.array(z.object({id:z.string(),name:z.string(),status:z.string(),phase:z.string().optional(),followingScope:z.string(),participants:z.array(z.object({id:z.string(),name:z.string(),role:z.string()})),objects:z.array(fileSchema)})),message:z.string().optional()});
export function setupInvoiceFollowers(app:Express,services:{query:(sql:string,args?:any[])=>Promise<any[]>;connection:(company:string)=>Promise<any>;sourceIdentity:(company:string,config?:any)=>Promise<string>;remote:(company:string,path:string,body?:any,config?:any,accountToken?:string)=>Promise<any>;origin:(url:string)=>string}){
 const {query,connection,sourceIdentity,remote,origin}=services;
 let ready:Promise<unknown>|undefined;
 const schema=()=>ready??=(async()=>{await query(`CREATE TABLE IF NOT EXISTS invoice_user_accounts(empresa_id text NOT NULL,user_id text NOT NULL,source_identity text NOT NULL,token_encrypted text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(empresa_id,user_id))`);await query('ALTER TABLE invoice_user_accounts ENABLE ROW LEVEL SECURITY');await query('REVOKE ALL ON invoice_user_accounts FROM PUBLIC');})().catch(e=>{ready=undefined;throw e;});
 const failure=(res:any,e:any)=>res.status(e instanceof z.ZodError?400:e.status||500).json({message:e.status?e.message:'Não foi possível consultar a ligação à tua conta.',linkRequired:e.status===401});
 const writeAllowed=(req:any)=>{let url;try{url=new URL(req.headers.origin);}catch{throw Object.assign(Error('Origem não autorizada.'),{status:403});}if(url.host!==req.headers.host)throw Object.assign(Error('Origem não autorizada.'),{status:403});};
 async function personalRequest(req:any,path:string,body:any={},optional=false,expectedScope?:string) {
  const {empresaId:company,userId,userRole}=req.userContext;
  if(!company)throw Object.assign(Error('Empresa obrigatória.'),{status:403});
  await schema();
  const config=await connection(company),source=await sourceIdentity(company,config);
  const readAccount=async()=>(await query('SELECT token_encrypted,source_identity FROM invoice_user_accounts WHERE empresa_id=$1 AND user_id=$2',[company,userId]))[0];
  const account=await readAccount();
  if(!account||account.source_identity!==source) {
    if(optional)return null;
    throw Object.assign(Error('Associa a tua conta pessoal do InvoiceStudio.'),{status:401,linkRequired:true});
  }
  const scope = createHash('sha256').update(JSON.stringify([company,userId,source,account.token_encrypted])).digest('hex');
  if (expectedScope && scope !== expectedScope) throw Object.assign(Error('A ligação pessoal mudou. Abre um novo pedido para esta conta.'),{status:409});
  const result=await remote(company,path,body,config,decryptSecret(account.token_encrypted)).catch(e=>{
    if(optional && [401,403].includes(e.status))return null;
    throw e;
  });
  const [fresh,current,stillLinked]=await Promise.all([getUserContext(req),connection(company),readAccount()]);
  if(fresh.userId!==userId||fresh.empresaId!==company||fresh.userRole!==userRole||current.base_url!==config.base_url||current.token_encrypted!==config.token_encrypted||stillLinked?.token_encrypted!==account.token_encrypted||stillLinked?.source_identity!==source)throw Object.assign(Error('O acesso mudou. Atualiza a página.'),{status:409});
  return result === null ? null : {result,scope};
 }
 const readProjects=async(req:any,body:any={},optional=false)=>(await personalRequest(req,'followed-projects',body,optional))?.result ?? null;
 app.get('/api/invoice-followers/account',ensureAuthenticated,async(req:any,res)=>{res.setHeader('Cache-Control','private, no-store');try{
  const {empresaId:company,userId}=req.userContext;if(!company)throw Object.assign(Error('Empresa obrigatória.'),{status:403});await schema();const config=await connection(company),source=await sourceIdentity(company,config);
  const row=(await query('SELECT source_identity FROM invoice_user_accounts WHERE empresa_id=$1 AND user_id=$2',[company,userId]))[0];
  res.json({connected:row?.source_identity===source,invoiceAccountUrl:origin(config.public_url||config.base_url)+'/auth/visit-manager-link'});
 }catch(e){failure(res,e);}});
 app.post('/api/invoice-followers/account',ensureAuthenticated,async(req:any,res)=>{res.setHeader('Cache-Control','private, no-store');try{
  writeAllowed(req);const {empresaId:company,userId}=req.userContext;if(!company)throw Object.assign(Error('Empresa obrigatória.'),{status:403});await schema();
  if(req.body?.action==='disconnect'){await query('DELETE FROM invoice_user_accounts WHERE empresa_id=$1 AND user_id=$2',[company,userId]);return res.json({ok:true});}
  const code=z.string().regex(/^[A-Za-z0-9_-]{43}$/).parse(req.body?.code),config=await connection(company),source=await sourceIdentity(company,config);
  // Only this authenticated Visit account is bound. Browser-supplied user IDs are ignored.
  const exchanged=await remote(company,'account-exchange',{code,remoteUserId:userId},config);
  const token=z.string().regex(/^[A-Za-z0-9_-]{43}$/).parse(exchanged.accountToken);
  const fresh=await getUserContext(req);if(fresh.userId!==userId||fresh.empresaId!==company||await sourceIdentity(company)!==source)throw Object.assign(Error('A sessão ou a ligação mudou. Gera outro código.'),{status:409});
  await query('INSERT INTO invoice_user_accounts(empresa_id,user_id,source_identity,token_encrypted) VALUES($1,$2,$3,$4) ON CONFLICT(empresa_id,user_id) DO UPDATE SET source_identity=excluded.source_identity,token_encrypted=excluded.token_encrypted,updated_at=now()',[company,userId,source,encryptSecret(token)]);
  res.json({ok:true});
 }catch(e){failure(res,e);}});
 app.get('/api/invoice-followers/projects',ensureAuthenticated,async(req:any,res)=>{res.setHeader('Cache-Control','private, no-store');try{
  const body=z.object({projectId:z.string().min(1).max(300).optional(),download:z.string().min(1).max(300).optional(),objectType:z.enum(['document','attachment']).optional()}).parse(req.query);
  const result=await readProjects(req,body);
  if(body.download){const file=z.object({base64:z.string().max(28*1024*1024),mediaType:z.enum(['application/pdf','image/png','image/jpeg']),originalName:z.string().max(500)}).parse(result);res.setHeader('Content-Type',file.mediaType);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.originalName));return res.send(Buffer.from(file.base64,'base64'));}
  res.json(feed.parse(result));
 }catch(e){failure(res,e);}});
 return {personalRequest,readProjects:async(req:any)=>{const result=await readProjects(req,{},true);return result ? feed.parse(result).items : [];}};
}
