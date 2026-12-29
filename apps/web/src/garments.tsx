import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useApi } from './api';
import { ErrorPanel, Loading, MissingPage } from './ui';

type Garment = {
  id: number; externalId: string; accession: string; title: string;
  dateLabel: string | null; creators: string | null; materials: string | null;
  credit: string | null; citation: string; licenseUrl: string; policyUrl: string;
  searchable: boolean; redistributable: boolean;
};

function GarmentGrid({ items }: { items: Garment[] }) {
  return <ul className="look-grid">
    {items.map(g => <li className="look-card" key={g.id}>
      <Link className="look-card-link" to={'/garments/' + g.id}>
        <div className="look-card-image">
          <img style={{ objectFit: 'contain' }} src={`/api/garments/${g.id}/image`} loading="lazy" alt="" />
        </div>
        <div className="look-card-body">
          <p className="eyebrow">{g.dateLabel ?? 'Undated'} · {g.accession}</p>
          <h3>{g.title}</h3>
          <p className="look-card-designer">{g.creators ?? 'Creator not recorded'}</p>
        </div>
      </Link>
    </li>)}
  </ul>;
}

export function GarmentArchive() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? 0);
  const q = params.get('q') ?? '';
  const { result } = useApi<Garment[]>('/api/garments?q=' + encodeURIComponent(q)+'&page='+page);
  return <article className="frame page-section">
    <header className="page-heading">
      <Link className="text-link" to="/archive">← Runway archive</Link>
      <h1>Museum garments</h1>
      <p>The Metropolitan Museum of Art · Costume Institute · Open Access (CC0)</p>
      <p>Dates follow the museum catalogue. Open a garment to explore visually similar objects.</p>
    </header>
    <div className="search-form">
      <label htmlFor="museum-query">Search by creator, date, material or accession</label>
      <div className="search-row">
        <input id="museum-query" type="search" value={q} maxLength={200}
          onChange={event => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} />
      </div>
    </div>
    {result.status === 'loading' && <Loading label="Loading museum garments" />}
    {result.status === 'error' && <ErrorPanel message={result.error.message} />}
    {result.status === 'ready' && <>
      <h2 className="results-heading" aria-live="polite">{result.data.length} museum {result.data.length === 1 ? 'object' : 'objects'}</h2>
      <GarmentGrid items={result.data} />
      {page>0 && <button onClick={()=>setParams({q,page:String(page-1)})}>Previous</button>}
      {result.data.length===24 && <button onClick={()=>setParams({q,page:String(page+1)})}>Next</button>}
    </>}
  </article>;
}

function SimilarGarments({ id }: { id: number }) {
  const { result } = useApi<{ items: Garment[] }>(`/api/garments/${id}/similar`);
  return <section className="editorial-section">
    <h2>Fashion DNA · Similar museum garments</h2>
    <p>CLIP compares images. A visual match does not establish a shared maker or historical influence.</p>
    {result.status === 'loading' && <Loading label="Comparing garments" />}
    {result.status === 'error' && <p>Visual search is unavailable for this image.</p>}
    {result.status === 'ready' && (result.data.items.length
      ? <GarmentGrid items={result.data.items} /> : <p>No other approved matches are available.</p>)}
  </section>;
}

export function GarmentPage() {
  const { id } = useParams();
  const { result } = useApi<Garment>('/api/garments/' + encodeURIComponent(id ?? ''));
  if (result.status === 'loading') return <Loading label="Loading garment" />;
  if (result.status === 'error') return result.error.status === 404
    ? <MissingPage label="Garment" /> : <ErrorPanel message={result.error.message} />;
  const g = result.data;
  return <article className="frame page-section">
    <Link className="text-link back-link" to="/garments">← Museum garments</Link>
    <div className="look-detail">
      <figure className="detail-image">
        <img src={`/api/garments/${g.id}/image`} alt={[g.title, g.dateLabel, g.materials].filter(Boolean).join(', ')} />
        <figcaption>The Metropolitan Museum of Art · {g.credit ?? 'Costume Institute'}</figcaption>
      </figure>
      <div className="look-description">
        <p className="eyebrow">Costume Institute · {g.dateLabel ?? 'Undated'}</p>
        <h1>{g.title}</h1>
        <dl className="record-facts">
          <div><dt>Creators</dt><dd>{g.creators ?? 'Not recorded'}</dd></div>
          <div><dt>Materials</dt><dd>{g.materials ?? 'Not recorded'}</dd></div>
          <div><dt>Accession</dt><dd>{g.accession}</dd></div>
          <div><dt>Catalogue</dt><dd><a href={g.citation}>The Met · Object {g.externalId}</a></dd></div>
          <div><dt>Image</dt><dd><a href={g.policyUrl}>Open Access</a> · <a href={g.licenseUrl}>CC0 1.0</a></dd></div>
        </dl>
        {g.redistributable && <a className="text-link" href={`/api/garments/${g.id}/download`}>Download museum image</a>}
      </div>
    </div>
    {g.searchable && <><Link className="text-link" to={'/dna?key=-'+g.id}>Compare with runway looks</Link><SimilarGarments id={g.id} /></>}
  </article>;
}
