import { useEffect, useState } from 'react';
import { registrationApi } from '@/lib/registrationApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RegistrationArticles } from './RegistrationArticles';
import { answerFor, type RegistrationForm } from '@/lib/registrationForm';
import type { Draft, RegistrationData } from '@/lib/projectRequestDrafts';

type Props = {draft:Draft;definition:RegistrationForm|null;online:boolean;change:(patch:Partial<Draft>)=>void};
const selectStyle='block w-full rounded-md border bg-background p-2';
const grid='grid gap-4 sm:grid-cols-2';

function SimilarProjectNotice({registration,scope}:{registration:RegistrationData;scope?:string}){
  const {name,city,reference,entityId,contactName,contactEmail}=registration;
  const identity=JSON.stringify({name,city,reference,entityId,contactName,contactEmail});
  const [last,setLast]=useState<{key:string;names:string[]}|null>(null);
  useEffect(()=>{
    if(!scope || !Object.values(JSON.parse(identity) as Record<string,string>).some(value=>value.trim().length>=2))return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const result=await registrationApi<{items:{name:string;reference:string}[]}>('candidates',{registration:JSON.parse(identity)},scope,controller.signal);
        if(!controller.signal.aborted)setLast({key:scope+identity,names:result.items.map(i=>[i.name,i.reference].filter(Boolean).join(' · '))});
      }catch{if(!controller.signal.aborted)setLast(null);}
    },500);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[identity,scope]);
  if(!scope || last?.key!==scope+identity || !last.names.length)return null;
  return <div role="status" className="space-y-1 rounded-md border p-3 text-sm"><p className="font-medium">Já existem obras com dados semelhantes</p>
    <ul className="list-disc pl-5">{last.names.map((name,i)=><li key={i}>{name}</li>)}</ul>
    <p>O administrador do InvoiceStudio pode associar o teu pedido a uma destas obras.</p></div>;
}

