import { useState } from 'react';
import { Link } from 'react-router-dom';
import { archiveUrl, seasons, useApi } from './api';
import type { Collection, Look, Page } from './api';
import { ErrorPanel, FixtureLabel, Loading } from './ui';

export function ResearchPage({ module }: { module: 'dna' | 'trends' }) {
  return <article className="frame page-section">
    <header className="page-heading"><h1>{module === 'dna' ? 'Fashion DNA' : 'Trend Intelligence'}</h1></header>
    {module === 'dna' ? <DnaPanel /> : <TrendPanel />}
  </article>;
}

export function DnaPanel() {
  const looks = useApi<Page<Look>>('/api/looks?size=12');
  const tags = looks.result.status === 'ready'
    ? Array.from(new Map(looks.result.data.items.flatMap(look => look.attributes.map(tag =>
      [tag.category + ':' + tag.slug, tag] as const))).entries())
    : [];
  const [selection, setSelection] = useState('');
  const active = tags.find(([key]) => key === selection) ?? tags[0];

  return <section className="tool-panel">
    <div>
      <h2>Visual search</h2>
      <Link className="text-link" to="/garments">Compare museum garments</Link>
      <p>Open an approved look to find visually similar images when the index is available. Development fixtures are excluded.</p>
    </div>
    <div className="tool-fields">
      {looks.result.status === 'loading' && <Loading label="Loading reviewed attributes" />}
      {looks.result.status === 'error' && <ErrorPanel message={looks.result.error.message}
        action={<button className="button secondary" onClick={looks.retry}>Retry</button>} />}
      {active && <>
        <label htmlFor="dna-attribute">Attribute from recent looks</label>
        <select id="dna-attribute" value={active[0]} onChange={event => setSelection(event.target.value)}>
          {tags.map(([key, tag]) => <option key={key} value={key}>{tag.label} · {tag.category}</option>)}
        </select>
        <Link className="button primary" to={archiveUrl({ attribute: active[0] })}>Explore matching looks <span aria-hidden="true">↗</span></Link>
      </>}
      {looks.result.status === 'ready' && !active && <p>No reviewed attributes are available in recent looks.</p>}
    </div>
  </section>;
}

export function TrendPanel() {
  const collections = useApi<Page<Collection>>('/api/collections?size=100');
  const scope = collections.result.status === 'ready' ? collections.result.data.items : [];
  const options = Array.from(new Map(scope.map(collection =>
    [collection.season + ':' + collection.year, collection] as const)).entries());
  const [selection, setSelection] = useState('');
  const active = options.find(([key]) => key === selection) ?? options[0];

  return <section className="tool-panel">
    <div>
      <h2>Archive by season</h2>
      <p>See how many looks the archive contains for a season. Attribute trends and coverage analysis are in development.</p>
      {scope.some(collection => collection.developmentFixture) && <p><FixtureLabel /> · Counts may include synthetic looks.</p>}
    </div>
    <div className="tool-fields">
      {collections.result.status === 'loading' && <Loading label="Loading archive seasons" />}
      {collections.result.status === 'error' && <ErrorPanel message={collections.result.error.message}
        action={<button className="button secondary" onClick={collections.retry}>Retry</button>} />}
      {active && <>
        <label htmlFor="trend-season">Season from recent collections</label>
        <select id="trend-season" value={active[0]} onChange={event => setSelection(event.target.value)}>
          {options.map(([key, collection]) => <option key={key} value={key}>{seasons[collection.season]} {collection.year}</option>)}
        </select>
        <SeasonCount collection={active[1]} />
      </>}
      {collections.result.status === 'ready' && !active && <p>No archive seasons are available.</p>}
    </div>
  </section>;
}

function SeasonCount({ collection }: { collection: Collection }) {
  const params = { season: collection.season, year: collection.year };
  const result = useApi<Page<Look>>('/api/looks?' + new URLSearchParams({ ...params, year: String(params.year), size: '1' }));
  return <>
    {result.result.status === 'loading' && <p role="status">Counting archived looks…</p>}
    {result.result.status === 'error' && <ErrorPanel message={result.result.error.message}
      action={<button className="button secondary" onClick={result.retry}>Retry</button>} />}
    {result.result.status === 'ready' && <>
      <p className="season-count" role="status"><strong>{result.result.data.totalElements}</strong> archived {result.result.data.totalElements === 1 ? 'look' : 'looks'}</p>
      <Link className="text-link" to={archiveUrl(params)}>Browse this season <span aria-hidden="true">↗</span></Link>
    </>}
  </>;
}

