import type { Answer, RegistrationData, Draft } from './projectRequestDrafts';
import type { EntityProjectSummary } from '@shared/publishedProjects';
import type { SelectedArticle } from './registrationApi';

export type FormField = { key:string;label:string;type?:string;required?:boolean;maxLength?:number };
export type DetailField = FormField & {allowNA:boolean};
export type RegistrationForm = {
  contract:string; definitionVersion:string; scope:string; fields:FormField[];detailFields:DetailField[];
  phases:{value:string;label:string}[];workOptions:string[];brands:string[];
  entities:{id:string;name:string}[];actor:{kind:string;canAcceptDeclaration:boolean};
  permissions:{canSubmit:boolean;canRequestProtection:boolean;canUseCatalog:boolean};
  declaration:{version:string;text:string};attachmentPolicy:{maxBytes:number;mimeTypes:string[];maxFiles:number};
};
export type RemoteRequest = {
  id:string;sourceId:string;revision:number;status:'submitted'|'needs_information'|'approved_created'|'approved_associated'|'rejected';
  submittedAt:string;updatedAt:string;message:string;name?:string;project?:EntityProjectSummary;
  registration?:RegistrationData;lines?:(Omit<SelectedArticle,'id'|'quantity'> & {catalogId:string;quantity:number})[];attachments?:{attachmentId:string;filename:string}[];
  requestProtection?:boolean;definitionVersion?:string;
};
export const stateNames:Record<RemoteRequest['status'],string> = {
  submitted:'A aguardar aprovação',needs_information:'Mais informação pedida',approved_created:'Projeto criado',
  approved_associated:'Associado a uma obra existente',rejected:'Recusado',
};
export function answerFor(data:RegistrationData,key:string):Answer {
  const value=data[key];
  return typeof value==='object' && !Array.isArray(value) ? value : {status:'known',value:'',reason:''};
}
export function registrationPayload(draft:Draft, definition:RegistrationForm) {
  const data={...draft.registration};
  for(const field of definition.detailFields)data[field.key]=answerFor(data,field.key);
  return data;
}
