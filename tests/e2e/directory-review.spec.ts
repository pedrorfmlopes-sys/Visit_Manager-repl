import {expect,test} from '@playwright/test';

test.use({serviceWorkers:'block'});
test.beforeEach(async({page})=>{await page.route('https://fonts.**',route=>route.abort());});

test('a contact can be saved locally, reviewed by Invoice, and subsequently linked by its administrator',async({page})=>{
  const id='person-lab';
  const person={id,nome:'Ana de ensaio',telemovel:'912345678',email:'',empresaId:'empresa-lab'};
  let status='submitted',saves=0;
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    const json=(data:unknown)=>route.fulfill({json:data});
    if(path==='/api/auth/me')return json({id:'lab',email:'lab@example.invalid',role:'agent',empresaId:'empresa-lab',empresa:{id:'empresa-lab',nome:'Empresa de ensaio'},userSettings:{}});
    if(path==='/api/directory-review/candidates'){
      const input=request.postDataJSON();
      return json({enabled:true,scope:'a'.repeat(64),items:input.identity.phone===person.telemovel?[{name:'Ana Silva',reasons:['Telemóvel coincidente']}]:[]});
    }
    if(path==='/api/contactos' && request.method()==='POST'){
      saves++;expect(request.postDataJSON().telemovel).toBe(person.telemovel);
      return json({...person,invoiceReview:{status:'submitted',matches:['Ana Silva']}});
    }
    if(path==='/api/contactos/'+id)return json(person);
    if(path==='/api/directory-review/status')return json({enabled:true,receipt:{status}});
    if(path.includes('/invoice-projects')||path.includes('/project-cards'))return json({items:[]});
    return json([]);
  });
  await page.goto('/contactos/novo',{waitUntil:'domcontentloaded'});
  await page.getByTestId('input-nome').fill(person.nome);
  await page.getByTestId('input-telemovel').fill(person.telemovel);
  await expect(page.getByText('Ana Silva · Telemóvel coincidente')).toBeVisible();
  expect(saves).toBe(0);
  await page.getByTestId('button-guardar').click();
  await expect(page).toHaveURL(new RegExp('/contactos/'+id+'$'));
  const panel=page.getByRole('region',{name:'Validação no InvoiceStudio'});
  await expect(panel.getByText('Aguarda aprovação no InvoiceStudio')).toBeVisible();
  await expect(panel.getByRole('button',{name:'Aprovar'})).toHaveCount(0);
  status='approved';
  await panel.getByRole('button',{name:'Atualizar estado'}).click();
  await expect(panel.getByText('Pedido aprovado pelo administrador do InvoiceStudio')).toBeVisible();
  expect(saves).toBe(1);
});
