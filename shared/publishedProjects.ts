import { z } from 'zod';

export const contactKind = z.enum(['entity', 'person']);
export type ContactKind = z.infer<typeof contactKind>;

const publishedDocument = z.object({
  id: z.string().min(1), type: z.enum(['document', 'proposal', 'attachment']),
  title: z.string(), status: z.string(), downloadable: z.boolean(),
});

export const publicationFeed = z.object({
  items: z.array(z.object({
    id: z.string().min(1), name: z.string(), status: z.string(),
    phase: z.string().nullish(),
    participants: z.array(z.object({ kind: contactKind, id: z.string().min(1), role: z.string() })).optional(),
    objects: z.array(publishedDocument),
  })),
});

export interface ProjectParticipant {
  kind: ContactKind;
  id: string;
  name: string;
  role: string;
}

export interface PublishedProject {
  id: string;
  name: string;
  status: string;
  phase?: string | null;
  participants: ProjectParticipant[];
  objects: z.infer<typeof publishedDocument>[];
}

// Restricted entity cards receive only this projection, never hidden detail fields.
export const entityProjectIndex = z.object({items:z.array(z.object({
  id:z.string().min(1).max(300),name:z.string(),reference:z.string(),
}))});
export type EntityProjectSummary = z.infer<typeof entityProjectIndex>['items'][number] & {
  access:'restricted'|'contacts'|'followers';
};

export function projectPageUrl(project: Pick<EntityProjectSummary,'id'|'access'>) {
  const query=project.access==='followers'?'?acesso=seguidores':project.access==='restricted'?'?acesso=resumo':'';
  return '/projetos/'+encodeURIComponent(project.id)+query;
}
