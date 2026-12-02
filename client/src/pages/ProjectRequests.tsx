import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import {projectPageUrl} from '@shared/publishedProjects';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RegistrationFields } from '@/components/RegistrationFields';
import { useAuth } from '@/hooks/useAuth';
import { registrationApi } from '@/lib/registrationApi';
import { finishDraft, listDrafts, newDraft, saveDraft, type Draft } from '@/lib/projectRequestDrafts';
import { registrationPayload, stateNames, type RegistrationForm, type RemoteRequest } from '@/lib/registrationForm';

type Candidate = {id:string;name:string;reference:string;reasons:string[]};
const errorText=(error:unknown)=>error instanceof Error?error.message:'Operação indisponível.';
async function asBase64(file:File):Promise<string> {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('Não foi possível ler o anexo.'));
    reader.readAsDataURL(file);
  });
}
function RequestWorkspace({owner}:{owner:string}) {
  const [definition,setDefinition]=useState<RegistrationForm|null>(null);
  const [drafts,setDrafts]=useState<Draft[]>([]),[remote,setRemote]=useState<RemoteRequest[]>([]);
  const [draft,setDraft]=useState<Draft|null>(null),[dirty,setDirty]=useState(false);
  const [candidates,setCandidates]=useState<Candidate[]|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [serviceMessage,setServiceMessage]=useState(''),[revision,setRevision]=useState(0);
  const [online,setOnline]=useState(navigator.onLine);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  useEffect(()=>{
    let active=true;
    listDrafts(owner).then(rows=>{if(active)setDrafts(rows);}).catch(e=>{if(active)setMessage(errorText(e));});
    return ()=>{active=false;};
  },[owner,revision]);
  useEffect(()=>{
    const abort=new AbortController();
    setRemote([]);setCandidates(null);setServiceMessage('');setDefinition(null);
    if(!online) {setServiceMessage('Sem ligação. Podes guardar o rascunho neste dispositivo.');return;}
    (async()=>{
      const form=await registrationApi<RegistrationForm>('form',{},undefined,abort.signal);
      if(abort.signal.aborted)return;
      setDefinition(form);
      try {
        const result=await registrationApi<{items:RemoteRequest[]}>('requests',{},form.scope,abort.signal);
        if(!abort.signal.aborted)setRemote(result.items);
      } catch(error) {
        if(!abort.signal.aborted)setServiceMessage(errorText(error));
      }
    })().catch(e=>{if(!abort.signal.aborted){setServiceMessage(errorText(e));setDefinition(null);}});
    return ()=>abort.abort();
  },[online,revision]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);

  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible' && !busy)setRevision(n=>n+1);};
    document.addEventListener('visibilitychange',refresh);
    return ()=>document.removeEventListener('visibilitychange',refresh);
  },[busy]);
  const visibleDrafts=drafts.filter(d=>(!definition || !d.scope || d.scope===definition.scope) &&
    !remote.some(r=>r.sourceId===d.sourceId && r.status!=='needs_information'));
  const scopeChanged=!!(draft?.scope && definition && draft.scope!==definition.scope);

  function open(d:Draft) {setDraft(d);setDirty(false);setCandidates(null);setMessage('');}
  function change(patch:Partial<Draft>) {
    setDraft(current=>current?{...current,...patch,idempotencyKey:crypto.randomUUID()}:current);
    setDirty(true);setCandidates(null);setMessage('');
  }
  async function persist(d:Draft) {
    const saved=await saveDraft(d);
    setDraft(saved);setDirty(false);setDrafts(await listDrafts(owner));return saved;
  }
  async function run(fn:()=>Promise<void>) {
    setBusy(true);setMessage('');
    try{await fn();}catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  }
  function bind(d:Draft) {
    if(!definition||!online)throw new Error('Liga-te ao InvoiceStudio para continuar.');
    if(d.scope && d.scope!==definition.scope)throw new Error('Este rascunho pertence a outra ligação pessoal.');
    return {...d,scope:definition.scope,definitionVersion:definition.definitionVersion};
  }
  async function resume(item:RemoteRequest) {
    if(!definition)return;
    const response=await registrationApi<{items:RemoteRequest[]}>('requests',{sourceId:item.sourceId},definition.scope);
    const detail=response.items.find(r=>r.sourceId===item.sourceId);
    if(!detail?.registration || detail.status!=='needs_information')throw Error('Atualiza a lista para consultar o estado deste pedido.');
    const local=drafts.find(d=>d.sourceId===item.sourceId);
    if(local?.revision===detail.revision){open(local);return;}
    const next=newDraft(owner,definition.scope,definition.definitionVersion);
    open({...next,sourceId:item.sourceId,revision:detail.revision,version:local?.version??0,registration:{...next.registration,...detail.registration},
      requestProtection:!!detail.requestProtection,lines:(detail.lines??[]).map(l=>({...l,id:l.catalogId,quantity:String(l.quantity)})),attachments:(detail.attachments??[]).map(a=>({key:a.attachmentId,filename:a.filename,attachmentId:a.attachmentId}))});
  }
  async function search(d:Draft) {
    const current=bind(d);
    if(!definition)return;
    if(current.lines.some(l=>!Number.isFinite(Number(l.quantity))||Number(l.quantity)<=0))throw Error('Indica uma quantidade positiva por artigo.');
    const result=await registrationApi<{items:Candidate[]}>('candidates',{registration:registrationPayload(current,definition)},current.scope);
    setDraft(current);setCandidates(result.items);
  }
  async function submit(d:Draft) {
    let current=bind(d);
    if(candidates===null || !definition || current.definitionVersion!==d.definitionVersion)throw Error('Pesquisa novamente as obras semelhantes.');
    current=await persist(current);
    for(const attachment of current.attachments.filter(a=>!a.attachmentId)) {
      const file=attachment.file;
      if(!file)throw Error('Volta a selecionar o anexo '+attachment.filename+'.');
      const upload=await registrationApi<{attachmentId:string}>('attachment',{sourceId:current.sourceId,filename:file.name,mimeType:file.type,
        dataBase64:await asBase64(file)},current.scope);
      current=await persist({...current,attachments:current.attachments.map(a=>a.key===attachment.key?{...a,attachmentId:upload.attachmentId}:a)});
    }
    const result=await registrationApi<{request:RemoteRequest}>('submit',{sourceId:current.sourceId,idempotencyKey:current.idempotencyKey,
      definitionVersion:current.definitionVersion,expectedRevision:current.revision,registration:registrationPayload(current,definition),
      lines:current.lines.map(l=>({catalogId:l.id,variantId:l.variantId,quantity:Number(l.quantity),unit:l.unit})),
      attachmentIds:current.attachments.map(a=>a.attachmentId),requestProtection:current.requestProtection},current.scope);
    if(result.request?.sourceId!==current.sourceId || result.request.status!=='submitted' || !result.request.id)
      throw Error('O InvoiceStudio não confirmou este pedido. Atualiza o estado ou repete o envio.');
    await finishDraft(current);
    setRemote(old=>[result.request,...old.filter(r=>r.sourceId!==result.request.sourceId)]);
    setDraft(null);setDirty(false);setCandidates(null);setRevision(n=>n+1);setMessage('Pedido enviado para aprovação no InvoiceStudio.');
  }
  function advance(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!draft)return;void run(()=>candidates===null?search(draft):submit(draft));
  }

  return <main className="mx-auto max-w-4xl space-y-5 p-4 pb-24">
    <Link href="/projetos" className="text-sm underline" onClick={event=>{if(dirty && !window.confirm('Sair sem guardar as alterações ao rascunho?'))event.preventDefault();}}>Voltar aos projetos</Link>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">Pedidos de projeto</h1>
      {!draft && <Button onClick={()=>open(newDraft(owner,definition?.scope,definition?.definitionVersion))}>Novo pedido</Button>}</div>
    {serviceMessage && <div role="status" className="space-y-2 rounded-md border p-3"><p>{serviceMessage}</p>
      {online && <div className="flex flex-wrap items-center gap-3"><Link className="underline" href="/projetos?conta=pessoal">A minha conta InvoiceStudio</Link>
        <Button type="button" variant="outline" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</Button></div>}</div>}
    {message && <p role="status" className="rounded-md border p-3">{message}</p>}
    {scopeChanged ? <div role="status" className="space-y-3 rounded-md border p-4"><p>A ligação pessoal mudou. Este rascunho pertence à conta anterior.</p>
      <Button variant="outline" onClick={()=>{setDraft(null);setDirty(false);}}>Voltar aos meus pedidos</Button></div> : draft ? <Card><CardHeader><CardTitle>{draft.revision?'Completar pedido':'Pedido de obra'}</CardTitle></CardHeader>
      <CardContent><form onSubmit={advance}><fieldset disabled={busy} className="space-y-5">
        <RegistrationFields draft={draft} definition={definition} online={online} change={change}/>
        {candidates!==null && <div className="space-y-2 rounded-md bg-muted p-4"><h2 className="font-semibold">Possíveis correspondências</h2>
          {candidates.length?<ul>{candidates.map(c=><li key={c.id}><strong>{c.name}</strong> {c.reference} <small>{c.reasons.join(' · ')}</small></li>)}</ul>:
            <p>Nenhuma correspondência visível na tua conta. O administrador volta a verificar no InvoiceStudio.</p>}</div>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!online||!definition?.permissions.canSubmit}>{candidates===null?'Pesquisar obras semelhantes':'Enviar para aprovação'}</Button>
          <Button type="button" variant="outline" onClick={()=>void run(async()=>{await persist(draft);setMessage('Rascunho guardado neste dispositivo.');})}>Guardar rascunho</Button>
          <Button type="button" variant="ghost" onClick={()=>{if(!dirty||window.confirm('Fechar sem guardar as alterações ao rascunho?')){setDraft(null);setDirty(false);setRevision(n=>n+1);}}}>Fechar</Button></div>
      </fieldset></form></CardContent></Card> : <>
      {!!visibleDrafts.length &&
        <Card><CardHeader><CardTitle>Rascunhos neste dispositivo</CardTitle></CardHeader><CardContent className="space-y-2">
          {visibleDrafts.map(d=><div key={d.sourceId} className="flex items-center justify-between gap-2">
            <span>{d.registration.name||'Rascunho sem nome'} · {new Date(d.savedAt).toLocaleDateString('pt-PT')}</span>
            <Button variant="outline" onClick={()=>open(d)}>Continuar rascunho</Button></div>)}</CardContent></Card>}
      <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Os meus pedidos</CardTitle>
        <Button size="sm" variant="outline" disabled={!online||busy} onClick={()=>setRevision(n=>n+1)}>Atualizar estado</Button></div></CardHeader><CardContent className="divide-y">
        {!remote.length&&!serviceMessage&&<p>{definition?'Sem pedidos submetidos.':'A consultar o InvoiceStudio…'}</p>}
        {remote.map(r=><article key={r.id} className="space-y-1 py-3"><h3 className="font-medium">{r.name||r.registration?.name||'Pedido de '+new Date(r.submittedAt).toLocaleDateString('pt-PT')}</h3>
          <p>{stateNames[r.status]}</p>{r.message && <p>{r.message}</p>}
          {r.status==='needs_information' && <Button variant="outline" disabled={busy} onClick={()=>void run(()=>resume(r))}>Responder ao pedido</Button>}
          {r.project?.id && <Link className="underline" href={projectPageUrl(r.project)}>Consultar a obra</Link>}
        </article>)}</CardContent></Card>
    </>}
  </main>;
}
export default function ProjectRequestsPage(){
  const {user}=useAuth();
  if(!user?.empresaId)return <p>Entra no Visit Manager para consultar os teus pedidos.</p>;
  const owner=JSON.stringify([user.empresaId,user.id]);
  return <RequestWorkspace key={owner} owner={owner}/>;
}
