import { expect, test } from '@playwright/test';

test.use({serviceWorkers:'block'});
test.beforeEach(async({page})=>{await page.route('https://fonts.**',route=>route.abort());});

test('a project request keeps its draft, native article, attachment and retry identity until Invoice confirms',async({page})=>{
  const scope='a'.repeat(64);
  const form={contract:'invoice-registration/v1',scope,definitionVersion:'v1',
    permissions:{canSubmit:true,canRequestProtection:true,canUseCatalog:true},actor:{kind:'internal',canAcceptDeclaration:false},
    fields:[{key:'name',label:'Nome do projeto',required:true},{key:'city',label:'Localidade',required:true}],
    detailFields:[{key:'articles',label:'Artigos e quantidades',type:'textarea',allowNA:false}],
    phases:[{value:'Por definir',label:'Ainda não sei'}],brands:['Marca de ensaio'],entities:[],workOptions:[],
    attachmentPolicy:{maxBytes:5242880,maxFiles:5,mimeTypes:['text/plain']},declaration:{version:'v1',text:'Declaração'}};
  const item={id:'art1',variantId:'azul',brand:'Marca de ensaio',reference:'L-99',description:'Azulejo de ensaio',finish:'Azul',finishCode:'A',unit:'m²'};
  let user='ana',failFirst=true;
  const submissions:any[]=[];
  const requests:any[]=[];
  const uploads:any[]=[];
  await page.route('**/api/**',async route=>{
    const action=new URL(route.request().url()).pathname;
    const json=(data:unknown,status=200)=>route.fulfill({status,json:data});
    if(action==='/api/auth/me')return json({id:user,email:user+'@example.invalid',role:'agent',empresaId:'empresa-lab',empresa:{id:'empresa-lab',nome:'Empresa de ensaio'},userSettings:{}});
    if(action==='/api/contact-access/project-cards')return json({items:[],directoryReady:true,isAdmin:false});
    if(!action.startsWith('/api/project-requests/'))return json([]);
    const body=route.request().postDataJSON();
    if(action.endsWith('/form'))return json(form);
    expect(route.request().headers()['x-visit-registration-scope']).toBe(scope);
    if(action.endsWith('/catalog'))return json({items:[item],hasMore:false,nextCursor:null});
    if(action.endsWith('/candidates'))return json({items:body.registration.name==='Obra semelhante'?[{id:'p1',name:'Obra de teste existente',reference:'OB-01',reasons:['Nome semelhante']}]:[],reviewRequired:true});
    if(action.endsWith('/requests'))return json({items:user==='ana'?requests:[]});
    if(action.endsWith('/attachment')){
      uploads.push(body);return json({attachmentId:'anexo-1',filename:body.filename,size:3,mimeType:'text/plain'});
    }
    if(action.endsWith('/submit')){
      submissions.push(body);
      if(failFirst){failFirst=false;return json({message:'Repete o envio.'},503);}
      const request={sourceId:body.sourceId,id:'r1',name:body.registration.name,status:'submitted',revision:1,submittedAt:new Date().toISOString()};
      requests.splice(0,requests.length,request);return json({request});
    }
    return json({},404);
  });
  await page.goto('/projetos',{waitUntil:'domcontentloaded'});
  await page.getByRole('link',{name:'Pedir projeto'}).click();
  await page.getByRole('button',{name:'Novo pedido'}).click();
  await page.getByLabel('Nome do projeto').fill('Obra semelhante');
  await expect(page.getByText('Obra de teste existente · OB-01')).toBeVisible();
  expect(submissions).toHaveLength(0);
  await page.getByLabel('Nome do projeto').fill('Obra fictícia');
  await page.getByLabel('Localidade').fill('Porto');
  await page.getByLabel('Indicações sobre os artigos').fill('Texto da visita');
  await page.getByLabel('Pesquisar no catálogo').fill('L-99');
  await page.getByRole('button',{name:'Adicionar',exact:true}).click();
  await page.getByLabel('Quantidade (m²)').fill('2.5');
  await page.getByText('Completar informação da obra').click();
  await page.getByLabel('Anexos opcionais').setInputFiles({name:'ensaio.txt',mimeType:'text/plain',buffer:Buffer.from('abc')});
  await page.getByRole('button',{name:'Guardar rascunho'}).click();
  await expect(page.getByText('Rascunho guardado neste dispositivo.')).toBeVisible();

  user='bruno';await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.getByText('Sem pedidos submetidos.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Continuar rascunho'})).toHaveCount(0);
  user='ana';await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Continuar rascunho'}).click();
  await expect(page.getByLabel('Quantidade (m²)')).toHaveValue('2.5');
  await expect(page.getByLabel('Indicações sobre os artigos')).toHaveValue('Texto da visita');
  await page.context().setOffline(true);
  await expect(page.getByRole('button',{name:'Pesquisar obras semelhantes'})).toBeDisabled();
  await page.getByLabel('Referência própria').fill('Visita sem ligação');
  await page.getByRole('button',{name:'Guardar rascunho'}).click();
  await expect(page.getByText('Rascunho guardado neste dispositivo.')).toBeVisible();
  expect(submissions).toHaveLength(0);
  await page.context().setOffline(false);
  await page.getByRole('button',{name:'Pesquisar obras semelhantes'}).click();
  await expect(page.getByText(/Nenhuma correspondência visível/)).toBeVisible();
  await page.getByRole('button',{name:'Enviar para aprovação'}).click();
  await expect(page.getByText('Repete o envio.')).toBeVisible();
  await page.getByRole('button',{name:'Enviar para aprovação'}).click();
  await expect(page.getByText('A aguardar aprovação')).toBeVisible();
  expect(submissions).toHaveLength(2);expect(submissions[1]).toEqual(submissions[0]);
  expect(submissions[1].lines).toEqual([{catalogId:'art1',variantId:'azul',quantity:2.5,unit:'m²'}]);
  expect(submissions[1].registration.articles.value).toBe('Texto da visita');
  expect(submissions[1].registration.reference).toBe('Visita sem ligação');
  expect(uploads).toHaveLength(1);expect(submissions[1].attachmentIds).toEqual(['anexo-1']);
  await expect(page.getByRole('button',{name:'Aprovar',exact:true})).toHaveCount(0);
  const correction={...requests[0],status:'needs_information',revision:2,message:'Confirma a localidade.',
    registration:submissions[1].registration,lines:[{...item,catalogId:item.id,quantity:2.5}],attachments:[{attachmentId:'anexo-1',filename:'ensaio.txt'}]};
  requests.splice(0,requests.length,correction);
  await page.getByRole('button',{name:'Atualizar estado'}).click();
  await page.getByRole('button',{name:'Responder ao pedido'}).click();
  await page.getByLabel('Localidade').fill('Gaia');
  await page.getByRole('button',{name:'Pesquisar obras semelhantes'}).click();
  await page.getByRole('button',{name:'Enviar para aprovação'}).click();
  await expect(page.getByText('A aguardar aprovação')).toBeVisible();
  expect(submissions[2].expectedRevision).toBe(2);expect(submissions[2].sourceId).toBe(submissions[0].sourceId);
  expect(submissions[2].idempotencyKey).not.toBe(submissions[0].idempotencyKey);
  expect(submissions[2].attachmentIds).toEqual(['anexo-1']);expect(uploads).toHaveLength(1);
});
