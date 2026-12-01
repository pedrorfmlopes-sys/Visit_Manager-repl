import crypto from 'node:crypto';
import type {Pool} from 'pg';
import {z} from 'zod';

const sourceId = z.string().min(1).max(300);
export const invoiceProjectDetail = z.object({
  project: z.object({id:sourceId, name:z.string().min(1), reference:z.string(), address:z.string(), description:z.string()}),
  sourceIdentity: z.object({connectionId:sourceId, organizationId:sourceId, workspaceId:sourceId}),
  participants: z.array(z.object({id:sourceId, sourceEntityId:sourceId.nullable(), name:z.string().min(1), role:z.string().min(1)})).nullable(),
  legacyHeaderOnly: z.literal(true).optional(),
});

export async function stageProjectImport(pool: Pool, company: string, origin: string, detail: z.infer<typeof invoiceProjectDetail>, useDirectory: boolean) {
  const {project, participants} = detail;
  const source = JSON.stringify({origin, ...detail.sourceIdentity});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [company, project.id]);
    const existing = (await client.query(
      'SELECT project_id,snapshot FROM invoice_project_links WHERE empresa_id=$1 AND remote_id=$2 FOR UPDATE',
      [company, project.id])).rows[0];
    if (existing?.snapshot.importSource && existing.snapshot.importSource !== source) {
      throw Object.assign(Error('Este projeto está associado a outra origem do InvoiceStudio.'), {status:409});
    }
    const localEntities = new Map<string,string>();
    if (useDirectory && participants?.length) {
      const directory = (await client.query('SELECT identity FROM invoice_directory_sources WHERE empresa_id=$1', [company])).rows[0];
      if (directory?.identity === source) {
        const partnerIds = participants.flatMap(p => p.sourceEntityId ? [p.sourceEntityId.replace(/^invoice:/,'')] : []);
        const matches = await client.query(`SELECT source_data->>'partner_id' AS partner_id,min(local_id) AS local_id FROM invoice_directory_records
          WHERE empresa_id=$1 AND kind='entity' AND status='active' AND source_data->>'partner_id'=ANY($2::text[])
          GROUP BY source_data->>'partner_id' HAVING count(*)=1`, [company, partnerIds]);
        for (const row of matches.rows) localEntities.set(row.partner_id, row.local_id);
      }
    }
    const roster = participants?.map(p => ({...p, localEntityId: localEntities.get(p.sourceEntityId?.replace(/^invoice:/,'') ?? '') ?? null})) ?? null;
    const snapshot = {importSource: source, invoiceParticipants: roster, legacyHeaderOnly: detail.legacyHeaderOnly === true};
    let jobId: string | null = existing?.snapshot.pendingImportJob ?? null;
    const localId: string = existing?.project_id ?? crypto.randomUUID();
    if (existing) {
      await client.query('UPDATE invoice_project_links SET snapshot=snapshot || $3::jsonb WHERE empresa_id=$1 AND project_id=$2',
        [company, localId, JSON.stringify(snapshot)]);
      if (jobId) await client.query("UPDATE invoice_jobs SET state='pending' WHERE empresa_id=$1 AND id=$2 AND state='cancelled'", [company, jobId]);
    } else {
      jobId = crypto.randomUUID();
      await client.query('INSERT INTO commercial_projects(id,empresa_id,name,reference,address,description) VALUES($1,$2,$3,$4,$5,$6)',
        [localId, company, project.name, project.reference, project.address, project.description]);
      await client.query('INSERT INTO invoice_project_links(empresa_id,project_id,remote_id,snapshot) VALUES($1,$2,$3,$4)',
        [company, localId, project.id, JSON.stringify({...snapshot, pendingImportJob:jobId})]);
      const event = {version:1, id:jobId, kind:'project', data:{id:localId, name:project.name, remoteId:project.id}};
      await client.query("INSERT INTO invoice_jobs(id,empresa_id,kind,source_id,payload) VALUES($1,$2,'project',$3,$4)",
        [jobId, company, localId, JSON.stringify(event)]);
    }
    await client.query('COMMIT');
    return {id:localId, jobId};
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
