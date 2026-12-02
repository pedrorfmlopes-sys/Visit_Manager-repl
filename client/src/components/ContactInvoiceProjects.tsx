import {EntityInvoiceProjects} from './EntityInvoiceProjects';
import {InvoiceFollowedProjects} from './InvoiceFollowedProjects';
import {ProjectPortfolio} from './ProjectPortfolio';
import { useEffect, useState } from 'react';
import { Link,useSearch } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import type { ContactKind, PublishedProject } from '@shared/publishedProjects';

type Props = { projectId?: string; contact?: { kind: ContactKind; id: string }; embedded?: boolean };
type Result = { items: PublishedProject[]; message?: string };

function documentCount(project: PublishedProject) {
  const proposals = project.objects.filter(doc => doc.type === 'proposal').length;
  const others = project.objects.length - proposals;
  return [proposals && `${proposals} proposta${proposals === 1 ? '' : 's'}`,
    others && `${others} documento${others === 1 ? '' : 's'}`].filter(Boolean).join(' · ') || 'Sem documentos partilhados';
}

const statusNames: Record<string, string> = {
  active:'Ativo', completed:'Concluído', cancelled:'Cancelado', archived:'Arquivado',
  draft:'Rascunho', sent:'Enviada', accepted:'Aceite', rejected:'Recusada', pending:'Pendente',
};

function ProjectDetail({ project }: { project: PublishedProject }) {
  return <div className="space-y-4">
    <div><h2 className="text-2xl font-semibold">{project.name}</h2>
      {project.status && <p className="text-sm text-muted-foreground">Estado · {statusNames[project.status] || project.status}</p>}
      {project.phase && <p>Fase da obra · {statusNames[project.phase] || project.phase}</p>}
    </div>
    <Card><CardHeader><CardTitle>Intervenientes</CardTitle></CardHeader><CardContent className="space-y-2">
      {!project.participants.length && <p>Sem intervenientes partilhados contigo.</p>}
      {project.participants.map(p => <div key={JSON.stringify([p.kind,p.id,p.role])} className="flex flex-wrap items-center gap-2">
        <Link className="font-medium underline underline-offset-4" href={`/${p.kind === 'entity' ? 'entidades' : 'contactos'}/${encodeURIComponent(p.id)}`}>{p.name}</Link>
        <Badge variant="outline">{p.role}</Badge>
      </div>)}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Propostas e documentos</CardTitle></CardHeader><CardContent>
      {!project.objects.length && <p>Sem propostas ou documentos partilhados contigo.</p>}
      {project.objects.map(doc => <div key={doc.type+':'+doc.id} className="flex flex-wrap items-center gap-2 border-b py-3 last:border-0">
        <FileText size={16} aria-hidden="true"/><span className="flex-1">{doc.title}</span>
        <span className="text-sm">{doc.type==='proposal'?'Proposta':doc.type==='attachment'?'Anexo':'Documento'}</span>
        {doc.status && <Badge variant="outline">{statusNames[doc.status] || doc.status}</Badge>}
        {doc.downloadable && doc.type!=='proposal' && <a className="underline" href={'/api/contact-access/invoice-projects?'+new URLSearchParams({projectId:project.id,objectType:doc.type,download:doc.id})}>Descarregar</a>}
      </div>)}
    </CardContent></Card>
  </div>;
}

