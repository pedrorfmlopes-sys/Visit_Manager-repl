import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { articleKey, registrationApi, type CatalogArticle, type SelectedArticle } from '@/lib/registrationApi';

type Results = { items: CatalogArticle[]; nextCursor: string | null; hasMore: boolean };
type Props = { lines: SelectedArticle[]; onChange: (lines: SelectedArticle[]) => void; disabled: boolean; scope: string };

export function RegistrationArticles({lines, onChange, disabled, scope}: Props) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [message, setMessage] = useState('');
  const term = query.trim();

  useEffect(() => {
    setResults(null);
    setMessage('');
    if (disabled || term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setMessage('A pesquisar no InvoiceStudio…');
      try {
        const response = await registrationApi<Results>('catalog', {query:term, limit:20, ...(cursor ? {cursor} : {})}, scope, controller.signal);
        if (!controller.signal.aborted) {
          setResults(response);
          setMessage(response.items.length ? '' : 'Nenhum artigo encontrado.');
        }
      } catch (e) {
        if (!controller.signal.aborted) setMessage(e instanceof Error ? e.message : 'Pesquisa indisponível.');
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, cursor, disabled, scope]);

  return <div className="space-y-3">
    <label className="block space-y-1">Pesquisar no catálogo do InvoiceStudio
      <Input value={query} maxLength={160} disabled={disabled} placeholder="Marca, referência, descrição ou acabamento"
        onChange={event => { setResults(null); setQuery(event.target.value); setCursor(null); }} />
    </label>
    {message && <p role="status">{message}</p>}
    {!!results?.items.length && <ul aria-label="Artigos encontrados" className="divide-y rounded-md border">
      {results.items.map(article => {
        const selected = lines.some(line => articleKey(line) === articleKey(article));
        return <li key={articleKey(article)} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div><strong>{article.brand} · {article.reference}</strong><p>{article.description}</p>
            <small>{[article.finish || article.finishCode, article.unit].filter(Boolean).join(' · ')}</small></div>
          <Button type="button" size="sm" variant="outline" disabled={selected || disabled || lines.length>=100}
            onClick={() => onChange([...lines, {...article, quantity:'1'}])}>{selected ? 'Selecionado' : 'Adicionar'}</Button>
        </li>;
      })}
    </ul>}
    {results?.hasMore && results.nextCursor && <Button type="button" variant="outline" disabled={disabled}
      onClick={() => setCursor(results.nextCursor)}>Ver mais resultados</Button>}
    {!!lines.length && <ul aria-label="Artigos selecionados" className="divide-y">
      {lines.map(line => {
        const key = articleKey(line);
        return <li key={key} className="flex flex-wrap items-end gap-3 py-2">
          <div className="min-w-36 flex-1"><strong>{line.brand} · {line.reference}</strong>
            <p>{line.description} {line.finish || line.finishCode}</p></div>
          <label>Quantidade ({line.unit})<Input type="number" step="any" min="0" max={1000000000} className="w-28" value={line.quantity}
            onChange={e => onChange(lines.map(item => articleKey(item) === key ? {...item,quantity:e.target.value} : item))}/></label>
          <Button type="button" variant="ghost" onClick={() => onChange(lines.filter(item => articleKey(item) !== key))}>Retirar</Button>
        </li>;
      })}
    </ul>}
  </div>;
}
