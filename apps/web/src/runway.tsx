import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { seasons, useApi } from './api';
import type { Season } from './api';
import { ErrorPanel, Loading } from './ui';
import './runway.css';

type Edition = {
  id: number; house: string; title: string; season: Season; year: number; kind: string;
  source: string; designer: string | null; director: string | null; week: string | null;
  city: string | null; showDate: string | null; scheduled: string | null; calendar: string | null;
  added: string; looks: number;
};
type Picture = {
  key: number; title: string; image: string; credit: string; creator: string | null;
  dateLabel: string; firstYear: number | null; lastYear: number | null; collectionId: number | null;
  source: string; license: string;
};
type Catalog = {
  editions: Edition[]; pictures: Picture[];
  candidates: { key: number; dimension: string; label: string; model: string }[];
};
type Match = { picture: Picture; score: number };
const path = (p: Picture) => p.key < 0 ? '/garments/' + -p.key : '/looks/' + p.key;
const season = (e: Edition) => e.season === 'other' ? String(e.year) : seasons[e.season] + ' ' + e.year;
const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
const photoName = (p: Picture) => p.creator ?? 'The Met · Costume Institute';
const live = (c: Catalog) => c.pictures.filter(p => p.key > 0);

export function Runway({ view, fallback }: { view: 'home' | 'archive' | 'dna' | 'trends' | 'edition'; fallback: React.ReactNode }) {
  const { result } = useApi<Catalog>('/api/runway');
  const [params] = useSearchParams();
  const { id } = useParams();
  if (result.status === 'loading') return <div className="frame page-section"><Loading label="Loading runway" /></div>;
  if (result.status === 'error') return <ErrorPanel message={result.error.message} />;
  if (!result.data.editions.length) return fallback;
  const c = result.data;
  if (view === 'archive' && (params.has('looks') || ['designerId', 'collectionId', 'attribute', 'size', 'sort'].some(k => params.has(k)))) return fallback;
  if (view === 'edition') {
    const item = c.editions.find(e => e.id === Number(id));
    return item ? <EditionPage c={c} item={item} /> : fallback;
  }
  if (view === 'archive') return <Directory c={c} />;
  if (view === 'dna') return <Studio c={c} />;
  if (view === 'trends') return <Trends c={c} />;
  return <Front c={c} />;
}

function Plates({ items }: { items: Picture[] }) {
  return <div className="plates">{items.map(p => <Link key={p.key} to={path(p)}>
    <img src={p.image} alt={p.title} loading="lazy" />
    <small>{p.dateLabel} / {photoName(p)}</small><strong>{p.title}</strong>
  </Link>)}</div>;
}

function Rows({ items }: { items: Edition[] }) {
  return <div className="edition-rows">{items.map(e =>
    <Link key={e.id} to={'/collections/' + e.id}>
      <strong>{e.house}</strong><span>{season(e)}</span><span>{e.week ?? e.kind}</span>
      <small>{e.looks ? e.looks + ' images' : 'Record only'} ↗</small>
    </Link>)}</div>;
}

function Front({ c }: { c: Catalog }) {
  const shots = live(c);
  const [index, setIndex] = useState(0);
  const feature = shots.find(p => p.title.startsWith('Pink sculptural')) ?? shots[0];
  const ordered = feature ? [feature, ...shots.filter(p => p !== feature)] : [];
  const p = ordered[index];
  const [recent, setRecent] = useState(false);
  const list = recent ? [...c.editions].sort((a,b) => b.added.localeCompare(a.added)) : c.editions;
  return <div className="edition">
    {p && <section className="cover">
      <div className="cover-text">
        <div className="folio"><i /> Runway studies / {p.dateLabel}</div>
        <h1>{photoName(p)}</h1>
        <p>{p.title}</p>
        <Link className="line-link" to={path(p)}>View the look ↗</Link>
        <div className="slide-tools">
          <button aria-label="Previous photograph" onClick={() => setIndex((index + ordered.length - 1) % ordered.length)}>←</button>
          <span>{String(index+1).padStart(2,'0')} / {String(ordered.length).padStart(2,'0')}</span>
          <button aria-label="Next photograph" onClick={() => setIndex((index + 1) % ordered.length)}>→</button>
        </div>
      </div>
      <figure><Link to={path(p)}><img key={p.key} src={p.image} alt={p.title} /></Link>
        <figcaption><a href={p.source}>{p.credit}</a> · {p.license}</figcaption></figure>
    </section>}
    <div className="frame">
      <section className="spread">
        <div className="folio">01 / Collection index</div>
        <div className="spread-title"><h2>{recent ? 'New to the archive' : 'Latest seasons'}</h2>
          <button className="line-link" onClick={() => setRecent(!recent)}>{recent ? 'By season' : 'Recently added'} ↗</button></div>
        <Rows items={list.slice(0,6)} />
        <Link className="line-link" to="/archive">All {c.editions.length} collections ↗</Link>
      </section>
      {shots.length > 0 && <section className="spread">
        <div className="folio">02 / Fashion DNA</div>
        <div className="spread-title"><h2>Visual connections</h2><Link className="line-link" to="/dna">Search by image ↗</Link></div>
        <Studio c={c} preview />
      </section>}
      <section className="spread"><div className="folio">03 / Trend intelligence</div>
        <div className="spread-title"><h2>Signals in the sample</h2><Link className="line-link" to="/trends">Explore coverage ↗</Link></div>
        <Analysis c={c} />
      </section>
    </div>
  </div>;
}

