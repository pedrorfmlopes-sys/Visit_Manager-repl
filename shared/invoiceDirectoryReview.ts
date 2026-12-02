export type DirectoryKind = 'entity' | 'person';

export type DirectoryIdentity = {
  name:string;email:string;phone:string;taxId:string;countryCode:string;address:string;
  postalCode:string;city:string;website:string;jobTitle:string;entityLocalId:string;
};

export function directoryIdentity(input:Record<string,unknown>,kind:DirectoryKind):DirectoryIdentity {
  const value=(...keys:string[])=>{
    for(const key of keys)if(typeof input[key]==='string' && input[key].trim())return input[key].trim();
    return '';
  };
  return {
    name:value('nome','name'),email:value('email'),phone:value(kind==='entity'?'telefone':'telemovel','phone'),
    taxId:kind==='entity'?value('nif','taxId'):'',countryCode:value('countryCode')||'PT',
    address:value('morada','address'),postalCode:value('codigoPostal','postalCode'),city:value('cidade','city'),
    website:value('website'),jobTitle:value('funcao','jobTitle'),entityLocalId:value('entidadeId','entityId','entityLocalId'),
  };
}

export type DirectoryMatch = {name:string;reasons:string[]};
export type DirectoryPreview = {enabled:boolean;scope?:string;items:DirectoryMatch[]};
export type DirectoryReceipt = {
  status:'local'|'submitted'|'needs_information'|'approved'|'rejected';
  message?:string;revision?:number;matches?:string[];
};
export const directoryStates:Record<DirectoryReceipt['status'],string>={
  local:'Guardado no VM · por enviar ao InvoiceStudio',submitted:'Aguarda aprovação no InvoiceStudio',
  needs_information:'O administrador pediu esclarecimentos',approved:'Pedido aprovado pelo administrador do InvoiceStudio',rejected:'Pedido recusado no InvoiceStudio',
};

export function directoryFeedback(receipt:DirectoryReceipt) {
  return [directoryStates[receipt.status],receipt.matches?.length?'Possível correspondência: '+receipt.matches.join(', '):'',receipt.message].filter(Boolean).join(' · ');
}
