import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { archiveUrl, useApi } from './api';
import type { Look, Page } from './api';
import { DnaPanel, TrendPanel } from './research';
import { ErrorPanel, FixtureLabel, Loading, LookImage } from './ui';

const tools = {
  dna: { name: 'Fashion DNA', description: 'Visual discovery', path: '/dna' },
  archive: { name: 'Runway Archive', description: 'Browse looks and collections', path: '/archive' },
  trends: { name: 'Trend Intelligence', description: 'Explore seasons', path: '/trends' },
};

export function HomePage() {
  const [active, setActive] = useState<keyof typeof tools>('archive');

  return <div className="frame workspace">
    <header className="workspace-header">
      <h1>Fashion research workspace</h1>
    </header>
    <div className="workspace-tools" role="group" aria-label="Research tools">
      {(Object.keys(tools) as (keyof typeof tools)[]).map(key => <button
        type="button" key={key} aria-pressed={active === key} aria-controls="workspace-panel" onClick={() => setActive(key)}>
        <span>{tools[key].name}</span>
        <small>{tools[key].description}</small>
      </button>)}
    </div>
    <section className="workspace-panel" id="workspace-panel" aria-label={tools[active].name}>
      {active === 'archive' ? <ArchivePanel /> : active === 'dna' ? <DnaPanel /> : <TrendPanel />}
      {active !== 'archive' && <Link className="text-link workspace-link" to={tools[active].path}>
        Open {tools[active].name} <span aria-hidden="true">↗</span>
      </Link>}
    </section>
  </div>;
}

function ArchivePanel() {
  const looks = useApi<Page<Look>>('/api/looks?size=3');
  const navigate = useNavigate();
  const featured = looks.result.status === 'ready' ? looks.result.data.items : [];

  return <div className="archive-workspace">
    <div className="archive-workspace-controls">
      <Link className="text-link" to="/garments">Explore museum garments</Link>
      <form className="search-form" role="search" onSubmit={event => {
        event.preventDefault();
        const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
        navigate(q ? archiveUrl({ q }) : '/archive');
      }}>
        <label htmlFor="workspace-search">Search the archive</label>
        <div className="search-row">
          <input id="workspace-search" name="q" type="search" maxLength={200} placeholder="Designer, collection, or attribute" />
          <button className="button primary" type="submit">Search</button>
        </div>
      </form>
      <Link className="text-link" to="/archive">Explore the archive <span aria-hidden="true">↗</span></Link>
    </div>
    <div className="hero-visual">
      {looks.result.status === 'loading' && <Loading label="Loading recent looks" />}
      {looks.result.status === 'error' && <ErrorPanel message={looks.result.error.message}
        action={<button className="button secondary" onClick={looks.retry}>Retry</button>} />}
      {looks.result.status === 'ready' && featured.length === 0 && <p className="notice">The archive has no published looks yet.</p>}
      {featured.length > 0 && <figure className="workspace-looks">
        <figcaption><span>Recent looks</span>
          {featured.some(look => look.collection.developmentFixture) && <FixtureLabel />}
        </figcaption>
        <div className="hero-images">
          {featured.map(look => <Link to={'/looks/' + look.id} key={look.id}>
            <LookImage image={look.image} eager />
            <span className="cover-caption">
              <span>{look.title.replace(/^Development Fixture · /, '')}</span>
              <span aria-hidden="true">↗</span>
            </span>
          </Link>)}
        </div>
      </figure>}
    </div>
  </div>;
}

export function AboutPage() {
  return <article className="frame page-section prose">
    <p className="eyebrow">Methodology & sources</p>
    <h1>About AFTERIMAGE</h1>
    <p className="lede">AFTERIMAGE is a fashion archive and research workspace for studying looks, collections, and the details they share.</p>
    <h2>Archive and provenance</h2>
    <p>Each look links to its collection and includes source, credit, license, and reviewed attributes where available. The Spring API reads the catalog from PostgreSQL and serves images with recorded rights.</p>
    <h2>Runway coverage</h2>
    <p>House pages and fashion week calendars document collections even when photography is unavailable. Scheduled dates may differ from actual show dates. Collection years refer to the season. The Accra runway photographs are by Kwaku Berko, released under <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>. Individual student designers are not identified in those photographs.</p>
    <p><Link to="/garments">The historical archive</Link> uses attributed Metropolitan Museum of Art Open Access records. Museum objects are kept separate from runway seasons.</p>
    <h2>Development dataset</h2>
    <p>Records labeled “Development fixture” use original synthetic garment illustrations. Their season labels and years are test values. The illustrations support interface and data testing and represent no historical runway shows.</p>
    <h2>Research tools</h2>
    <p>Fashion DNA compares whole images with CLIP. Lighting, poses and staging can dominate scores. Trend Intelligence counts top prompt matches in the photographed sample. These are predictions, not verified garment attributes or evidence of designer influence.</p>
    <a className="text-link" href="https://github.com/andersonclara/afterimage">Project repository <span aria-hidden="true">↗</span></a>
  </article>;
}
