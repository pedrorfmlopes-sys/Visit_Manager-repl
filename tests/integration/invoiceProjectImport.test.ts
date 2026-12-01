import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import {stageProjectImport} from '../../server/invoiceProjectImport';
import {ensureInvoiceDirectorySchema} from '../../server/invoiceDirectoryImport';

test('importing twice refreshes the roster without duplicating a project, job, or CRM entity', async () => {
  const url = new URL(process.env.CONTACT_ACCESS_TEST_DATABASE_URL!);
  assert.ok(url.hostname === 'db' || (url.hostname === '127.0.0.1' && url.pathname === '/visit_manager_test'));
  const schema = 'roster_' + crypto.randomBytes(8).toString('hex');
  const admin = new pg.Pool({connectionString:url.href});
  const pool = new pg.Pool({connectionString:url.href, options:'-c search_path=' + schema});
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    await pool.query("CREATE TABLE empresas(id varchar PRIMARY KEY); INSERT INTO empresas VALUES('A'),('B'); CREATE TABLE entidades(id varchar PRIMARY KEY); CREATE TABLE contactos(id varchar PRIMARY KEY)");
    await pool.query(await fs.readFile(new URL('../../migrations/0012_invoice-integration.sql', import.meta.url), 'utf8'));
    await ensureInvoiceDirectorySchema(pool);
    const origin='https://invoice.example.test';
    const sourceIdentity={connectionId:'test', organizationId:'org', workspaceId:'workspace'};
    await pool.query('INSERT INTO invoice_directory_sources(empresa_id,identity) VALUES($1,$2)', ['A',JSON.stringify({origin,...sourceIdentity})]);
    await pool.query(`INSERT INTO invoice_directory_records(empresa_id,kind,source_id,local_id,status,fingerprint,source_data)
      VALUES('A','entity','clean-entity','local-entity','active','test','{"partner_id":"partner"}')`);
    const project={id:'remote',name:'Obra de teste',reference:'',description:'',address:''};
    const member={id:'member',sourceEntityId:'invoice:partner',role:'Distribuidor',name:'Empresa de ensaio'};
    const unmapped={id:'other',sourceEntityId:'invoice:unmapped',role:'Revendedor',name:'Outra entidade'};
    const detail={project,sourceIdentity,participants:[member,unmapped]};
    const save=()=>stageProjectImport(pool,'A',origin,detail,true);
    const [first,again]=await Promise.all([save(),save()]);
    assert.deepEqual(first,again);
    const snapshot=async()=>(await pool.query('SELECT snapshot FROM invoice_project_links WHERE empresa_id=$1',['A'])).rows[0].snapshot;
    assert.deepEqual((await snapshot()).invoiceParticipants, [{...member,localEntityId:'local-entity'},{...unmapped,localEntityId:null}]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM invoice_jobs')).rows[0].n,1);
    const legacy=[{entityId:'historical',name:'Cliente anterior',role:'customer'}];
    await pool.query("UPDATE commercial_projects SET name='Nome local', participants=$1 WHERE id=$2",[JSON.stringify(legacy),first.id]);
    await pool.query("UPDATE invoice_project_links SET snapshot=snapshot-'pendingImportJob' WHERE project_id=$1",[first.id]);
    detail.participants=[unmapped];
    assert.equal((await save()).jobId,null);
    assert.deepEqual((await snapshot()).invoiceParticipants,[{...unmapped,localEntityId:null}]);
    assert.deepEqual((await pool.query('SELECT name,participants FROM commercial_projects')).rows,[{name:'Nome local',participants:legacy}]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM entidades')).rows[0].n,0);
    await assert.rejects(stageProjectImport(pool,'A','https://different.example.test',detail,true),/outra origem/);
    const other=await stageProjectImport(pool,'B',origin,detail,true);
    assert.notEqual(other.id,first.id);
  } finally {
    await pool.end();
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    await admin.end();
  }
});
