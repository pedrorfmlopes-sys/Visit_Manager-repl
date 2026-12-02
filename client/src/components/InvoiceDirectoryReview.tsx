import {useEffect,useState} from 'react';
import {Link} from 'wouter';
import {Button} from '@/components/ui/button';
import {directoryIdentity,directoryStates,type DirectoryKind,type DirectoryPreview,type DirectoryReceipt} from '@shared/invoiceDirectoryReview';

async function review<T>(action:string,body:unknown,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/directory-review/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data=await response.json();
  if(!response.ok)throw Error(data.message||'Não foi possível consultar o InvoiceStudio.');
  return data;
}
const errorText=(error:unknown)=>error instanceof Error?error.message:'A verificação do InvoiceStudio está indisponível.';

export function DirectoryMatchNotice({kind,values}:{kind:DirectoryKind;values:Record<string,unknown>}){
  const payload=JSON.stringify(directoryIdentity(values,kind));
  const [answer,setAnswer]=useState<{key:string;result?:DirectoryPreview;error?:string}|null>(null);
  useEffect(()=>{
    const input=JSON.parse(payload);
    if(![input.name,input.email,input.taxId,input.phone].some(v=>v.trim().length>=2))return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const result=await review<DirectoryPreview>('candidates',{kind,identity:input},controller.signal);
        if(!controller.signal.aborted)setAnswer({key:payload,result});
      }catch(error){if(!controller.signal.aborted)setAnswer({key:payload,error:errorText(error)});}
    },400);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[kind,payload]);
  if(!answer||answer.key!==payload||answer.result?.enabled===false)return null;
  if(answer.error)return <p role="status" className="text-sm text-muted-foreground">Verificação do InvoiceStudio por concluir. {answer.error} Podes guardar a ficha no VM.</p>;
  return <div role="status" className="space-y-1 rounded-md border p-3 text-sm">
    {answer.result?.items.length?<><p className="font-medium">Possíveis fichas existentes no InvoiceStudio</p>
      <ul className="list-disc pl-5">{answer.result.items.map((item,index)=><li key={index}>{item.name}{item.reasons.length?' · '+item.reasons.join(', '):''}</li>)}</ul>
      <p>Se guardares, o administrador do InvoiceStudio poderá associar o pedido à ficha correta.</p></>:
      <p>Nenhuma correspondência visível com estes dados. O administrador do InvoiceStudio verifica o pedido antes da gravação definitiva.</p>}
  </div>;
}

export function MyDirectoryReviews({refresh}:{refresh:number}){
  const [items,setItems]=useState<{kind:DirectoryKind;localId:string;name:string;status:DirectoryReceipt['status']}[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    review<{items:typeof items}>('mine',{},controller.signal)
      .then(result=>{if(!controller.signal.aborted)setItems(result.items);})
      .catch(()=>{if(!controller.signal.aborted)setItems([]);});
    return ()=>controller.abort();
  },[refresh]);
  if(!items.length)return null;
  return <section className="space-y-2 rounded-md border p-4"><h2 className="font-semibold">Os meus pedidos ao InvoiceStudio</h2>
    <ul className="space-y-2">{items.map(item=><li key={item.kind+item.localId}>
      <Link className="underline" href={(item.kind==='entity'?'/entidades/':'/contactos/')+encodeURIComponent(item.localId)}>{item.name}</Link>
      {' · '+directoryStates[item.status]}</li>)}</ul></section>;
}

export function InvoiceDirectoryReview({kind,localId}:{kind:DirectoryKind;localId:string}){
  const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
  const [state,setState]=useState<{enabled:boolean;otherOwner?:boolean;alreadyLinked?:boolean;receipt?:DirectoryReceipt}|null>(null);
  const [preview,setPreview]=useState<DirectoryPreview|null>(null),[message,setMessage]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setState(null);setPreview(null);setMessage('');
    if(localId)review<{enabled:boolean;receipt?:DirectoryReceipt}>('status',{kind,localId},controller.signal)
      .then(result=>{if(!controller.signal.aborted)setState(result);})
      .catch(error=>{if(!controller.signal.aborted)setMessage(errorText(error));});
    return ()=>controller.abort();
  },[kind,localId,revision]);
  if(!localId||state?.enabled===false)return null;
  const receipt=state?.receipt;
  async function act(){
    setBusy(true);setMessage('');
    try{
      if(!preview){
        setPreview(await review<DirectoryPreview>('candidates',{kind,localId}));
      }else{
        const result=await review<{receipt:DirectoryReceipt}>('submit',{kind,localId,scope:preview.scope});
        setState({enabled:true,receipt:result.receipt});setPreview(null);
      }
    }catch(error){setMessage(errorText(error));setPreview(null);}finally{setBusy(false);}
  }
  return <section className="space-y-2 rounded-md border p-4" aria-label="Validação no InvoiceStudio">
    <h3 className="font-medium">Validação no InvoiceStudio</h3>
    {state?.alreadyLinked&&<p>Esta ficha já existe no InvoiceStudio.</p>}
    {state?.otherOwner&&<p>Outro utilizador do VM já acompanha o pedido desta ficha.</p>}
    {receipt&&<p role="status">{directoryStates[receipt.status]}{receipt.message?' · '+receipt.message:''}</p>}
    {message&&<p role="status">{message}</p>}
    {preview&&<div>{preview.items.length?<><p>Possíveis correspondências</p><ul>{preview.items.map((item,i)=><li key={i}>{item.name} · {item.reasons.join(', ')}</li>)}</ul></>:
      <p>Nenhuma ficha semelhante visível. O administrador volta a verificar no InvoiceStudio.</p>}</div>}
    <div className="flex flex-wrap gap-2">
      {state&&!state.otherOwner&&!state.alreadyLinked&&(!receipt||['local','needs_information'].includes(receipt.status))&&<Button type="button" disabled={busy} onClick={()=>void act()}>
        {preview?'Enviar pedido para aprovação':'Verificar se já existe no InvoiceStudio'}</Button>}
      <Button type="button" variant="outline" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Atualizar estado</Button>
      {!!message&&<Link className="underline" href="/projetos?conta=pessoal">A minha conta InvoiceStudio</Link>}
    </div>
  </section>;
}
