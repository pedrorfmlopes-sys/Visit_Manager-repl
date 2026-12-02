import {useEffect,useState} from 'react';
import {Link} from 'wouter';
import {LockKeyhole} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card,CardHeader,CardTitle,CardContent} from '@/components/ui/card';
import type {EntityProjectSummary} from '@shared/publishedProjects';

export function EntityInvoiceProjects({entityId}:{entityId:string}) {
  const [items,setItems]=useState<EntityProjectSummary[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let alive=true,request:AbortController|undefined;
    function clear(){request?.abort();setItems([]);}
    async function load(){
      clear();setBusy(true);setMessage('');
      if(document.hidden)return;
      if(!navigator.onLine){setBusy(false);setMessage('Liga-te à Internet para consultar os projetos.');return;}
      const current=new AbortController();request=current;
      try{
        const r=await fetch('/api/contact-access/entity-projects?'+new URLSearchParams({kind:'entity',localId:entityId}),{cache:'no-store',signal:current.signal});
        if(!r.headers.get('Content-Type')?.includes('application/json'))throw Error('A consulta de projetos está indisponível.');
        const data=await r.json();if(!r.ok||!Array.isArray(data.items))throw Error(data.message||'Não foi possível consultar os projetos.');
        if(alive&&!current.signal.aborted)setItems(data.items);
      }catch(e){if(alive&&!current.signal.aborted)setMessage(e instanceof Error?e.message:'Consulta indisponível.');}
      finally{if(alive&&!current.signal.aborted)setBusy(false);}
    }
    void load();const events=['focus','pageshow','online','offline'];events.forEach(e=>window.addEventListener(e,load));window.addEventListener('pagehide',clear);document.addEventListener('visibilitychange',load);
    const timer=setInterval(()=>{if(!document.hidden)void load();},60000);
    return()=>{alive=false;request?.abort();clearInterval(timer);events.forEach(e=>window.removeEventListener(e,load));window.removeEventListener('pagehide',clear);document.removeEventListener('visibilitychange',load);};
  },[entityId,revision]);
  return <section aria-label="Projetos em que participa" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Projetos em que participa</h2><Button variant="outline" size="sm" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Atualizar projetos</Button></div>
    <p className="text-sm text-muted-foreground">Podes ver em que obras esta entidade participa. Para consultar os detalhes, precisas de acesso à obra.</p>
    {busy||message||!items.length?<p role="status">{busy?'A consultar projetos…':message||'Não há projetos associados a esta entidade no InvoiceStudio.'}</p>:<div className="grid gap-3 md:grid-cols-2">{items.map(p=><Card key={p.id}>
      <CardHeader><CardTitle className="text-base">{p.name}</CardTitle>{p.reference&&<p className="text-sm">Referência: {p.reference}</p>}</CardHeader>
      <CardContent>{p.access==='restricted'?<div className="space-y-2"><p className="flex items-center gap-2 text-sm"><LockKeyhole size={16} aria-hidden="true"/>Sem acesso aos detalhes</p><p className="text-sm text-muted-foreground">Pede ao responsável pela obra que te adicione em Seguidores. Se já segues a obra, liga a tua conta em <Link href="/projetos?conta=pessoal" className="underline">A minha conta InvoiceStudio</Link>.</p></div>:<Button asChild variant="outline"><Link href={'/projetos/'+encodeURIComponent(p.id)+(p.access==='followers'?'?acesso=seguidores':'')}>Abrir projeto</Link></Button>}</CardContent>
    </Card>)}</div>}
  </section>;
}
