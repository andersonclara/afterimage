import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { seasons, useApi } from './api';
import type { Designer, Look, Page, Season } from './api';
import { ErrorPanel, Loading, LookGrid, Pagination } from './ui';

const sorts = { newest: 'Newest first', oldest: 'Oldest first', 'look-number': 'Look number' };
const lookParameters = ['q', 'designerId', 'collectionId', 'season', 'year', 'attribute', 'page', 'size', 'sort'] as const;

export function ArchivePage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const searchTimer = useRef<number | undefined>(undefined);
  const filterPanel = useRef<HTMLDetailsElement>(null);
  const [desktop] = useState(() => window.matchMedia('(min-width: 780px)').matches);
  const designers = useApi<Designer[]>('/api/designers');
  const request = new URLSearchParams(
    lookParameters.flatMap(key => {
      const value = params.get(key);
      return value === null ? [] : [[key, value]];
    }),
  );
  if (!request.has('size')) request.set('size', '12');
  const looks = useApi<Page<Look>>('/api/looks?' + request.toString());

  useEffect(() => {
    setQuery(new URLSearchParams(location.search).get('q') ?? '');
    return () => window.clearTimeout(searchTimer.current);
  }, [location.key, location.search]);

  function updateSearch(value: string, replace = false) {
    const trimmed = value.trim();
    if (trimmed === (params.get('q') ?? '')) return;
    const next = new URLSearchParams(params);
    if (trimmed) next.set('q', trimmed);
    else next.delete('q');
    next.delete('page');
    setParams(next, { replace });
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    window.clearTimeout(searchTimer.current);
    const fields = new FormData(event.currentTarget);
    const next = new URLSearchParams(params);
    for (const key of ['designerId', 'season', 'year', 'sort']) {
      const value = String(fields.get(key) ?? '');
      if (value && value !== 'newest') next.set(key, value);
      else next.delete(key);
    }
    if (query.trim()) next.set('q', query.trim());
    else next.delete('q');
    next.delete('page');
    setParams(next);
    if (!window.matchMedia('(min-width: 780px)').matches && filterPanel.current) filterPanel.current.open = false;
  }

  const designerNames = designers.result.status === 'ready' ? designers.result.data : [];
  const selectedDesigner = params.get('designerId') ?? '';
  const labels: Record<string, string> = {
    q: params.get('q') ?? '',
    designerId: designerNames.find(designer => String(designer.id) === selectedDesigner)?.name ?? 'Designer ' + selectedDesigner,
    collectionId: 'Collection ' + (params.get('collectionId') ?? ''),
    season: seasons[params.get('season') as Season] ?? params.get('season') ?? '',
    year: params.get('year') ?? '',
    attribute: (params.get('attribute') ?? '').replace(':', ' · ').replaceAll('-', ' '),
    sort: sorts[params.get('sort') as keyof typeof sorts] ?? params.get('sort') ?? '',
  };
  const active = Object.entries(labels).filter(([key]) => params.has(key));

  return <div className="frame page-section">
    <header className="page-heading">
      <h1>Runway archive</h1>
      <Link className="text-link" to="/garments">Browse museum garments</Link>
      <p>Explore looks by designer, season, and garment detail.</p>
    </header>
    <div className="archive-controls">
      <form className="search-form" role="search" onSubmit={event => {
        event.preventDefault();
        window.clearTimeout(searchTimer.current);
        updateSearch(query);
      }}>
        <label htmlFor="archive-search">Search the archive</label>
        <div className="search-row">
          <input id="archive-search" type="search" maxLength={200} placeholder="Designer, collection, or attribute"
            value={query} onChange={event => {
              const value = event.target.value;
              setQuery(value);
              window.clearTimeout(searchTimer.current);
              searchTimer.current = window.setTimeout(() => updateSearch(value, Boolean(params.get('q')) && Boolean(value.trim())), 300);
            }} />
          <button className="button primary" type="submit">Search</button>
        </div>
      </form>
      <details className="filter-panel" ref={filterPanel} open={desktop}>
        <summary>Filters & sort</summary>
        <form key={['designerId', 'season', 'year', 'sort'].map(key => params.get(key) ?? '').join('|')}
          className="filters" onSubmit={applyFilters}>
          <label>Designer
            <select name="designerId" defaultValue={selectedDesigner}>
              <option value="">All designers</option>
              {selectedDesigner && !designerNames.some(designer => String(designer.id) === selectedDesigner) &&
                <option value={selectedDesigner}>{labels.designerId}</option>}
              {designerNames.map(designer => <option key={designer.id} value={designer.id}>{designer.name}</option>)}
            </select>
          </label>
          <label>Season
            <select name="season" defaultValue={params.get('season') ?? ''}>
              <option value="">All seasons</option>
              {Object.entries(seasons).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
          <label>Year<input name="year" type="number" min={1800} max={2100} placeholder="Any year" defaultValue={params.get('year') ?? ''} /></label>
          <label>Sort
            <select name="sort" defaultValue={params.get('sort') ?? 'newest'}>
              {Object.entries(sorts).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
          <div className="filter-actions">
            <button className="button secondary" type="submit">Apply</button>
            <Link className="text-link" to="/archive" onClick={() => {
              if (filterPanel.current && !window.matchMedia('(min-width: 780px)').matches) filterPanel.current.open = false;
            }}>Clear</Link>
          </div>
        </form>
        {designers.result.status === 'error' && <ErrorPanel message="Designer options are temporarily unavailable."
          action={<button className="button secondary" onClick={designers.retry}>Retry designers</button>} />}
      </details>
    </div>
    {active.length > 0 && <ul className="active-filters" aria-label="Active filters">
      {active.map(([key, label]) => {
        const next = new URLSearchParams(params);
        next.delete(key);
        next.delete('page');
        return <li key={key}><Link to={'/archive' + (next.size ? '?' + next : '')} aria-label={'Remove filter ' + label}>
          {label} <span aria-hidden="true">×</span>
        </Link></li>;
      })}
    </ul>}
    {looks.result.status === 'loading' && <Loading label="Loading looks" />}
    {looks.result.status === 'error' && <ErrorPanel message={looks.result.error.message}
      action={<><button className="button secondary" onClick={looks.retry}>Retry</button><Link className="text-link" to="/archive">Reset filters</Link></>} />}
    {looks.result.status === 'ready' && <>
      <h2 className="results-heading" aria-live="polite">{looks.result.data.totalElements} {looks.result.data.totalElements === 1 ? 'look' : 'looks'}</h2>
      {looks.result.data.items.length > 0 ? <LookGrid looks={looks.result.data.items} />
        : <div className="notice"><p>No looks on this page. Try clearing your filters or searching for another term.</p>
          <Link className="text-link" to="/archive">Reset filters <span aria-hidden="true">→</span></Link>
        </div>}
      <Pagination page={looks.result.data} />
    </>}
  </div>;
}