function ProjectReader({ projectId, contact, embedded }: Props) {
  const [result,setResult]=useState<Result|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [selectedEntity,setSelectedEntity]=useState('');
  const params=new URLSearchParams();
  if (projectId) params.set('projectId',projectId);
  if (contact) {params.set('kind',contact.kind);params.set('localId',contact.id);}
  const url='/api/contact-access/invoice-projects' + (params.size ? '?'+params : '');

  useEffect(()=>{
    let active=true;
    let request: AbortController | undefined;
    function clear() {request?.abort();setResult(null);}
    async function load() {
      clear();
      if (document.hidden) return;
      if (!navigator.onLine) {setResult({items:[],message:'Liga-te à Internet para consultar os projetos.'});return;}
      const current=new AbortController();
      request=current;
      try {
        const response=await fetch(url,{cache:'no-store',signal:current.signal});
        if (!response.headers.get('Content-Type')?.includes('application/json')) throw Error('A consulta de projetos está indisponível.');
        const data=await response.json();
        if (!response.ok || !Array.isArray(data.items)) throw Error(data.message || 'Não foi possível consultar os projetos.');
        if(active && !current.signal.aborted) setResult({items:data.items});
      } catch (reason) {
        if(active && !current.signal.aborted) setResult({items:[],message:reason instanceof Error ? reason.message : 'Consulta indisponível.'});
      }
    }
    void load();
    window.addEventListener('online',load);window.addEventListener('offline',load);
    window.addEventListener('focus',load);window.addEventListener('pageshow',load);
    window.addEventListener('pagehide',clear);document.addEventListener('visibilitychange',load);
    const timer=window.setInterval(()=>{if(!document.hidden) void load();},60000);
    return ()=>{active=false;request?.abort();clearInterval(timer);
      window.removeEventListener('online',load);window.removeEventListener('offline',load);
      window.removeEventListener('focus',load);window.removeEventListener('pageshow',load);
      window.removeEventListener('pagehide',clear);document.removeEventListener('visibilitychange',load);};
  },[url,refresh]);

  const title=contact?'Projetos em que participa':embedded?'Projetos do InvoiceStudio':projectId?'Ficha da obra':'Carteira de obras';
  const clients=new Map((result?.items ?? []).flatMap(p=>p.participants.filter(c=>c.kind==='entity').map(c=>[c.id,c.name] as const)));
  const filterId=clients.has(selectedEntity)?selectedEntity:'';
  const projects=(result?.items ?? []).filter(p=>!filterId || p.participants.some(c=>c.kind==='entity' && c.id===filterId));
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      <Button type="button" variant="outline" size="sm" onClick={()=>setRefresh(v=>v+1)}>Atualizar projetos</Button>
    </div>
    {!projectId && !embedded && !contact && clients.size>0 && <label className="flex flex-wrap items-center gap-2 text-sm">Cliente
      <select className="h-10 rounded-md border bg-background px-3" value={filterId} onChange={e=>setSelectedEntity(e.target.value)}>
        <option value="">Todos os clientes autorizados</option>
        {Array.from(clients).sort((a,b)=>a[1].localeCompare(b[1],'pt')).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {!result || result.message || !result.items.length ? <p role="status" className="text-sm text-muted-foreground">
      {!result?'A consultar projetos…':result.message || (projectId?'Projeto indisponível.':'Sem projetos partilhados contigo nesta consulta.')}
    </p> : projectId ? <ProjectDetail project={result.items[0]}/> : <div className="grid gap-3 md:grid-cols-2">
      {projects.map(project=><Card key={project.id}><CardHeader className="pb-2">
        <Link href={'/projetos/'+encodeURIComponent(project.id)} className="flex items-center gap-2 font-semibold underline underline-offset-4">
          <Building2 size={17} aria-hidden="true"/>{project.name}
        </Link></CardHeader><CardContent className="space-y-1 text-sm">
        {project.phase && <p>Fase · {statusNames[project.phase] || project.phase}</p>}
        {contact && project.participants.filter(p=>p.kind===contact.kind && p.id===contact.id).map(p=><Badge key={p.role} variant="outline">{p.role}</Badge>)}
        <p>{documentCount(project)}</p>
      </CardContent></Card>)}
    </div>}
  </section>;
}

export function ContactInvoiceProjects(props: Props) {
  const {user}=useAuth();
  const {data:access,isLoading}=useQuery<{enabled:boolean}>({queryKey:['/api/contact-access/status'],retry:false});
  if (!user) return null;
  if (!access?.enabled) {
    if(props.contact || props.embedded)return null;
    return <p role="status">{isLoading?'A consultar permissões…':'A consulta de projetos por contacto está indisponível.'}</p>;
  }
  if(props.contact?.kind==='entity')return <EntityInvoiceProjects key={JSON.stringify([user.id,user.empresaId,user.role,props.contact.id])} entityId={props.contact.id}/>;
  return <ProjectReader key={JSON.stringify([user.id,user.empresaId,user.role,props.contact?.kind,props.contact?.id,props.projectId])} {...props}/>;
}

export function ProjectsPage({projectId}:{projectId?:string}) {
  const {isAdmin}=useAuth();
  const personal=new URLSearchParams(useSearch()).get('acesso')==='seguidores';
  const summary=new URLSearchParams(useSearch()).get('acesso')==='resumo';
  return <main className="mx-auto max-w-5xl space-y-4 p-4 pb-24">
    {projectId && <Link className="text-sm underline" href="/projetos">Voltar à carteira de obras</Link>}
    {!projectId||summary?<ProjectPortfolio projectId={projectId}/>:personal?<InvoiceFollowedProjects projectId={projectId}/>:<ContactInvoiceProjects projectId={projectId}/>}
    {isAdmin && <Button asChild variant="outline"><Link href="/admin/invoice-integration">Gerir e importar projetos</Link></Button>}
  </main>;
}
