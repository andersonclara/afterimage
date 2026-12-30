import {Analyst} from './analyst';
import { Scanner } from './scanner';
import { Terminal } from './terminal';
import { EvidenceBar, PlateImage, type ObservationGroup } from './foundation';
import { dimensions, instrument, taxonomyVersion } from './instruments';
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
  added: string; looks: number; cover: string | null; coverLicense:string | null; coverCredit:string | null;
};
type Picture = {
  key: number; title: string; image: string; credit: string; creator: string | null;
  dateLabel: string; firstYear: number | null; lastYear: number | null; collectionId: number | null;
  source: string; license: string;
};
type Catalog = {
  editions: Edition[]; pictures: Picture[]; total: number; filtered: number; covered: number;
  facets: Record<string,string[]>; pictureCount: number; runwayCount: number;
  candidates: { key: number; dimension: string; label: string; model: string }[];
};
export type Match = { picture: Picture; score: number };
const path = (p: Picture) => p.key < 0 ? '/garments/' + -p.key : '/looks/' + p.key;
const season = (e: Edition) => e.season === 'other' ? String(e.year) : seasons[e.season] + ' ' + e.year;
const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
const photoName = (p: Picture) => p.creator ?? 'The Met · Costume Institute';
const live = (c: Catalog) => c.pictures.filter(p => p.key > 0);

