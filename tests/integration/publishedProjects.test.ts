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
    assert.equal(req.body.entityId,'A');
    res.json({items:[{id:'locked',name:'Obra sem partilha',reference:'L-1',description:'PRIVATE',objects:[pdf]},
      {id:'obra',name:'Obra identificada',reference:'A-1',status:'private'}]});
  });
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
    app.use((req:any,_res,next)=>{req.session={user:{id:'sales'}};next();});
    const {setupInvoiceStudio}=await import('../../server/integrations/invoiceStudio');
    setupInvoiceStudio(app);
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
