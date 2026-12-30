import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { seasons } from './api';
import type { Collection, ImageAsset, Look, Page } from './api';

export function Shell() {
  const { pathname, search } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
  }, [pathname]);
  const archiveActive = /^\/(archive|collections|designers|looks)(\/|$)/.test(pathname);

  return <>
    <a className="skip" href="#main-content">Skip to content</a>
    <header className="masthead">
      <div className="frame masthead-inner">
        <Link className="wordmark" to="/">AFTERIMAGE<span>.</span></Link>
        <nav aria-label="Main navigation">
          <NavLink to="/" end>Terminal</NavLink>
          <NavLink to="/index">Index</NavLink>
          <NavLink to="/dna">Fashion DNA</NavLink>
          <Link to="/archive" aria-current={archiveActive ? 'page' : undefined} aria-label="Runway Archive"><span className="nav-prefix">Runway </span>Archive</Link>
          <NavLink to="/garments">History</NavLink>
        </nav>
      </div>
    </header>
    <main ref={main} id="main-content" tabIndex={-1} key={pathname}>
      <Outlet />
    </main>
    <footer className="footer">
      <div className="frame footer-inner">
        <Link className="wordmark" to="/">AFTERIMAGE<span>.</span></Link>
        <Link to="/about">Methodology & sources <span aria-hidden="true">↗</span></Link>
      </div>
    </footer>
    <RouteAnnouncement pathname={pathname} search={search} />
  </>;
}

function RouteAnnouncement({ pathname, search }: { pathname: string; search: string }) {
  const [title, setTitle] = useState('');
  useEffect(() => {
    const headings: Record<string, string> = { '': 'The Terminal', index: 'The Index', garments: 'History', archive: 'Runway archive', dna: 'Fashion DNA', trends: 'The Terminal', collections: 'Collection', designers: 'Designer', looks: 'Look', about: 'About' };
    const heading = headings[pathname.split('/')[1]];
    document.title = heading ? heading + ' — AFTERIMAGE' : 'AFTERIMAGE — Fashion Archive';
    setTitle(document.title);
  }, [pathname, search]);
  return <div className="sr-only" role="status">{title}</div>;
}

export function FixtureLabel() {
  return <span className="fixture-label">Development fixture</span>;
}

export function seasonLine(collection: Collection) {
  return seasons[collection.season] + ' ' + collection.year;
}

export function LookImage({ image, eager = false }: { image: ImageAsset; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <div className="image-placeholder" role="img" aria-label="Image unavailable">Image unavailable</div>;
  return <img className={image.rightsStatus === 'development-fixture' ? 'fixture-image' : undefined}
    src={image.url} alt={image.altText} width={image.width} height={image.height}
    loading={eager ? 'eager' : 'lazy'} onError={() => setBroken(true)} />;
}

export function LookGrid({ looks }: { looks: Look[] }) {
  return <ul className="look-grid">
    {looks.map(look => <li key={look.id} className="look-card">
      <Link to={'/looks/' + look.id} className="look-card-link">
        <div className="look-card-image"><LookImage key={look.image.url} image={look.image} /></div>
        <div className="look-card-body">
          <p className="eyebrow">{seasonLine(look.collection)}</p>
          <h3>{look.title.replace(/^Development Fixture · /, '')}</h3>
          {look.image.license.startsWith("CC BY") && <small>{look.image.credit} / {look.image.license}</small>}
          <p className="look-card-designer">{look.collection.designerName}</p>
          {look.collection.developmentFixture && <FixtureLabel />}
        </div>
      </Link>
    </li>)}
  </ul>;
}

export function CollectionList({ collections }: { collections: Collection[] }) {
  return <ul className="collection-list">
    {collections.map(collection => <li key={collection.id}>
      <Link to={'/collections/' + collection.id}>
        <span className="collection-main">
          <strong>{collection.title}</strong>
          <span>{collection.designerName} · {seasonLine(collection)}</span>
          {collection.developmentFixture && <FixtureLabel />}
        </span>
        <span aria-hidden="true">↗</span>
      </Link>
    </li>)}
  </ul>;
}

export function Loading({ label = 'Loading archive' }: { label?: string }) {
  return <div role="status" className="loading">
    <span>{label}…</span><div className="loading-grid" aria-hidden="true"><i /><i /><i /></div>
  </div>;
}

export function ErrorPanel({ message, action }: { message: string; action?: ReactNode }) {
  return <div className="notice" role="alert"><p>{message}</p>{action}</div>;
}

export function MissingPage({ label = 'Page' }: { label?: string }) {
  return <div className="frame page-section">
    <h1>{label} unavailable</h1>
    <p>The requested record could not be found in the archive.</p>
    <Link className="text-link" to="/archive">Browse archive <span aria-hidden="true">→</span></Link>
  </div>;
}

export function Pagination({ page }: { page: Pick<Page<unknown>, 'page' | 'totalPages'> }) {
  const [params] = useSearchParams();
  const pageLink = (value: number) => {
    const next = new URLSearchParams(params);
    if (value > 0) next.set('page', String(value));
    else next.delete('page');
    return '?' + next.toString();
  };
  if (page.totalPages <= 1 && page.page === 0) return null;
  return <nav className="pagination" aria-label="Pagination">
    {page.page > 0 && <Link className="button secondary" to={pageLink(page.page - 1)}>Previous</Link>}
    <span>Page {page.page + 1} of {page.totalPages || 1}</span>
    {page.page + 1 < page.totalPages && <Link className="button secondary" to={pageLink(page.page + 1)}>Next</Link>}
  </nav>;
}

export function Source({ url }: { url: string }) {
  return /^https:\/\//i.test(url) ? <a className="text-link" href={url}>Source record <span aria-hidden="true">↗</span></a> : <span className="source-id">{url}</span>;
}