export function Runway({ view, fallback }: { view: 'home' | 'archive' | 'dna' | 'trends' | 'edition'; fallback: React.ReactNode }) {
  const [params] = useSearchParams();
  const { id } = useParams();
  const request = new URLSearchParams(view === 'archive' ? params : {});
  if (view === 'edition' && id) request.set('edition',id);
  if (params.has('picturePage')) request.set('picturePage',params.get('picturePage')!);
  if (view === 'dna' && params.has('key')) request.set('key',params.get('key')!);
  if (view === 'home' && params.has('order')) request.set('order','recent');
  const { result } = useApi<Catalog>('/api/runway?'+request);
  const [previous, remember] = useState<Catalog>();
  useEffect(() => { if(result.status==='ready') remember(result.data); },[result]);
  if (result.status === 'loading' && !previous) return <div className="frame page-section"><Loading label="Loading runway" /></div>;
  if (result.status === 'error') return <ErrorPanel message={result.error.message} />;
  const c = result.status==='ready' ? result.data : previous!;
  if (!c.total || params.has('looks')) return fallback;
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

function Credit({p}: {p: Picture}) {
  return p.license.startsWith("CC BY") ? <small>{p.credit} / {p.license}</small> : null;
}

function Plates({ items }: { items: Picture[] }) {
  return <div className="plates">{items.map(p => <Link key={p.key} to={path(p)}>
    <PlateImage src={p.image} alt={p.title} />
    <small>{p.dateLabel} / {photoName(p)}</small><strong>{p.title}</strong><Credit p={p} />
  </Link>)}</div>;
}

function Rows({ items }: { items: Edition[] }) {
  return <div className="edition-rows">{items.map(e =>
    <Link key={e.id} to={'/collections/' + e.id}>
      <strong>{e.cover && <img className="edition-cover" loading="lazy" alt="" src={e.cover} />}{e.house}
        {e.coverLicense?.startsWith("CC BY") && <small>{e.coverCredit} / {e.coverLicense}</small>}</strong><span>{season(e)}</span><span>{e.week ?? e.kind}</span>
      <small>{e.looks ? e.looks + ' images' : 'Record only'} ↗</small>
    </Link>)}</div>;
}

function Front({ c }: { c: Catalog }) {
  const shots = live(c);
  const [index, setIndex] = useState(0);
  const feature = shots[0];
  const ordered = feature ? [feature, ...shots.filter(p => p !== feature)] : [];
  const p = ordered[index];
  const [search, order] = useSearchParams();
  const recent = search.has('order');
  const list = recent ? [...c.editions].sort((a,b) => b.added.localeCompare(a.added)) : c.editions;
  return <div className="edition">
    <section className="index-title frame">
      <div className="axis"><span>The Index / Runway research</span><Link to="/dna">Upload an outfit ↗</Link></div>
      <div className="logotype">AFTERIMAGE</div>
      <div className="ticker"><Link to="/">The Terminal ↗</Link>
        <span>{c.covered} / {c.total} collections photographed</span>
        {distinct(c.candidates.filter(a=>a.key>0).map(a=>instrument(a.dimension,a.label)??'')).map(id=>
          <Link key={id} to={'/?symbol='+id}>{id}</Link>)}</div>
    </section>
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
          <button className="line-link" onClick={() => order(recent ? {} : {order:'recent'})}>{recent ? 'By season' : 'Recently added'} ↗</button></div>
        <Rows items={list.slice(0,6)} />
        <Link className="line-link" to="/archive?photos=yes">Photographed shows / </Link> <Link className="line-link" to="/archive">All {c.total} collections ↗</Link>
      </section>
      {shots.length > 0 && <section className="spread">
        <div className="folio">02 / Fashion DNA</div>
        <div className="spread-title"><h2>Visual connections</h2><Link className="line-link" to="/dna">Search by image ↗</Link></div>
        <Studio c={c} preview />
      </section>}
      <section className="spread"><div className="folio">03 / Trend intelligence</div>
        <div className="spread-title"><h2>Signals in the sample</h2><Link className="line-link" to="/">Explore coverage ↗</Link></div>
        <Analysis c={c} />
      </section>
    </div>
  </div>;
}

const fields = ['house','designer','director','week','season','year','kind','period'] as const;
type Field = typeof fields[number];
const labels: Record<Field,string> = { house:'House or institution', designer:'Designer',director:'Creative director',week:'Fashion week',season:'Season',year:'Year',kind:'Collection type',period:'Decade' };


function Pager({ total, size, name='page' }: { total:number; size:number; name?:string }) {
  const [params,set] = useSearchParams();
  const page=Number(params.get(name) || 0);
  if (total<=size && !page) return null;
  function go(n:number) {
    const next=new URLSearchParams(params);
    next.set(name,String(n));
    set(next);
  }
  return <nav className="editor-links" aria-label="Pages">
    <button className="line-link" disabled={!page} onClick={()=>go(page-1)}>Previous</button>
    <span>Page {page+1} of {Math.ceil(total/size)}</span>
    <button className="line-link" disabled={(page+1)*size>=total} onClick={()=>go(page+1)}>Next</button>
  </nav>;
}

function Directory({ c }: { c: Catalog }) {
  const [params, set] = useSearchParams();
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("page");
    if (value) next.set(key,value); else next.delete(key);
    set(next, { replace: key === 'q' });
  }
  const q = params.get('q') ?? '';
  const items = c.editions;
  return <article className="edition frame page-section">
    <div className="folio">Runway archive / Collections</div><h1>Runway index</h1>
    <div className="editor-links"><Link to="/archive?looks=1">Search individual looks ↗</Link><Link to="/garments">Browse museum garments ↗</Link></div>
    <div className="edition-filters">
      <label>Search<input type="search" value={q} onChange={e => change('q',e.target.value)} placeholder="House, city, designer" /></label>
      {fields.map(k => <label key={k}>{labels[k]}<select value={params.get(k) ?? ''} onChange={e => change(k,e.target.value)}>
        <option value="">All</option>{c.facets[k].map(x => <option key={x} value={x}>{k === "season" ? seasons[x as Season] : x}</option>)}
      </select></label>)}
      <label>Photography<select value={params.get('photos') ?? ''} onChange={e=>change('photos',e.target.value)}>
        <option value="">All records</option><option value="yes">With images</option>
      </select></label>
      <button className="line-link" onClick={() => set({})}>Clear filters</button>
    </div>
    <p className="note" aria-live="polite">{items.length} records · {items.filter(e => e.looks).length} with cleared images. Years refer to collection seasons.</p>
    {params.get('photos') === 'yes' && c.pictures.length>0 && <Plates items={c.pictures.filter(p=>items.some(e=>e.id===p.collectionId))} />}
    <Rows items={items} /><Pager total={c.filtered} size={20} />
  </article>;
}

