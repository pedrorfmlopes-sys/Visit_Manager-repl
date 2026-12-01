import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type Settings = {enabled:boolean; baseUrl:string; publicUrl:string; hasToken:boolean; autoSync:boolean};
const endpoint='/api/integrations/invoice-studio/';

export function InvoiceConnectionSettings() {
  const [settings,setSettings]=useState<Settings|null>(null);
  const [token,setToken]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const request=new AbortController();
    fetch(endpoint+'settings',{signal:request.signal,cache:'no-store'}).then(async r=>{
      if(!r.ok)throw Error('Não foi possível consultar a ligação.');
      const current=await r.json();
      if(!request.signal.aborted)setSettings(current);
    }).catch(e=>{if(!request.signal.aborted)setMessage(e.message);});
    return ()=>request.abort();
  },[]);
  async function submit(save:boolean) {
    if(!settings)return;
    setBusy(true);setMessage('');
    try {
      const response=await fetch(endpoint+(save?'settings':'test'),{
        method:save?'PUT':'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(save?{...settings,token}:{}),
      });
      const data=await response.json();
      if(!response.ok)throw Error(data.message || 'Ligação indisponível.');
      if(save){setSettings({...settings,hasToken:settings.hasToken || Boolean(token)});setToken('');}
      setMessage(save?'Configuração guardada.':'Ligação validada.');
    }catch(e){setMessage(e instanceof Error?e.message:'Ligação indisponível.');}
    finally{setBusy(false);}
  }
  return <Card><CardHeader><CardTitle>InvoiceStudio</CardTitle></CardHeader><CardContent className="space-y-3">
    {settings && <fieldset className="space-y-3" disabled={busy}>
      <label className="flex items-center gap-2"><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/>Ativar InvoiceStudioClean</label>
      <label className="block">Endereço do servidor<Input value={settings.baseUrl} onChange={e=>setSettings({...settings,baseUrl:e.target.value})}/></label>
      <label className="block">Endereço para abrir no navegador<Input value={settings.publicUrl} onChange={e=>setSettings({...settings,publicUrl:e.target.value})}/></label>
      <label className="block">Chave da integração<Input type="password" autoComplete="new-password" value={token} placeholder={settings.hasToken?'Chave guardada. Deixa vazio para manter.':''} onChange={e=>setToken(e.target.value)}/></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={settings.autoSync} onChange={e=>setSettings({...settings,autoSync:e.target.checked})}/>Repetir automaticamente os envios pendentes</label>
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>submit(true)}>Guardar ligação</Button>
        <Button type="button" variant="outline" disabled={!settings.enabled} onClick={()=>submit(false)}>Testar ligação</Button>
        {settings.publicUrl && <Button asChild variant="outline"><a href={settings.publicUrl} target="_blank" rel="noreferrer">Abrir InvoiceStudio</a></Button>}</div>
    </fieldset>}
    <p role="status">{message || (!settings?'A consultar ligação…':'')}</p>
  </CardContent></Card>;
}
