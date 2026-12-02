import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import pg from 'pg';
import { ensureContactAccessSchema, ContactAccessService } from '../../server/contactAccessService';
import { importInvoiceDirectory } from '../../server/invoiceDirectoryImport';
import { encryptSecret } from '../../server/secretCrypto';

async function serve(app: express.Express) {
  const server=createServer(app);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const addr=server.address();
  assert.ok(addr && typeof addr!=='string');
  return {url:'http://127.0.0.1:'+addr.port,close:()=>new Promise<void>(resolve=>server.close(()=>resolve()))};
}

test('published projects apply the sales user grants to the list, detail, client card and downloads',async()=>{
  const database=new URL(process.env.CONTACT_ACCESS_TEST_DATABASE_URL!);
  assert.ok(database.hostname==='127.0.0.1' && database.pathname==='/visit_manager_test' || database.hostname==='db');
  const schema='published_'+randomUUID().replaceAll('-','');
  const setup=new pg.Pool({connectionString:database.href});
  await setup.query('CREATE SCHEMA '+schema);
  Object.assign(process.env,{DATABASE_URL:database.href,DATABASE_SCHEMA:schema,DATABASE_DRIVER:'pg',CONTACT_ACCESS_V2:'true',INTEGRATION_LAB:'true',APP_ENCRYPTION_KEY:'published-projects-lab'});
  const {pool}=await import('../../server/db');
  const service=new ContactAccessService(pool);
  const sourceIdentity={connectionId:'test',organizationId:'org',workspaceId:'workspace'};
  const invoice=express();
  invoice.use(express.json());
  invoice.get('/integrations/visit-manager/v1/status',(_req,res)=>{res.json({sourceIdentity});});
  let whileReading: (()=>Promise<void>)|undefined;
  const pdf={base64:'cGRm',mediaType:'application/pdf',originalName:'conjunto.pdf'};
  invoice.post('/integrations/visit-manager/v1/contact-projects',async(req,res)=>{
    const keys=req.body.contacts.map((c:any)=>c.id);
    if(whileReading) await whileReading();
    const shared=keys.includes('A') && keys.includes('B');
    if(req.body.download) {
      if(shared && req.body.projectId==='obra' && req.body.download==='joint') res.json(pdf);
      else res.status(404).json({error:'Documento indisponível.'});
      return;
    }
    // Fixture of the published Invoice interface. Extra data is deliberately not part of the Visit response contract.
    const participants=[{kind:'entity',id:'A',role:'Revendedor'},{kind:'entity',id:'B',role:'Arquiteto'}];
    const single={id:'only-a',title:'Proposta A',type:'proposal',status:'accepted',downloadable:false};
    const joint={id:'joint',title:'Documento de ambos',type:'document',status:'',downloadable:true};
    res.json({items:keys.length?[{id:'obra',name:'Obra partilhada',status:'active',phase:'Execução',totalUnfiltered:91,
      participants,objects:[...(keys.includes('A')?[single]:[]),...(shared?[joint]:[])]}]:[]});
  });
  invoice.post('/integrations/visit-manager/v1/entity-projects',(req,res)=>{
    const ids=req.body.entityIds || [req.body.entityId];
    const items=[];
    if(req.body.all || ids.includes('A'))items.push({id:'locked',name:'Obra sem partilha',reference:'L-1',description:'PRIVATE',objects:[pdf]},
      {id:'obra',name:'Obra identificada',reference:'A-1',status:'private'});
    if(req.body.all || ids.includes('B'))items.push({id:'only-b',name:'Obra reservada B',reference:'B-9',description:'PRIVATE'});
    res.json({items});
  });
  invoice.post('/integrations/visit-manager/v1/followed-projects',(_req,res)=>res.json({items:[
    {id:'obra',name:'Obra identificada',status:'active',followingScope:'Obra',participants:[],objects:[]},
    {id:'followed-only',name:'Obra seguida fora da carteira',status:'active',followingScope:'Obra',participants:[],objects:[],privateAmount:999},
  ]}));
  const registrationCalls:string[]=[];
  invoice.post('/integrations/visit-manager/v1/registration-:action',(req,res)=>{
    assert.equal(req.get('X-Visit-Account'),'fictitious-account-token');
    assert.equal(req.get('X-Visit-Company'),'org');
    const action=req.params.action;
    registrationCalls.push(action);
    if(action==='form')return res.json({contract:'invoice-registration/v1',entities:[{id:'A',name:'Empresa A'},{id:'B',name:'Empresa B'}]});
    if(action==='catalog')return res.json({items:[{id:'art',variantId:'azul',brand:'Marca',reference:'ART',description:'Azul',unit:'m²',price:999}],hasMore:false});
    if(action==='candidates')return res.json({items:['obra','only-b','locked'].map(id=>({id,name:'Projeto '+id,reference:'',reasons:['Morada semelhante']}))});
    if(action==='submit')return res.json({request:{id:'req',status:'submitted',revision:1,submittedAt:'2026-12-02',updatedAt:'2026-12-02',message:'',
      sourceId:req.body.sourceId==='broken-receipt'?'other':req.body.sourceId}});
    if(action==='requests')return res.json({items:[{id:'req',sourceId:'draft',status:'approved_associated',project:{id:'only-b',name:'Nome reservado'}}]});
    return res.sendStatus(404);
  });
  const directoryReceipts=new Map<string,any>(),directoryCalls:string[]=[];
  let interruptDelivery=false;
  invoice.post('/integrations/visit-manager/v1/directory-:action',(req,res)=>{
    assert.equal(req.get('X-Visit-Account'),'fictitious-account-token');
    directoryCalls.push(req.params.action);
    const input=req.body;
    if(req.params.action==='candidates'){
      assert.ok(!input.visibleEntityIds.includes('B'));
      return res.json({contract:'invoice-directory/v1',entities:[
        {id:'A',name:'Empresa A',reasons:['NIF']},{id:'B',name:'Reservada',reasons:['Telefone']}],contacts:[],reviewRequired:true});
    }
    if(req.params.action==='requests')return res.json({items:directoryReceipts.has(input.sourceId)?[directoryReceipts.get(input.sourceId)]:[]});
    if(req.params.action==='submit'){
      if(interruptDelivery)return res.status(503).json({error:'Ligação temporariamente indisponível.'});
      if(input.kind==='contact'){assert.equal(input.entity,undefined);assert.equal(input.contact.mobile,'918111222');}
      const row={id:'review-'+input.sourceId,sourceId:input.sourceId,status:'submitted',kind:input.kind,revision:(input.expectedRevision||0)+1};
      directoryReceipts.set(input.sourceId,row);
      return res.json({request:row});
    }
    return res.sendStatus(404);
  });
  let currentUser='sales';
  const remote=await serve(invoice);
  let visit: Awaited<ReturnType<typeof serve>>|undefined;
  try {
    process.env.INVOICE_ALLOWED_ORIGINS=remote.url;
    for (const file of (await fs.readdir('migrations')).filter(f=>f.endsWith('.sql')).sort()) {
      await pool.query((await fs.readFile('migrations/'+file,'utf8')).replaceAll('"public".','"'+schema+'".'));
    }
    await pool.query("INSERT INTO empresas(id,nome) VALUES('org','Empresa de ensaio')");
    await pool.query("INSERT INTO users(id,email,role,empresa_id,ativo) VALUES('admin','admin@example.test','admin','org',true),('sales','sales@example.test','agent','org',true)");
    await ensureContactAccessSchema(pool);
    const entities=['A','B'].map(id=>({id,partner_id:null,legal_name:'Empresa '+id,trading_name:'',tax_id:'',country_code:'PT',
      email:'',phone:'',website:'',status:'active',updated_at:'2026-12-01'}));
    await importInvoiceDirectory(pool,'org',{entities,contacts:[],assignments:[]},JSON.stringify({origin:remote.url,...sourceIdentity}));
    await pool.query("INSERT INTO invoice_connections(empresa_id,enabled,base_url,token_encrypted) VALUES('org',true,$1,$2)",[remote.url,encryptSecret('test-token')]);
    const local=Object.fromEntries((await pool.query('SELECT source_id,local_id FROM invoice_directory_records')).rows.map(r=>[r.source_id,r.local_id]));
    const app=express();
    app.use(express.json());
    app.use((req:any,_res,next)=>{req.session={user:{id:currentUser}};next();});
    const {setupInvoiceStudio}=await import('../../server/integrations/invoiceStudio');
    setupInvoiceStudio(app);
    const {registerContactAccessRoutes}=await import('../../server/routes/crm/contactAccessRoutes');
    await registerContactAccessRoutes(app);
    (await import('../../server/routes/crm/entidadesRoutes')).registerEntidadesRoutes(app);
    (await import('../../server/routes/crm/contactosRoutes')).contactosRoutes(app);
    visit=await serve(app);
    const endpoint=visit.url+'/api/contact-access/invoice-projects';
    const read=async(suffix='')=>{
      const response=await fetch(endpoint+suffix);
      assert.equal(response.status,200);assert.match(response.headers.get('cache-control')!,/no-store/);
      return (await response.json()).items;
    };
    const download='?projectId=obra&objectType=document&download=joint';
    assert.deepEqual(await read(),[]);
    await service.grant('admin','sales','entity',local.A,'granted');
    const indexUrl=visit.url+'/api/contact-access/entity-projects?kind=entity&localId='+local.A;
    const indexResponse=await fetch(indexUrl);assert.equal(indexResponse.status,200);
    assert.match(indexResponse.headers.get('cache-control')!,/no-store/);
    assert.deepEqual(await indexResponse.json(),{items:[
      {id:'locked',name:'Obra sem partilha',reference:'L-1',access:'restricted'},
      {id:'obra',name:'Obra identificada',reference:'A-1',access:'contacts'},
    ]});
    assert.equal((await fetch(indexUrl+'&download=joint')).status,400);
    assert.equal((await fetch(visit.url+'/api/contact-access/entity-projects?kind=entity&localId='+local.B)).status,404);
    const portfolioUrl=visit.url+'/api/contact-access/project-cards';
    const portfolio=async()=>{const r=await fetch(portfolioUrl);assert.equal(r.status,200);assert.match(r.headers.get('cache-control')!,/no-store/);return r.json();};
    const first=await portfolio();assert.deepEqual(first.items.map((p:any)=>p.id),['locked','obra']);assert.equal(first.isAdmin,false);assert.equal(first.invoiceUrl,undefined);
    assert.equal((await fetch(portfolioUrl+'?all=true')).status,400);
    currentUser='admin';const adminList=await portfolio();assert.equal(adminList.isAdmin,true);assert.equal(adminList.invoiceUrl,remote.url);assert.deepEqual(adminList.items.map((p:any)=>p.id),['locked','obra','only-b']);
    whileReading=async()=>{whileReading=undefined;await pool.query("UPDATE users SET role='agent' WHERE id='admin'");};
    const demoted=await fetch(portfolioUrl);assert.equal(demoted.status,409);assert.doesNotMatch(await demoted.text(),/Obra|PRIVATE|B-9/);
    await pool.query("UPDATE users SET role='admin' WHERE id='admin'");
    currentUser='sales';
    await pool.query('INSERT INTO invoice_user_accounts(empresa_id,user_id,source_identity,token_encrypted) VALUES($1,$2,$3,$4)',['org','sales',JSON.stringify({origin:remote.url,...sourceIdentity}),encryptSecret('fictitious-account-token')]);
    const combined=await portfolio();assert.deepEqual(combined.items.map((p:any)=>p.id),['locked','obra','followed-only']);assert.equal(combined.items.find((p:any)=>p.id==='obra').access,'followers');
    for(const item of combined.items)assert.deepEqual(Object.keys(item).sort(),['access','id','name','reference']);
    const visitUrl=visit.url;
    const post=(path:string,data:unknown)=>fetch(visitUrl+'/api/'+path,{method:'POST',
      headers:{Origin:visitUrl,'Content-Type':'application/json'},body:JSON.stringify(data)});
    const entityResponse=await post('entidades',{nome:'Novo nome VM',nif:'500000001',cidade:'Porto'});
    assert.equal(entityResponse.status,200);
    const orgDraft=await entityResponse.json();
    assert.ok(orgDraft.id);assert.equal(orgDraft.invoiceReview.status,'submitted',JSON.stringify(orgDraft));
    assert.deepEqual(orgDraft.invoiceReview.matches,['Empresa A']);
    assert.deepEqual(directoryCalls.slice(-2),['candidates','submit']);
    const imported={kind:'entity',localId:local.A};
    assert.equal((await (await post('directory-review/status',imported)).json()).alreadyLinked,true);
    const importScope=(await (await post('directory-review/candidates',imported)).json()).scope;
    assert.equal((await post('directory-review/submit',{...imported,scope:importScope})).status,409);
    const requestId='directory-review:entity:'+orgDraft.id;
    assert.equal(directoryReceipts.size,1);
    const chosen={kind:'entity',localId:orgDraft.id};
    const directoryCheck=await (await post('directory-review/candidates',chosen)).json();
    assert.doesNotMatch(JSON.stringify(directoryCheck),/Reservada/);
    const again=await (await post('directory-review/submit',{...chosen,scope:directoryCheck.scope})).json();
    assert.equal(again.receipt.status,'submitted');assert.equal(directoryCalls.filter(c=>c==='submit').length,1);
    assert.equal((await post('directory-review/decision',{...chosen,decision:'approve'})).status,404);
    directoryReceipts.set(requestId,{...directoryReceipts.get(requestId),revision:2,status:'approved',entity:{id:'B'}});
    const approved=await (await post('directory-review/status',chosen)).json();
    assert.equal(approved.receipt.status,'approved');assert.equal(approved.receipt.entity,undefined);
    assert.equal(await service.allowed('sales','entity',local.B),false);
    const mine=await (await post('directory-review/mine',{})).json();
    assert.equal(mine.items.find((i:any)=>i.localId===orgDraft.id)?.status,'approved');
    interruptDelivery=true;
    const person=await (await post('contactos',{nome:'Pessoa autónoma',telemovel:'918111222'})).json();
    assert.ok(person.id,JSON.stringify(person));assert.equal(person.invoiceReview.status,'local');
    const personChoice={kind:'person',localId:person.id};
    const personScope=(await (await post('directory-review/candidates',personChoice)).json()).scope;
    await pool.query('UPDATE contactos SET nome=$1 WHERE id=$2',['Nome corrigido',person.id]);
    interruptDelivery=false;
    const sentPerson=await (await post('directory-review/submit',{...personChoice,scope:personScope})).json();
    assert.equal(sentPerson.receipt?.status,'submitted',JSON.stringify(sentPerson));
    const personKey='directory-review:person:'+person.id;
    directoryReceipts.set(personKey,{...directoryReceipts.get(personKey),status:'needs_information',revision:2,message:'Confirmar nome'});
    assert.equal((await (await post('directory-review/status',personChoice)).json()).receipt.status,'needs_information');
    const supplemented=await (await post('directory-review/submit',{...personChoice,scope:personScope})).json();
    assert.equal(supplemented.receipt.revision,3);assert.equal(directoryReceipts.size,2);
    currentUser='admin';
    assert.equal((await (await post('directory-review/status',chosen)).json()).otherOwner,true);
    assert.equal((await post('integrations/invoice-studio/directory',{entityId:orgDraft.id})).status,409);
    const {deliverInvoiceJob}=await import('../../server/integrations/invoiceStudio');
    await pool.query("INSERT INTO invoice_jobs(id,empresa_id,source_id,kind,payload) VALUES('legacy-test','org','old','contact','{}')");
    await assert.rejects(deliverInvoiceJob('org','legacy-test'),{status:409});
    currentUser='sales';
    const register=(action:string,data:unknown,scope?:string)=>fetch(visitUrl+'/api/project-requests/'+action,{
      method:'POST',headers:{Origin:visitUrl,'Content-Type':'application/json',...(scope?{'X-Visit-Registration-Scope':scope}:{})},body:JSON.stringify(data),
    });
    const formResponse=await register('form',{});
    assert.equal(formResponse.status,200);assert.match(formResponse.headers.get('cache-control')!,/no-store/);
    const form=await formResponse.json();
    assert.deepEqual(form.entities.map((e:any)=>e.id),['A']);assert.match(form.scope,/^[a-f0-9]{64}$/);
    const searchResponse=await register('candidates',{registration:{entityId:'A'}},form.scope);
    assert.equal(searchResponse.status,200);
    const candidates=await searchResponse.json();
    assert.deepEqual(candidates.items.map((row:any)=>row.id),['obra','locked']);
    assert.deepEqual(candidates.items[1].reasons,[]);
    const productResponse=await register('catalog',{query:'Azul'},form.scope);
    assert.equal(productResponse.status,200);
    const product=(await productResponse.json()).items[0];
    assert.equal(product.unit,'m²');assert.equal(product.price,undefined);
    const submission={sourceId:'draft',idempotencyKey:'first',definitionVersion:'v1',registration:{name:'Obra de ensaio',city:'Porto',entityId:'A'},
      lines:[{catalogId:'art',variantId:'azul',quantity:2.5,unit:'m²'}],requestProtection:false};
    const save=await register('submit',submission,form.scope);
    assert.equal(save.status,200);assert.equal((await save.json()).request.status,'submitted');
    assert.deepEqual(registrationCalls.slice(-2),['candidates','submit']);
    assert.equal((await register('submit',{...submission,sourceId:'broken-receipt'},form.scope)).status,502);
    assert.equal((await register('submit',{...submission,registration:{entityId:'B'}},form.scope)).status,403);
    const history=await register('requests',{},form.scope);assert.doesNotMatch(await history.text(),/Nome reservado|only-b/);
    assert.equal((await register('decision',{},form.scope)).status,404);
    currentUser='admin';
    assert.equal((await fetch(visitUrl+'/api/integrations/invoice-studio/projects',{method:'POST',headers:{Origin:visitUrl,'Content-Type':'application/json'},body:JSON.stringify({name:'Nome de ensaio'})})).status,409);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_projects')).rows[0].n,0);
    currentUser='sales';
    await pool.query("DELETE FROM invoice_user_accounts WHERE user_id='sales'");
    const unlinked=await (await post('contact-access/submissions',{kind:'entity',name:'Sem ligação pessoal'})).json();
    assert.equal(unlinked.state,'created');assert.equal(unlinked.invoiceReview.status,'local');
    assert.equal((await (await post('directory-review/status',{kind:'entity',localId:unlinked.id})).json()).receipt.status,'local');
    whileReading=async()=>{whileReading=undefined;await service.grant('admin','sales','entity',local.A,'revoked');};
    const lostPortfolio=await fetch(portfolioUrl);assert.equal(lostPortfolio.status,409);assert.doesNotMatch(await lostPortfolio.text(),/Obra|PRIVATE|L-1/);
    await service.grant('admin','sales','entity',local.A,'granted');
    const justA=await read();
    assert.deepEqual(justA[0].participants,[{kind:'entity',id:local.A,name:'Empresa A',role:'Revendedor'}]);
    assert.deepEqual(justA[0].objects.map((d:any)=>d.id),['only-a']);
    assert.equal('totalUnfiltered' in justA[0],false);
    assert.deepEqual(await read('?projectId=obra'),justA);
    assert.deepEqual(await read('?kind=entity&localId='+local.A),justA);
    assert.deepEqual(await read('?kind=entity&localId='+local.B),[]);
    assert.deepEqual(await read('?projectId=other'),[]);
    assert.equal((await fetch(endpoint+download)).status,404);
    assert.equal((await fetch(visit.url+'/api/integrations/invoice-studio/projects')).status,403);
    await service.grant('admin','sales','entity',local.B,'granted');
    assert.equal((await read('?projectId=obra'))[0].participants.length,2);
    assert.equal((await read('?kind=entity&localId='+local.B))[0].objects.length,2);
    assert.equal(await (await fetch(endpoint+download)).text(),'pdf');
    whileReading=async()=>{whileReading=undefined;await service.grant('admin','sales','entity',local.B,'revoked');};
    const changed=await fetch(endpoint+download);
    assert.equal(changed.status,409);assert.doesNotMatch(await changed.text(),/conjunto|Empresa B|cGRm/);
    assert.deepEqual(await read(),justA);
    whileReading=async()=>{whileReading=undefined;await service.grant('admin','sales','entity',local.A,'revoked');};
    const revokedIndex=await fetch(indexUrl);assert.equal(revokedIndex.status,409);
    assert.doesNotMatch(await revokedIndex.text(),/Obra|PRIVATE|L-1/);
    assert.equal((await fetch(indexUrl)).status,404);
    await service.grant('admin','sales','entity',local.A,'revoked');
    assert.deepEqual(await read('?projectId=obra'),[]);
  } finally {
    await visit?.close();await remote.close();await pool.end();
    await setup.query('DROP SCHEMA '+schema+' CASCADE');await setup.end();
  }
});
