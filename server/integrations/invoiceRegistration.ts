import type { Express, Request } from 'express';
import { z } from 'zod';
import type {EntityProjectSummary} from '../../shared/publishedProjects';
import { ensureAuthenticated } from '../authContext';

type PersonalReply = {result: any; scope: string};
type Services = {
  personalRequest: (req:Request, action:string, body:unknown, optional:boolean, expectedScope?:string) => Promise<PersonalReply | null>;
  entityIds: (req:Request) => Promise<Set<string> | null>;
  portfolio: (req:Request) => Promise<{items:EntityProjectSummary[]}>;
};
const id = z.string().min(1).max(500);
const scope = z.string().regex(/^[a-f0-9]{64}$/);
const article = z.object({
  id, variantId:z.string().nullish().transform(v=>v ?? ''), brand:z.string(), reference:z.string(),
  description:z.string(), finishCode:z.string().nullish().transform(v=>v ?? ''),
  finish:z.string().nullish().transform(v=>v ?? ''), unit:z.string(),
});
const query = z.object({query:z.string().trim().min(2).max(160),brand:z.string().max(200).optional(),
  cursor:z.string().max(1000).nullable().optional(),limit:z.number().int().min(1).max(40).optional()}).strict();
const registration = z.record(z.string(),z.unknown());
const line = z.object({catalogId:id,variantId:z.string().max(500).nullable(),quantity:z.number().positive().max(1000000000).finite(),unit:id}).strict();
const submit = z.object({sourceId:id,idempotencyKey:id,definitionVersion:id,expectedRevision:z.number().int().nonnegative().optional(),
  registration,lines:z.array(line).max(100),attachmentIds:z.array(id).max(5).optional(),requestProtection:z.boolean()}).strict();
const upload = z.object({sourceId:id,filename:z.string().min(1).max(180),mimeType:z.enum(['application/pdf','text/plain','image/jpeg','image/png']),
  dataBase64:z.string().min(1).max(4*Math.ceil(5*1024*1024/3))}).strict();
const problem = (message:string,status:number) => Object.assign(new Error(message),{status});

export function setupInvoiceRegistration(app:Express, services:Services) {
  const {personalRequest,entityIds,portfolio} = services;
  async function checkEntity(req:Request, data:Record<string,unknown>) {
    if (!data.entityId) return;
    if (typeof data.entityId !== 'string') throw problem('Entidade inválida.',400);
    const allowed = await entityIds(req);
    if (allowed && !allowed.has(data.entityId)) throw problem('A tua conta não tem acesso a esta entidade.',403);
  }
  app.post('/api/project-requests/:action',ensureAuthenticated,async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    try {
      if (!req.headers.origin || new URL(req.headers.origin).host !== req.headers.host) throw problem('Origem não autorizada.',403);
      const action = req.params.action;
      const expected = action === 'form' ? undefined : scope.parse(req.get('X-Visit-Registration-Scope'));
      const call = async (actionName:string, input:unknown) => {
        const reply = await personalRequest(req,'registration-'+actionName,input,false,expected);
        if (!reply) throw problem('Associa a tua conta InvoiceStudio.',401);
        return reply;
      };
      switch (action) {
        case 'form': {
          z.object({}).strict().parse(req.body);
          const {result,scope:binding} = await call('form',{});
          if (result.contract !== 'invoice-registration/v1' || !Array.isArray(result.entities)) throw problem('A versão do formulário do InvoiceStudio é incompatível.',502);
          const allowed = await entityIds(req);
          return res.json({...result, scope:binding, entities:result.entities.filter((e:{id:string}) => !allowed || allowed.has(e.id))});
        }
        case 'catalog': {
          const {result} = await call(action,query.parse(req.body));
          return res.json(z.object({items:z.array(article),nextCursor:z.string().nullish(),hasMore:z.boolean()}).parse(result));
        }
        case 'candidates': {
          const input = z.object({registration}).strict().parse(req.body);
          await checkEntity(req,input.registration);
          const {result} = await call(action,input);
          const candidates = z.array(z.object({id,name:z.string(),reference:z.string().nullish(),reasons:z.array(z.string())})).parse(result.items);
          if (!candidates.length) return res.json({items:[],reviewRequired:true});
          const permitted = new Map((await portfolio(req)).items.map(item => [item.id,item.access]));
          const items = candidates.filter(item => permitted.has(item.id)).map(item =>
            permitted.get(item.id) === 'restricted' ? {...item,reasons:[]} : item);
          return res.json({items,reviewRequired:true});
        }
        case 'attachment': {
          const {result} = await call(action,upload.parse(req.body));
          return res.json(z.object({attachmentId:id,filename:z.string(),mimeType:z.string(),size:z.number()}).parse(result));
        }
        case 'submit': {
          const input = submit.parse(req.body);
          await checkEntity(req,input.registration);
          await call('candidates',{registration:input.registration});
          await checkEntity(req,input.registration);
          const {result} = await call(action,input);
          const receipt=z.object({id,sourceId:id,name:z.string().optional(),revision:z.number().int().positive(),
            status:z.literal('submitted'),submittedAt:z.string(),updatedAt:z.string(),message:z.string(),
            project:z.object({id}).nullish()}).safeParse(result?.request);
          if(!receipt.success || receipt.data.sourceId!==input.sourceId)throw problem('O InvoiceStudio não confirmou este pedido. Atualiza o estado ou repete o envio.',502);
          const row=receipt.data;
          const project=row.project ? (await portfolio(req)).items.find(p=>p.id===row.project!.id) : undefined;
          return res.json({request:{...row,project}});
        }
        case 'requests': {
          const input = z.object({sourceId:id.optional()}).strict().parse(req.body);
          const {result} = await call(action,input);
          const items = z.array(z.record(z.string(),z.unknown())).parse(result.items);
          const allowed = await entityIds(req);
          for (const item of items) {
            const entity = (item.registration as {entityId?:string}|undefined)?.entityId;
            if (entity && allowed && !allowed.has(entity)) throw problem('O acesso à entidade deste pedido mudou.',403);
          }
          // An approval does not grant portfolio access or expose the name of a matched private project.
          const visible = items.some(item => item.project) ? new Map((await portfolio(req)).items.map(p=>[p.id,p])) : null;
          return res.json({items:items.map(item => ({...item,project:visible?.get((item.project as {id?:string})?.id ?? '')}))});
        }
        default: throw problem('Operação inexistente.',404);
      }
    } catch (error) {
      const e = error as Error & {status?:number;fieldErrors?:unknown;code?:string};
      const status = e instanceof z.ZodError ? 400 : e.status || 503;
      res.status(status).json({message:e instanceof z.ZodError ? 'Os dados da operação são inválidos.' :
        e.status ? e.message : 'Não foi possível contactar o InvoiceStudio.',code:e.code,fieldErrors:e.fieldErrors});
    }
  });
}