function EditionPage({ c, item: e }: { c: Catalog; item: Edition }) {
  const images = c.pictures.filter(p => p.collectionId === e.id);
  const related = c.editions.filter(x => x.id !== e.id && (x.house === e.house || (x.year === e.year && x.season === e.season)))
    .sort((a,b) => Number(b.house === e.house) - Number(a.house === e.house));
  return <article className="edition frame page-section">
    <Link className="line-link" to="/archive">← Runway index</Link>
    {e.source===e.calendar && <p className="note">Scheduled collection / Appearance not independently confirmed</p>}
    <h1>{e.house}</h1><h2>{season(e)} · {e.kind}</h2>
    <dl className="record-facts">
      {Object.entries({ Designer:e.designer,'Creative director':e.director,'Fashion week':e.week,City:e.city,'Show date':e.showDate,'Scheduled date':e.scheduled }).map(([key,value]) =>
        value && <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
      <div><dt>Sources</dt><dd><a href={e.source}>{e.source === e.calendar ? "Calendar listing" : "Original coverage"} ↗</a> {e.calendar && e.calendar !== e.source && <a href={e.calendar}>Calendar ↗</a>}</dd></div>
    </dl>
    <div className="editor-links"><Link to={'/archive?house='+encodeURIComponent(e.house)}>All records for {e.house} ↗</Link>
      {images.length > 0 && <Link to={'/dna?key='+images[0].key}>Compare the images ↗</Link>}</div>
    <Analyst context={{collection:String(e.id)}} prompt="What credits and dates are documented for this collection?"/>
    {images.length ? <><Plates items={images} /><Pager name="picturePage" total={c.pictureCount} size={24} /><Analysis c={c} fixed={e.id} /></> :
      <p className="note">Metadata only. Runway photographs have not been cleared for this archive. See the original coverage above.</p>}
    {!!related.length && <section className="spread"><h2>Related collections</h2><Rows items={related.slice(0,5)} /></section>}
  </article>;
}

function Studio({ c, preview = false }: { c: Catalog; preview?: boolean }) {
  const [params, set] = useSearchParams();
  const [uploadId, nextUpload] = useState(0);
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState('');
  const [results, show] = useState<Match[]>();
  const [error, fail] = useState('');
  const [scope, filter] = useState(preview ? 'Historical' : 'All');
  const [house, choose] = useState('');
  const [decade, period] = useState('');
  const [lens, setLens] = useState('');
  const query = c.pictures.find(p => p.key === Number(params.get('key'))) ?? live(c).at(-2) ?? live(c)[0] ?? c.pictures[0];
  const key = query?.key;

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
    const filters = new URLSearchParams({scope, credit:house, decade, lens:file?'':lens, limit:preview?'2':'24'});
    fetch((file ? '/api/dna' : '/api/dna/'+key)+'?'+filters, { signal: controller.signal,
      ...(file ? {method:'POST', body:file, headers:{'Content-Type':file.type}} : {}) })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 400 ? 'Check the image format and pixel dimensions.' : 'Visual search is unavailable.');
        return response.json();
      }).then(data => { if (!controller.signal.aborted) show(data); })
      .catch(err => { if (!controller.signal.aborted) fail(err.message); });
    return () => controller.abort();
  }, [file,key,scope,house,decade,lens,preview]);
  const matches = results ?? [];
  const decades = distinct(c.pictures.flatMap(p => {
    if (p.firstYear == null || p.lastYear == null) return [];
    const years = [];
    for (let d=Math.floor(p.firstYear/10)*10; d<=p.lastYear; d+=10) years.push(String(d));
    return years;
  }));
  const content = <>
    {!preview && <div className="edition-filters">
      <label>Archive image<select value={file ? '' : key ?? ''} onChange={e => { setFile(undefined); setLens(''); set({key:e.target.value}); }}>
        {file && <option value="">Your upload</option>}
        {[...live(c),...c.pictures.filter(p => p.key<0)].map(p => <option key={p.key} value={p.key}>{p.dateLabel} · {p.title}</option>)}
      </select></label>
      <label>Upload a reference<input type="file" accept="image/jpeg,image/png" onChange={e => { setFile(e.target.files?.[0]); e.target.value=''; nextUpload(n=>n+1); filter('All'); }} /></label>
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
    {!preview && file && url && <Scanner key={uploadId} file={file} url={url} ready={!!results} clear={()=>{setFile(undefined);nextUpload(n=>n+1);}} />}
    {file && <h2>Whole-image search</h2>}
    <div className="comparisons">
      {(query || file) && <figure className="query-plate">
        <img src={file ? url : query?.image} alt={file ? 'Uploaded reference' : query?.title} />
        <figcaption>{!file && query && <Credit p={query} />}{file ? 'Private reference · processed in memory' : query && <Link to={path(query)}>{query.title} · {query.dateLabel} ↗</Link>}</figcaption>
      </figure>}
      <div>{error ? <ErrorPanel message={error} /> : !results ? <Loading label="Comparing images" /> :
        matches.length ? <div className="matches">{matches.slice(0,preview ? 2 : 100).map(({picture:p,score}) =>
          <Link key={p.key} to={path(p)}><PlateImage src={p.image} alt={p.title} /><small>{p.dateLabel} · Cosine {score.toFixed(3)}</small>
            <strong>{p.title}</strong><Credit p={p} /><span>{photoName(p)}</span></Link>)}</div> :
        <p>No eligible matches in this selection.</p>}</div>
    </div>
    <p className="note">CLIP compares the entire photograph. Shared predictions filter results without changing the cosine score. Poses, lighting and backgrounds affect ranking. Similarity does not establish historical influence.</p>
  </>;
  return preview ? content : <article className="edition frame page-section">
    <div className="folio">Image research / {c.pictureCount} eligible references</div><h1>Fashion DNA</h1>
    <p>Choose a runway or museum image, or use a JPEG or PNG you have permission to process. Up to 4 MB and 12 megapixels. Uploads are not saved.</p>
    <Pager name="picturePage" total={c.pictureCount} size={24} />
    {content}
    <section className="spread"><h2>Visual profiles</h2>
      {c.editions.filter(e => e.looks).map(e => <div key={e.id}><h3>{e.house} · {e.looks} images</h3><Analysis c={c} fixed={e.id} /></div>)}
      <p className="note">A house signature needs coverage across multiple independent collections.</p>
    </section>
  </article>;
}

