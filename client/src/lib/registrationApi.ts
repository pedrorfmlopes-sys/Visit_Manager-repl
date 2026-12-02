export async function registrationApi<T>(action: string, input: unknown, scope?: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/project-requests/' + action, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { 'Content-Type': 'application/json', ...(scope ? {'X-Visit-Registration-Scope':scope} : {}) }, body: JSON.stringify(input),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const errors:unknown[] = Array.isArray(result?.fieldErrors) ? result.fieldErrors : Object.values(result?.fieldErrors ?? {});
    const messages=errors.flat().map(item=>typeof item==='string'?item:item && typeof item==='object' && 'message' in item && typeof item.message==='string'?item.message:'').filter(Boolean);
    const primary=result?.message || 'O InvoiceStudio está indisponível. Tenta novamente.';
    throw new Error(Array.from(new Set([primary,...messages])).join(' '));
  }
  return result as T;
}

export type CatalogArticle = {
  id: string; variantId: string; brand: string; reference: string;
  description: string; finishCode: string; finish: string; unit: string;
};
export type SelectedArticle = CatalogArticle & { quantity: string };
export const articleKey = (article: CatalogArticle) => JSON.stringify([article.id, article.variantId]);
