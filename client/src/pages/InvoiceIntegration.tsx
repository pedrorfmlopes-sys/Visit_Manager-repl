import { useEffect, useState } from 'react';
import {projectRoleLabel} from '@shared/projectParticipantRoles';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from 'wouter';
async function api(path:string,body?:any,method?:string){const r=await fetch('/api/integrations/invoice-studio/'+path,{method:method || (body?'POST':'GET'),headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw new Error(d.message || 'Não foi possível concluir.');return d;}
export default function InvoiceIntegration(){
 const [settings,setSettings]=useState<any>({enabled:false,baseUrl:'',publicUrl:'',token:'',autoSync:false});
 const [projects,setProjects]=useState<any[]>([]),[jobs,setJobs]=useState<any[]>([]),[remoteProjects,setRemoteProjects]=useState<any[]>([]),[requests,setRequests]=useState<any[]>([]);
 const [options,setOptions]=useState<any>({entities:[],leads:[],visits:[],tasks:[]});
 const [selected,setSelected]=useState<any>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [entityId,setEntityId]=useState(''),[leadId,setLeadId]=useState('');
 const [importPreview,setImportPreview]=useState<any>(null);
 const [links,setLinks]=useState<any[]>([]),[objectType,setObjectType]=useState('visit'),[objectId,setObjectId]=useState('');
 async function load(){const [s,p,j,o]=await Promise.all([api('settings'),api('projects'),api('jobs'),api('options')]);setSettings({...s,token:''});setProjects(p.items);setJobs(j.items);setOptions(o);}
 useEffect(()=>{load().catch(e=>setMessage(e.message));},[]);
 async function action(fn:()=>Promise<any>,success='Operação concluída.'){setBusy(true);setMessage('');try{await fn();await load();setMessage(success);}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}
 async function choose(p:any){setSelected(p);setLinks(p?(await api('projects/'+p.id+'/links')).items:[]);}
 async function send(path:string,body:any){const j=await api(path,body);await api('jobs/'+j.id+'/retry',{});}
 const linkedProject=projects.find(p=>p.id===selected?.id);
 const imported=linkedProject?.snapshot?.invoiceParticipants as {id:string;name:string;role:string;localEntityId:string|null}[] | null | undefined;
 async function importProject(id:string){
   await choose(await api('remote-projects/import',{id}));
 }
 return <div className="mx-auto max-w-5xl space-y-6 p-4 pb-24"><h1 className="text-2xl font-bold">Gestão de projetos</h1><Link className="underline" href="/projetos">Voltar à carteira de obras</Link>
 <p role="status" className="rounded border p-3" aria-live="polite">{message || 'Pronto.'}</p>
 <Link className="underline" href="/admin/empresa?secao=integracoes">Configurar a ligação em Definições</Link>
 <Card><CardHeader><CardTitle>Entidades e contactos</CardTitle></CardHeader><CardContent className="space-y-3">
 {settings.contactAccessAvailable && <><p>Importar os contactos do InvoiceStudio mantém os dados originais e as autorizações existentes. Os novos contactos ficam inicialmente disponíveis apenas aos administradores.</p>
 <Button variant="outline" disabled={busy || !settings.enabled} onClick={()=>action(async()=>setImportPreview(await api('directory-import/preview',{})),'Pré-visualização preparada.')}>Preparar importação do InvoiceStudio</Button>
 {importPreview && <div><p>{importPreview.entities} entidades, {importPreview.contacts} pessoas e {importPreview.assignments} associações.</p><Button disabled={busy} onClick={()=>action(async()=>{await api('directory-import/apply',{previewId:importPreview.previewId});setImportPreview(null);},'Contactos importados.')}>Confirmar importação</Button></div>}
 <p><Link href="/contact-access">Gerir contactos e autorizações</Link></p></>}
 <select className="w-full border rounded p-2" aria-label="Entidade" value={entityId} onChange={e=>setEntityId(e.target.value)}><option value="">Selecionar entidade</option>{options.entities.map((e:any)=><option key={e.id} value={e.id}>{e.nome}</option>)}</select>
 <p>Envia a entidade selecionada e os seus contactos. Correspondências existentes ou alterações locais ficam para revisão.</p>
 <Button disabled={busy || !entityId || !settings.enabled} onClick={()=>action(()=>send('directory',{entityIds:[entityId]}),'Entidade e contactos enviados.')}>Enviar entidade e contactos</Button>
 </CardContent></Card>
 <Card><CardHeader><CardTitle>Projetos</CardTitle></CardHeader><CardContent className="space-y-4">
 <div className="flex flex-wrap gap-2"><Button asChild><Link href="/projetos/pedidos">Pedir projeto</Link></Button>{projects.map(p=><Button variant={selected?.id===p.id?'default':'outline'} key={p.id} onClick={()=>choose(p).catch(e=>setMessage(e.message))}>{p.name}{p.remote_id?' · associado':''}</Button>)}</div>
 {selected && <div className="space-y-2">
   <h3 className="font-semibold">{selected.name}</h3>
   {[['Referência',selected.reference],['Localização',selected.address],['Descrição',selected.description],['Estado',({active:'Ativo',completed:'Concluído',archived:'Arquivado'} as Record<string,string>)[selected.status] || selected.status]].map(([label,value])=>value && <p key={label}>{label}: {value}</p>)}
   <h3 className="font-semibold">Entidades envolvidas</h3>
   {imported===null && <p>Os intervenientes do InvoiceStudio estão indisponíveis nesta ficha.</p>}
   {imported?.filter(p=>!selected.participants?.some((local:any)=>local.entityId===p.localEntityId && projectRoleLabel(local.role)===p.role)).map(p=>
     <p key={p.id}>{p.name} · {p.role} <small>(InvoiceStudio)</small></p>)}
   {selected.participants?.map((p:any)=><p key={p.entityId+':'+p.role}>{p.name} · {projectRoleLabel(p.role)}</p>)}
 </div>}
 {selected&&<div className="space-y-3 border-t pt-4"><h3 className="font-semibold">Atividade associada</h3>
 <select aria-label="Oportunidade" value={leadId} onChange={e=>setLeadId(e.target.value)}><option value="">Selecionar oportunidade</option>{options.leads.map((l:any)=><option key={l.id} value={l.id}>{l.titulo}</option>)}</select>
 <Button variant="outline" disabled={busy || !leadId} onClick={()=>action(async()=>{await api('projects/'+selected.id+'/links',{type:'lead',id:leadId});setLinks((await api('projects/'+selected.id+'/links')).items);})}>Associar oportunidade</Button>
 <div className="flex gap-2"><select value={objectType} onChange={e=>{setObjectType(e.target.value);setObjectId('');}}><option value="visit">Visita</option><option value="task">Tarefa</option></select><select aria-label="Atividade" value={objectId} onChange={e=>setObjectId(e.target.value)}><option value="">Selecionar atividade</option>{(objectType==='visit'?options.visits:options.tasks).map((o:any)=><option key={o.id} value={o.id}>{o.titulo || o.objetivo || o.id}</option>)}</select><Button variant="outline" disabled={busy || !objectId} onClick={()=>action(async()=>{await api('projects/'+selected.id+'/links',{type:objectType,id:objectId});setLinks((await api('projects/'+selected.id+'/links')).items);})}>Associar</Button></div>
 {links.map(l=><p key={l.object_type+l.object_id}>{l.object_type==='lead'?'Oportunidade':l.object_type==='visit'?'Visita':'Tarefa'}: {(l.object_type==='lead'?options.leads:l.object_type==='visit'?options.visits:options.tasks).find((o:any)=>o.id===l.object_id)?.titulo || (l.object_type==='visit'?options.visits.find((o:any)=>o.id===l.object_id)?.objetivo:'') || 'Atividade associada'}</p>)}
 {projects.find(p=>p.id===selected.id)?.remote_id && settings.publicUrl && <a className="block underline" target="_blank" rel="noreferrer" href={settings.publicUrl+'/?page=projects&projectId='+encodeURIComponent(projects.find(p=>p.id===selected.id).remote_id)}>Abrir projeto no InvoiceStudio</a>}
 <Button disabled={busy || !settings.enabled || !leadId} onClick={()=>action(()=>send('projects/'+selected.id+'/request',{leadId}),'Pedido de proposta enviado.')}>Pedir proposta para a oportunidade</Button>
 </div>}
 <div className="border-t pt-3"><Button variant="outline" disabled={busy || !settings.enabled} onClick={()=>action(async()=>setRemoteProjects((await api('remote-projects')).items))}>Procurar projetos para importar</Button>{remoteProjects.map(p=><p key={p.id}>{p.name} <button disabled={busy} onClick={()=>action(()=>importProject(p.id),'Ficha do projeto atualizada.')}>{projects.some(local=>local.remote_id===p.id)?'Atualizar intervenientes':'Importar para o Visit Manager'}</button></p>)}</div>
 </CardContent></Card>
 <Card><CardHeader><CardTitle>Propostas recebidas</CardTitle></CardHeader><CardContent><Button disabled={busy || !settings.enabled} onClick={()=>action(async()=>setRequests((await api('proposals')).items))}>Atualizar propostas</Button>{requests.map(r=><div key={r.id} className="border-t py-3"><strong>{r.title}</strong><p>{r.status}</p>{r.proposals.map((p:any)=><p key={p.id}><a className="underline" target="_blank" rel="noreferrer" href={settings.publicUrl+'/?page=proposals&proposalId='+encodeURIComponent(p.id)}>{p.number}</a> · {p.status} · {p.amount ?? 'Valor não disponível'} {p.currency}</p>)}</div>)}</CardContent></Card>
 <Card><CardHeader><CardTitle>Histórico de sincronização</CardTitle></CardHeader><CardContent>{jobs.map(j=><div key={j.id} className="border-t py-2"><p>{j.kind} · {j.state} · {j.attempts} tentativa(s)</p>{j.error&&<p>{j.error}</p>}{j.state!=='done'&&<Button variant="outline" disabled={busy || !settings.enabled} onClick={()=>action(()=>api('jobs/'+j.id+'/retry',{}))}>Repetir envio</Button>}</div>)}</CardContent></Card>
 </div>;
}
