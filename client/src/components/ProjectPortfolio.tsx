import {useEffect,useMemo,useState} from 'react';
import {Link,useSearch} from 'wouter';
import {Building2,ExternalLink,LockKeyhole,Search} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Card,CardContent,CardHeader,CardTitle} from '@/components/ui/card';
import {InvoiceFollowedProjects} from './InvoiceFollowedProjects';
import {useAuth} from '@/hooks/useAuth';
import type {EntityProjectSummary} from '@shared/publishedProjects';

type Result={items:EntityProjectSummary[];isAdmin:boolean;directoryReady:boolean;invoiceUrl?:string};
const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-PT');
const href=(p:EntityProjectSummary)=>'/projetos/'+encodeURIComponent(p.id)+(p.access==='followers'?'?acesso=seguidores':p.access==='restricted'?'?acesso=resumo':'');

export function ProjectPortfolio({projectId}:{projectId?:string}){
 const {user}=useAuth();
 const routeSearch=useSearch();
 const [result,setResult]=useState<Result|null>(null),[message,setMessage]=useState(''),[revision,setRevision]=useState(0);
 const [search,setSearch]=useState(''),[sort,setSort]=useState('name-asc'),[access,setAccess]=useState('all'),[accountOpen,setAccountOpen]=useState(false);
 useEffect(()=>{if(new URLSearchParams(routeSearch).get('conta')==='pessoal')setAccountOpen(true);},[routeSearch]);
 useEffect(()=>{
  let alive=true,request:AbortController|undefined;
  function clear(){request?.abort();setResult(null);}
  async function load(){
   clear();setMessage('');if(document.hidden)return;
   if(!navigator.onLine){setMessage('Liga-te à Internet para consultar os projetos.');return;}
   const current=new AbortController();request=current;
   try{
    const r=await fetch('/api/contact-access/project-cards',{cache:'no-store',signal:current.signal});
    if(!r.headers.get('Content-Type')?.includes('application/json'))throw Error('A consulta de projetos está indisponível.');
    const data=await r.json();if(!r.ok||!Array.isArray(data.items))throw Error(data.message||'Não foi possível consultar os projetos.');
    if(alive&&!current.signal.aborted)setResult(data);
   }catch(e){if(alive&&!current.signal.aborted)setMessage(e instanceof Error?e.message:'Consulta indisponível.');}
  }
  void load();const events=['focus','pageshow','online','offline'];events.forEach(e=>window.addEventListener(e,load));window.addEventListener('pagehide',clear);document.addEventListener('visibilitychange',load);
  const timer=setInterval(()=>{if(!document.hidden)void load();},60000);
  return()=>{alive=false;request?.abort();clearInterval(timer);events.forEach(e=>window.removeEventListener(e,load));window.removeEventListener('pagehide',clear);document.removeEventListener('visibilitychange',load);};
 },[user?.id,user?.empresaId,user?.role,revision]);
 const projects=useMemo(()=>{
  const collator=new Intl.Collator('pt-PT',{numeric:true,sensitivity:'base'}),term=normalize(search.trim());
  return (result?.items||[]).filter(p=>(!projectId||p.id===projectId)&&(!term||normalize(p.name+' '+p.reference).includes(term))&&(access==='all'||(access==='allowed'?p.access!=='restricted':p.access==='restricted')))
   .sort((a,b)=>(sort==='reference'?collator.compare(a.reference,b.reference)||collator.compare(a.name,b.name):collator.compare(a.name,b.name)*(sort==='name-desc'?-1:1))||a.id.localeCompare(b.id));
 },[result,search,sort,access,projectId]);
 return <section aria-label="Lista de projetos" className="space-y-5">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold">{projectId?'Acesso ao projeto':'Projetos'}</h1><p className="text-sm text-muted-foreground">{result?.isAdmin?'Todas as obras do InvoiceStudio.':'Obras das entidades a que tens acesso e obras que segues.'}</p></div>
   <div className="flex flex-wrap gap-2">{!projectId && <Button asChild><Link href="/projetos/pedidos">Pedir projeto</Link></Button>}<Button variant="outline" onClick={()=>setAccountOpen(v=>!v)} aria-expanded={accountOpen}>A minha conta InvoiceStudio</Button><Button variant="outline" onClick={()=>setRevision(n=>n+1)}>Atualizar projetos</Button></div>
  </div>
  {accountOpen&&<Card><CardContent className="pt-5 space-y-3"><p className="text-sm text-muted-foreground">A ligação geral permite consultar esta lista. Associa a tua conta pessoal uma vez para reconhecer os teus acessos por seguidores.</p><InvoiceFollowedProjects accountOnly onAccountChange={()=>setRevision(n=>n+1)}/></CardContent></Card>}
  {!projectId&&<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   <label className="space-y-1"><span className="text-sm">Pesquisar projetos</span><div className="relative"><Search size={16} aria-hidden="true" className="absolute left-3 top-3"/><Input className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome ou referência"/></div></label>
   <label className="space-y-1"><span className="text-sm">Ordenar projetos</span><select className="h-10 w-full rounded-md border bg-background px-3" value={sort} onChange={e=>setSort(e.target.value)}><option value="name-asc">Nome: A a Z</option><option value="name-desc">Nome: Z a A</option><option value="reference">Referência</option></select></label>
   <label className="space-y-1"><span className="text-sm">Acesso aos detalhes</span><select className="h-10 w-full rounded-md border bg-background px-3" value={access} onChange={e=>setAccess(e.target.value)}><option value="all">Todos</option><option value="allowed">Com acesso</option><option value="restricted">Sem acesso aos detalhes</option></select></label>
  </div>}
  {message||!result?<p role="status">{message||'A consultar projetos…'}</p>:<>
   {!projectId&&<p role="status" className="text-sm text-muted-foreground">{projects.length} de {result.items.length} projetos</p>}
   {!projects.length&&<p>{projectId?'Projeto indisponível nesta consulta.':result.items.length?'Não há projetos que correspondam à pesquisa e aos filtros.':'Ainda não há projetos disponíveis para a tua conta.'}</p>}
   {!result.directoryReady&&!result.isAdmin&&<p className="text-sm text-muted-foreground">Para incluir as obras das entidades, pede ao administrador que confirme a importação dos contactos desta ligação.</p>}
   <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{projects.map(p=><Card key={p.id} className="flex flex-col overflow-hidden" role="article" aria-label={p.name}>
    <Link href={href(p)} className="block flex-1 rounded-t-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary hover:bg-muted/40">
     <CardHeader><Building2 size={20} aria-hidden="true"/><CardTitle className="text-lg break-words">{p.name}</CardTitle>{p.reference&&<p className="text-sm text-muted-foreground">Referência: {p.reference}</p>}</CardHeader>
     <CardContent className="space-y-3"><p className="flex items-center gap-2 text-sm">{p.access==='restricted'?<><LockKeyhole size={16} aria-hidden="true"/>Sem acesso aos detalhes</>:p.access==='followers'?'Acesso por seguidores':'Conteúdos partilhados contigo'}</p><p className="font-medium text-sm underline">{p.access==='restricted'?'Ver acesso ao projeto':'Abrir projeto'}</p></CardContent>
    </Link>
    {p.access==='restricted'&&<div className="px-6 pb-5 space-y-2"><p className="text-sm text-muted-foreground">Pede ao responsável que te adicione em Seguidores. Se já segues esta obra, confirma a associação da tua conta.</p><Button variant="outline" size="sm" onClick={()=>setAccountOpen(true)}>Ver a minha ligação pessoal</Button></div>}
    {result.isAdmin&&result.invoiceUrl&&<div className="px-6 pb-5"><a className="inline-flex items-center gap-2 text-sm underline" href={result.invoiceUrl+'/?page=projects&projectId='+encodeURIComponent(p.id)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true"/>Abrir no InvoiceStudio</a></div>}
   </Card>)}</div>
  </>}
 </section>;
}