const fields = ['house','designer','director','week','season','year','kind','period'] as const;
type Field = typeof fields[number];
const labels: Record<Field,string> = { house:'House or institution', designer:'Designer',director:'Creative director',week:'Fashion week',season:'Season',year:'Year',kind:'Collection type',period:'Decade' };
const field = (e: Edition, k: Field) => k === 'period' ? Math.floor(e.year/10)*10 + 's' : k === 'season' ? seasons[e.season] : String(e[k] ?? '');

function Directory({ c }: { c: Catalog }) {
  const [params, set] = useSearchParams();
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key,value); else next.delete(key);
    set(next, { replace: key === 'q' });
  }
  const q = params.get('q') ?? '';
  const items = c.editions.filter(e => fields.every(k => !params.get(k) || field(e,k) === params.get(k) || (k === 'season' && e.season === params.get(k)))
    && [e.title,...fields.map(k => field(e,k))].join(' ').toLowerCase().includes(q.toLowerCase()));
  return <article className="edition frame page-section">
    <div className="folio">Runway archive / Collections</div><h1>Runway index</h1>
    <div className="editor-links"><Link to="/archive?looks=1">Search individual looks ↗</Link><Link to="/garments">Browse museum garments ↗</Link></div>
    <div className="edition-filters">
      <label>Search<input type="search" value={q} onChange={e => change('q',e.target.value)} placeholder="House, city, designer" /></label>
      {fields.map(k => <label key={k}>{labels[k]}<select value={params.get(k) ?? ''} onChange={e => change(k,e.target.value)}>
        <option value="">All</option>{distinct(c.editions.map(e => field(e,k))).map(x => <option key={x}>{x}</option>)}
      </select></label>)}
      <button className="line-link" onClick={() => set({})}>Clear filters</button>
    </div>
    <p className="note" aria-live="polite">{items.length} records · {items.filter(e => e.looks).length} with cleared images. Years refer to collection seasons.</p>
    <Rows items={items} />
  </article>;
}

