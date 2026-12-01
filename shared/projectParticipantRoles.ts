// Used for local projects while InvoiceStudio is disconnected.
export const defaultProjectRoles = [
  'Construtor', 'Gabinete de arquitetura', 'Arquiteto', 'Decorador', 'Distribuidor',
  'Revendedor', 'Dono de obra', 'Instalador', 'Outro',
];

const originalRoles = new Map([
  ['owner','Dono de obra'], ['architect','Arquiteto'], ['installer','Instalador'],
  ['customer','Cliente'], ['contractor','Construtor'], ['other','Outro'],
]);

export function projectRoleLabel(role: string) {
  return originalRoles.get(role) ?? role;
}