function Analysis({ fixed }: { c: Catalog; fixed?: number }) {
  const [dimension, select] = useState('color');
  const [group, change] = useState<Field>('year');
  const [chosen, pick] = useState('');
  const [attribute, setAttribute] = useState('');
  const [includeHistory, history] = useState(false);
  const [page,move] = useState(0);
  const args=new URLSearchParams({group,dimension,label:attribute,edition:String(fixed??0),history:String(includeHistory),page:String(page)});
  if(chosen) args.set('row',chosen);
  type Response = {rows:ObservationGroup[]; labels:string[]; more:boolean; pictures:Picture[]};
  const {result}=useApi<Response>('/api/trends?'+args);
  const data=result.status==='ready'?result.data:null;
  const names=data?.labels ?? [];
  useEffect(()=>{if(data && !names.includes(attribute) && names.length) setAttribute(names[0]);},[data,attribute]);
  const label=attribute;
  return <div className="analysis">
    <div className="instrument"><strong>{instrument(dimension,label) ?? (label || dimension)}</strong>
      <span>Model candidates / Taxonomy v{taxonomyVersion}</span></div>
    <div className="edition-filters">
      <label>Candidate dimension<select value={dimension} onChange={e => {select(e.target.value); setAttribute(''); pick(''); move(0);}}>
        {dimensions.map(d => <option key={d}>{d}</option>)}</select></label>
      <label>Candidate attribute<select value={label ?? ''} onChange={e => setAttribute(e.target.value)}>
        {names.map(n => <option key={n}>{n}</option>)}</select></label>
      {!fixed && <><label>Compare by<select value={group} onChange={e => { change(e.target.value as Field); pick(''); move(0); }}>
        {(['year','season','house','designer','week'] as const).map(k => <option key={k} value={k}>{labels[k]}</option>)}</select></label>
        <label><input type="checkbox" checked={includeHistory} onChange={e => {history(e.target.checked); pick('');move(0);}} /> Include museum reference</label></>}
    </div>
    <p className="note">Matching photos / classified photos. Each photograph counts once, even when the same outfit appears twice. Uncertain and unknown labels are excluded. Select a row to inspect its images. Missing photography is excluded from the denominator.</p>
    {result.status==='error' && <ErrorPanel message={result.error.message} />}
    {result.status==='loading' && <p role="status">Loading observations…</p>}
    {data && !names.length && <p role="status">No qualifying candidates for this dimension.</p>}
    {data && names.includes(label) && data.rows.map(row =>
      <EvidenceBar key={row.name} row={row} selected={row.name===chosen}
        onSelect={() => pick(chosen===row.name ? '' : row.name)} />)}
    {page>0 && <button className="line-link" onClick={()=>{pick('');move(page-1)}}>Previous groups</button>}
    {data?.more && <button className="line-link" onClick={()=>{pick('');move(page+1)}}>More groups</button>}
    {chosen && data && <><p className="note">{chosen} / Up to 24 images with candidate {label}</p>
      <Plates items={data.pictures} /></>}
  </div>;
}

function Trends({ c }: { c: Catalog }) {
  return <article className="edition frame page-section">
    <header className="terminal-heading">
      <div><div className="folio">Runway research / Trend intelligence</div>
        <h1>The Terminal</h1></div>
      <Link to="/archive?photos=yes">{c.runwayCount} runway images<br/>{c.covered} of {c.total} collections photographed ↗</Link>
    </header>
    <Terminal facets={c.facets} />
    <h2>Compare groups</h2>
    <Analysis c={c} />
    <section className="spread"><h2>What the sample supports</h2>
      <p className="note">Photographed collections are a small, non-random sample. Shared stage lighting and repeated poses can shape model labels. Emerging trends, recurring silhouettes and designer rankings are withheld until several independent shows and seasons have reviewed observations.</p>
      <Link className="line-link" to="/archive?photos=yes">Browse photographed shows ↗</Link>
    </section>
  </article>;
}