function EditionPage({ c, item: e }: { c: Catalog; item: Edition }) {
  const images = c.pictures.filter(p => p.collectionId === e.id);
  const related = c.editions.filter(x => x.id !== e.id && (x.house === e.house || (x.year === e.year && x.season === e.season)))
    .sort((a,b) => Number(b.house === e.house) - Number(a.house === e.house));
  return <article className="edition frame page-section">
    <Link className="line-link" to="/archive">← Runway index</Link>
    <h1>{e.house}</h1><h2>{season(e)} · {e.kind}</h2>
    <dl className="record-facts">
      {Object.entries({ Designer:e.designer,'Creative director':e.director,'Fashion week':e.week,City:e.city,'Show date':e.showDate,'Scheduled date':e.scheduled }).map(([key,value]) =>
        value && <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
      <div><dt>Sources</dt><dd><a href={e.source}>Original coverage ↗</a> {e.calendar && <a href={e.calendar}>Calendar ↗</a>}</dd></div>
    </dl>
    <div className="editor-links"><Link to={'/archive?house='+encodeURIComponent(e.house)}>All records for {e.house} ↗</Link>
      {images.length > 0 && <Link to={'/dna?key='+images[0].key}>Compare the images ↗</Link>}</div>
    {images.length ? <><Plates items={images} /><Analysis c={c} fixed={e.id} /></> :
      <p className="note">Metadata only. Runway photographs have not been cleared for this archive. See the original coverage above.</p>}
    {!!related.length && <section className="spread"><h2>Related collections</h2><Rows items={related.slice(0,5)} /></section>}
  </article>;
}

function Studio({ c, preview = false }: { c: Catalog; preview?: boolean }) {
  const [params, set] = useSearchParams();
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState('');
  const [results, show] = useState<Match[]>();
  const [error, fail] = useState('');
  const [scope, filter] = useState(preview ? 'Historical' : 'All');
  const [house, choose] = useState('');
  const [decade, period] = useState('');
  const [lens, setLens] = useState('');
  const query = c.pictures.find(p => p.key === Number(params.get('key'))) ?? live(c).at(-2) ?? live(c)[0];
  const key = query?.key;
  const cue = !file && c.candidates.find(o => o.key === key && o.dimension === lens);
  useEffect(() => {
    const link = file ? URL.createObjectURL(file) : '';
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);
  useEffect(() => {
    if (!file && !key) return;
    const controller = new AbortController();
    show(undefined); fail('');
    if (file && (file.size > 4000000 || !['image/jpeg','image/png'].includes(file.type))) {
      fail('Choose a JPEG or PNG under 4 MB.'); return;
    }
    fetch(file ? '/api/dna' : '/api/dna/'+key, { signal: controller.signal,
      ...(file ? {method:'POST', body:file, headers:{'Content-Type':file.type}} : {}) })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 400 ? 'Check the image format and pixel dimensions.' : 'Visual search is unavailable.');
        return response.json();
      }).then(data => { if (!controller.signal.aborted) show(data); })
      .catch(err => { if (!controller.signal.aborted) fail(err.message); });
    return () => controller.abort();
  }, [file,key]);
  const matches = (results ?? []).filter(({picture:p}) => {
    if (cue && !c.candidates.some(o => o.key === p.key && o.dimension === lens && o.label === cue.label && o.model === cue.model)) return false;
    if (house && photoName(p) !== house) return false;
    if (decade && (p.firstYear == null || p.lastYear == null || p.firstYear > Number(decade)+9 || p.lastYear < Number(decade))) return false;
    if (scope === 'Historical') return p.key < 0;
    if (scope === 'Runway') return p.key > 0;
    if (scope === 'Other collection') return p.collectionId !== null && p.collectionId !== query?.collectionId;
    if (scope === 'Other credited creator') return p.creator && p.creator !== query?.creator;
    return true;
  });
  const decades = distinct(c.pictures.flatMap(p => {
    if (p.firstYear == null || p.lastYear == null) return [];
    const years = [];
    for (let d=Math.floor(p.firstYear/10)*10; d<=p.lastYear; d+=10) years.push(String(d));
    return years;
  }));
  const content = <>
    {!preview && <div className="edition-filters">
      <label>Archive image<select value={file ? '' : key ?? ''} onChange={e => { setFile(undefined); set({key:e.target.value}); }}>
        {file && <option value="">Your upload</option>}
        {[...live(c),...c.pictures.filter(p => p.key<0)].map(p => <option key={p.key} value={p.key}>{p.dateLabel} · {p.title}</option>)}
      </select></label>
      <label>Upload a reference<input type="file" accept="image/jpeg,image/png" onChange={e => { setFile(e.target.files?.[0]); filter('All'); }} /></label>
      <label>Compare with<select value={scope} onChange={e => filter(e.target.value)}>
        {['All','Runway','Historical',...(!file ? ['Other credited creator','Other collection'] : [])].map(x => <option key={x}>{x}</option>)}
      </select></label>
      <label>Source credit<select value={house} onChange={e => choose(e.target.value)}><option value="">All</option>
        {distinct(c.pictures.map(photoName)).map(x => <option key={x}>{x}</option>)}</select></label>
      {!file && <label>Shared prediction<select value={lens} onChange={e => setLens(e.target.value)}>
        <option value="">Overall appearance</option>
        {c.candidates.filter(o => o.key===key).map(o => <option key={o.dimension} value={o.dimension}>{o.dimension} / {o.label}</option>)}
      </select></label>}
      <label>Decade overlap<select value={decade} onChange={e => period(e.target.value)}><option value="">All</option>
        {decades.map(d => <option key={d} value={d}>{d}s</option>)}</select></label>
    </div>}
    <div className="comparisons">
      {(query || file) && <figure className="query-plate">
        <img src={file ? url : query?.image} alt={file ? 'Uploaded reference' : query?.title} />
        <figcaption>{file ? 'Private reference · processed in memory' : query && <Link to={path(query)}>{query.title} · {query.dateLabel} ↗</Link>}</figcaption>
      </figure>}
      <div>{error ? <ErrorPanel message={error} /> : !results ? <Loading label="Comparing images" /> :
        matches.length ? <div className="matches">{matches.slice(0,preview ? 2 : 100).map(({picture:p,score}) =>
          <Link key={p.key} to={path(p)}><img src={p.image} alt={p.title} /><small>{p.dateLabel} · Cosine {score.toFixed(3)}</small>
            <strong>{p.title}</strong><span>{photoName(p)}</span></Link>)}</div> :
        <p>No eligible matches in this selection.</p>}</div>
    </div>
    <p className="note">CLIP compares the entire photograph. Shared predictions filter results without changing the cosine score. Poses, lighting and backgrounds affect ranking. Similarity does not establish historical influence.</p>
  </>;
  return preview ? content : <article className="edition frame page-section">
    <div className="folio">Image research / {c.pictures.length} eligible references</div><h1>Fashion DNA</h1>
    <p>Choose a runway or museum image, or use a JPEG or PNG you have permission to process. Up to 4 MB and 12 megapixels. Uploads are not saved.</p>
    {content}
    <section className="spread"><h2>Visual profiles</h2>
      {c.editions.filter(e => e.looks).map(e => <div key={e.id}><h3>{e.house} · {e.looks} images</h3><Analysis c={c} fixed={e.id} /></div>)}
      <p className="note">A house signature needs coverage across multiple collections. No featured house has that coverage yet.</p>
    </section>
  </article>;
}

