import { entityProjectIndex, type EntityProjectSummary, publicationFeed, type ContactKind, type PublishedProject } from '../shared/publishedProjects';

export interface DirectoryContact {
  kind: ContactKind;
  sourceId: string;
  localId: string;
  name: string;
}

// Only the contact-scoped Invoice publication feed is accepted here. Its documents
// have already passed the complete audience check, including multi-contact documents.
export function projectPublications(
  feed: unknown, contacts: DirectoryContact[],
  scope: { projectId?: string; kind?: ContactKind; localId?: string },
): PublishedProject[] {
  const directory = new Map(contacts.map(c => [c.kind + ':' + c.sourceId, c]));
  return publicationFeed.parse(feed).items.flatMap(project => {
    if (scope.projectId && scope.projectId !== project.id) return [];
    const participants = (project.participants ?? []).flatMap(participant => {
      const local = directory.get(participant.kind + ':' + participant.id);
      return local ? [{kind: local.kind, id: local.localId, name: local.name, role: participant.role}] : [];
    });
    if (scope.localId && !participants.some(p => p.kind === scope.kind && p.id === scope.localId)) return [];
    return [{...project, participants}];
  });
}

export function entityProjectSummaries(index:unknown,contactIds:Set<string>,followerIds:Set<string>):EntityProjectSummary[] {
  return entityProjectIndex.parse(index).items.map(p=>({id:p.id,name:p.name,reference:p.reference,
    access:followerIds.has(p.id)?'followers':contactIds.has(p.id)?'contacts':'restricted'}));
}

export function projectPortfolioSummaries(index:unknown,contactIds:Set<string>,followed:{id:string;name:string}[]):EntityProjectSummary[]{
  const items=entityProjectSummaries(index,contactIds,new Set(followed.map(p=>p.id)));
  const unique=new Map(items.map(p=>[p.id,p]));
  for(const p of followed)if(!unique.has(p.id))unique.set(p.id,{id:p.id,name:p.name,reference:'',access:'followers'});
  return Array.from(unique.values());
}
