import { openDB, type DBSchema } from 'idb';
import type { SelectedArticle } from './registrationApi';

export type Answer = { status:'known'|'unknown'|'na'; value:string; reason:string };
export type RegistrationData = {
  name:string; city:string; phase:string; reference:string; entityId:string; brands:string[]; workTypes:string[];
  contactName:string; contactEmail:string; workSince:string; workingWith:string; workDescription:string; notes:string;
  [field:string]:string | string[] | Answer;
};
export type DraftAttachment = {key:string;filename:string;attachmentId?:string;file?:File};
export type Draft = {
  owner:string; sourceId:string; version:number; savedAt:string; scope:string; definitionVersion:string;
  registration:RegistrationData; lines:SelectedArticle[]; requestProtection:boolean; revision?:number;
  idempotencyKey:string; attachments:DraftAttachment[];
};
export function newDraft(owner:string,scope='',definitionVersion=''):Draft {
  return {owner,sourceId:crypto.randomUUID(),idempotencyKey:crypto.randomUUID(),version:0,savedAt:'',scope,definitionVersion,
    registration:{name:'',city:'',phase:'Por definir',reference:'',entityId:'',brands:[],workTypes:[],contactName:'',
      contactEmail:'',workSince:'',workingWith:'',workDescription:'',notes:''},
    lines:[],requestProtection:false,attachments:[]};
}
interface DraftStore extends DBSchema {
  drafts:{key:[string,string];value:Draft;indexes:{owner:string}};
}
const database=()=>openDB<DraftStore>('visit-project-requests',1,{upgrade(db){
  db.createObjectStore('drafts',{keyPath:['owner','sourceId']}).createIndex('owner','owner');
}});
export async function listDrafts(owner:string) {
  const db=await database();
  try {return (await db.getAllFromIndex('drafts','owner',owner)).sort((a,b)=>b.savedAt.localeCompare(a.savedAt));}
  finally {db.close();}
}
export async function saveDraft(draft:Draft):Promise<Draft> {
  const db=await database();
  try {
    const tx=db.transaction('drafts','readwrite');
    const previous=await tx.store.get([draft.owner,draft.sourceId]);
    if ((previous?.version ?? 0)!==draft.version) {
      await tx.done;
      throw new Error('O rascunho mudou noutra janela. Volta à lista para abrir a versão guardada.');
    }
    const saved={...draft,savedAt:new Date().toISOString(),version:draft.version+1};
    await tx.store.put(saved);await tx.done;
    return saved;
  } finally {db.close();}
}
export async function finishDraft(draft:Draft) {
  const db=await database();
  try {
    const tx=db.transaction('drafts','readwrite');
    const current=await tx.store.get([draft.owner,draft.sourceId]);
    if(current?.version===draft.version)await tx.store.delete([draft.owner,draft.sourceId]);
    await tx.done;
  } finally {db.close();}
}