function Analysis({ c, fixed }: { c: Catalog; fixed?: number }) {
  const [dimension, select] = useState('color');
  const [group, change] = useState<Field>('year');
  const [chosen, pick] = useState('');
  const [attribute, setAttribute] = useState('');
  const [includeHistory, history] = useState(false);
  const items = c.editions.filter(e => !fixed || e.id === fixed);
  const grouped = distinct(items.map(e => field(e,group) || 'Unrecorded'));
  const observations = c.candidates.filter(o => o.dimension === dimension);
  const names = distinct(observations.map(o => o.label));
  const label = names.includes(attribute) ? attribute : names[0];
  const has = (p: Picture, value?: string) => observations.some(o => o.key === p.key && (!value || value === o.label));
  const series = grouped.map(name => {
    const editions = items.filter(e => (field(e,group) || 'Unrecorded') === name);
    const photos = live(c).filter(p => editions.some(e => e.id === p.collectionId));
    return { name, photos, count: editions.length };
  });
  if (includeHistory && !fixed) series.unshift({ name:'Museum reference', photos:c.pictures.filter(p => p.key<0),count:0 });
  const active = series.find(row => row.name === chosen);
  return <div className="analysis">
    <div className="edition-filters">
      <label>Candidate dimension<select value={dimension} onChange={e => select(e.target.value)}>
        {distinct(c.candidates.map(o => o.dimension)).map(d => <option key={d}>{d}</option>)}</select></label>
      <label>Candidate attribute<select value={label ?? ''} onChange={e => setAttribute(e.target.value)}>
        {names.map(n => <option key={n}>{n}</option>)}</select></label>
      {!fixed && <><label>Compare by<select value={group} onChange={e => { change(e.target.value as Field); pick(''); }}>
        {(['year','season','house','designer','week'] as const).map(k => <option key={k} value={k}>{labels[k]}</option>)}</select></label>
        <label><input type="checkbox" checked={includeHistory} onChange={e => history(e.target.checked)} /> Include museum reference</label></>}
    </div>
    <p className="note">Model candidates · One top prompt per analyzed image. Select a row to inspect its images. Missing photography is excluded from the denominator.</p>
    {series.map(({name,photos,count}) => {
      const n = photos.filter(p => has(p)).length;
      const k = photos.filter(p => has(p,label)).length;
      return <button key={name} className="chart-row" aria-pressed={name===chosen} onClick={() => pick(chosen===name ? '' : name)}>
        <strong>{name}</strong><span>{count ? count + ' collections' : 'Reference only'}</span>
        <span className="track"><i style={{width: (n ? k*100/n : 0)+'%'}} /></span>
        <span>{n ? k+' / '+n+' · '+Math.round(k*100/n)+'%' : 'No observations'}</span>
      </button>;
    })}
    {active && <><p className="note">{active.name} · Images with candidate “{label}”</p>
      <Plates items={active.photos.filter(p => has(p,label))} /></>}
  </div>;
}

function Trends({ c }: { c: Catalog }) {
  const covered = c.editions.filter(e => e.looks);
  return <article className="edition frame page-section">
    <div className="folio">Trend intelligence / Sample coverage</div>
    <h1>Signals over time</h1>
    <p>{covered.length} of {c.editions.length} collections have photography. {live(c).length} approved runway images are available for comparison.</p>
    <Analysis c={c} />
    <section className="spread"><h2>What the sample supports</h2>
      <p className="note">The pilot covers a single photographed show. Shared stage lighting and repeated poses can shape model labels. Emerging trends, recurring silhouettes and designer rankings are withheld until several independent shows and seasons have reviewed observations.</p>
      <Rows items={covered} />
    </section>
  </article>;
}