export function RegistrationFields({draft,definition,online,change}:Props) {
  const [otherBrand,setOtherBrand]=useState('');
  const [fileError,setFileError]=useState('');
  const data=draft.registration, protection=draft.requestProtection;
  const setField=(key:string,value:RegistrationData[string])=>change({registration:{...data,[key]:value}});
  const label=(key:string,fallback:string)=>definition?.fields.find(f=>f.key===key)?.label || fallback;
  function textField(key:string,fallback:string,type='text',required=false) {
    const field=definition?.fields.find(f=>f.key===key);
    const mandatory=required || !!field?.required;
    const value=String(data[key] || '');
    return <label key={key} className="block space-y-1">
      <span>{field?.label||fallback}{mandatory?' *':''}</span>
      {field?.type==='textarea' || key==='notes' ? <textarea className={selectStyle} required={mandatory} maxLength={field?.maxLength}
        value={value} onChange={event=>setField(key,event.target.value)}/> :
        <Input type={type==='email'?'email':field?.type||type} required={mandatory} maxLength={field?.maxLength}
          max={key==='workSince'?new Date().toISOString().slice(0,7):undefined}
          value={value} onChange={event=>setField(key,event.target.value)}/>}
    </label>;
  }
  const toggle=(key:'brands'|'workTypes',value:string)=>setField(key,data[key].includes(value)?data[key].filter(i=>i!==value):[...data[key],value]);
  const check=(key:'brands'|'workTypes',item:string)=><label key={item} className="flex items-center gap-2">
    <input type="checkbox" checked={data[key].includes(item)} onChange={()=>toggle(key,item)}/>{item}</label>;
  return <div className="space-y-5">
    <SimilarProjectNotice registration={data} scope={online?definition?.scope:undefined}/>
    <div className={grid}>{textField('name','Nome do projeto','text',true)}{textField('city','Localidade','text',true)}
      {definition && <label>{label('phase','Fase do projeto')}<select className={selectStyle} value={data.phase} onChange={e=>setField('phase',e.target.value)}>
        {definition.phases.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}</select></label>}
      {textField('reference','Referência própria')}
      {definition && <label>{label('entityId','Distribuidor')}{protection?' *':''}<select className={selectStyle} required={protection} value={data.entityId} onChange={e=>setField('entityId',e.target.value)}>
        <option value="">Associar mais tarde</option>{definition.entities.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>}
    </div>
    {!definition && <p role="status">Os restantes campos e a pesquisa de artigos ficam disponíveis quando o InvoiceStudio responder.</p>}
    {definition && <>
      <fieldset className="space-y-2"><legend className="font-medium">Marcas em que participa</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">{Array.from(new Set([...definition.brands,...data.brands])).map(b=>check('brands',b))}</div>
        <div className="flex flex-wrap gap-2"><Input aria-label="Outra marca" className="max-w-xs" maxLength={120} value={otherBrand} placeholder="Outra marca" onChange={e=>setOtherBrand(e.target.value)}/>
          <Button type="button" variant="outline" disabled={!otherBrand.trim()} onClick={()=>{const entered=otherBrand.trim();
            if(!data.brands.some(b=>b.toLocaleLowerCase()===entered.toLocaleLowerCase()))setField('brands',[...data.brands,entered]);setOtherBrand('');}}>Adicionar marca</Button></div>
      </fieldset>
      <label className="flex items-center gap-2"><input type="checkbox" disabled={!definition.permissions.canRequestProtection} checked={protection} onChange={e=>change({requestProtection:e.target.checked})}/>Quero pedir proteção</label>
      {protection && <div className="space-y-2"><p>O distribuidor confirma a declaração na sua área do InvoiceStudio. A proteção é analisada separadamente.</p>
        <details><summary className="cursor-pointer">Ler a declaração do distribuidor</summary><p className="py-2">{definition.declaration.text}</p></details></div>}
      <details className="space-y-4 rounded-md border p-4" key={protection?'protecao':'simples'} open={protection || undefined}>
        <summary className="cursor-pointer font-medium">Completar informação da obra</summary>
        <div className={grid}>{textField('contactName','Nome do contacto','text',protection)}{textField('contactEmail','Email para resposta','email',protection)}</div>
        {definition.detailFields.filter(f=>f.key!=='articles').map(field=>{
          const answer=answerFor(data,field.key);
          return <div key={field.key} className={grid}><label>{field.label} — informação
            <select className={selectStyle} value={answer.status} onChange={e=>setField(field.key,{...answer,status:e.target.value as typeof answer.status})}>
              <option value="known">Tenho esta informação</option><option value="unknown">Ainda desconhecido</option>{field.allowNA&&<option value="na">Não aplicável</option>}</select></label>
            <label>{answer.status==='known'?field.label:'Motivo'}<Input required={protection} type={answer.status==='known' && field.type==='month'?'month':'text'}
              maxLength={answer.status==='known'?4000:1000} value={answer.status==='known'?answer.value:answer.reason} onChange={e=>setField(field.key,{...answer,[answer.status==='known'?'value':'reason']:e.target.value})}/></label></div>;
        })}
        <fieldset className="space-y-2"><legend className="font-medium">Trabalho desenvolvido</legend>
          <div className="flex flex-wrap gap-3">{definition.workOptions.map(w=>check('workTypes',w))}</div>
          <div className={grid}>{textField('workSince','Desde quando acompanha o projeto?','month',protection)}{textField('workingWith','Com quem está a trabalhar?','text',protection)}</div>
          {textField('workDescription','Descrição do trabalho','text',protection&&data.workTypes.includes('Outro'))}
        </fieldset>
        {textField('notes','Observações')}
        <label className="block">Anexos opcionais<Input type="file" multiple accept={definition.attachmentPolicy.mimeTypes.join(',')} onChange={e=>{
          const files=Array.from(e.target.files??[]);e.target.value='';
          if(files.length+draft.attachments.length>definition.attachmentPolicy.maxFiles){setFileError('Atingiste o limite de anexos deste pedido.');return;}
          if(files.some(f=>!f.size||f.size>definition.attachmentPolicy.maxBytes||!definition.attachmentPolicy.mimeTypes.includes(f.type))){
            setFileError('Verifica o tamanho e o formato de cada anexo.');return;}
          setFileError('');change({attachments:[...draft.attachments,...files.map(file=>({key:crypto.randomUUID(),filename:file.name,file}))]});
        }}/></label>
        {fileError && <p role="alert">{fileError}</p>}
        {draft.attachments.map(a=><p key={a.key}>{a.filename} <Button size="sm" type="button" variant="outline"
          onClick={()=>change({attachments:draft.attachments.filter(item=>item.key!==a.key)})}>Retirar anexo</Button></p>)}
      </details>
      <fieldset className="space-y-3 rounded-md border p-4"><legend className="px-1 font-medium">Artigos e quantidades</legend>
        <label className="flex items-center gap-2"><input type="checkbox" checked={answerFor(data,'articles').status==='unknown'}
          disabled={draft.lines.length>0} onChange={e=>setField('articles',{...answerFor(data,'articles'),status:e.target.checked?'unknown':'known'})}/>Artigos ainda desconhecidos</label>
        {answerFor(data,'articles').status==='unknown' ? <label>Motivo<Input maxLength={1000} value={answerFor(data,'articles').reason} required={protection}
          onChange={e=>setField('articles',{...answerFor(data,'articles'),reason:e.target.value})}/></label> :
          <div className="space-y-3"><label className="block">Indicações sobre os artigos (opcional)
            <textarea className={selectStyle} maxLength={4000} value={answerFor(data,'articles').value} onChange={e=>setField('articles',{...answerFor(data,'articles'),value:e.target.value})}/></label>
            <RegistrationArticles scope={definition.scope} lines={draft.lines} disabled={!online || !definition.permissions.canUseCatalog} onChange={lines=>change({lines})}/></div>}
      </fieldset>
    </>}
  </div>;
}
