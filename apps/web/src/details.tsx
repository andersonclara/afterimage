import { Link, useParams, useSearchParams } from 'react-router-dom';
import { archiveUrl, useApi } from './api';
import type { Collection, Designer, Look, Page } from './api';
import { CollectionList, ErrorPanel, FixtureLabel, Loading, LookGrid, LookImage, MissingPage, Pagination, Source, seasonLine } from './ui';

function DetailError({ label, status, message, retry }: { label: string; status: number; message: string; retry: () => void }) {
  if (status === 404 || status === 400) return <MissingPage label={label} />;
  return <div className="frame page-section"><h1>{label}</h1><ErrorPanel message={message}
    action={<button className="button secondary" onClick={retry}>Retry</button>} /></div>;
}

function BackToArchive() {
  return <Link to="/archive" className="text-link back-link"><span aria-hidden="true">←</span> Archive</Link>;
}

export function DesignerPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const designer = useApi<Designer>('/api/designers/' + encodeURIComponent(id ?? ''));
  const collectionQuery = new URLSearchParams({ designerId: id ?? '', page: params.get('page') ?? '0', size: '12' });
  const collections = useApi<Page<Collection>>('/api/collections?' + collectionQuery);
  if (designer.result.status === 'loading') return <div className="frame page-section"><Loading label="Loading designer" /></div>;
  if (designer.result.status === 'error') return <DetailError label="Designer" status={designer.result.error.status} message={designer.result.error.message} retry={designer.retry} />;
  const data = designer.result.data;

  return <article className="frame page-section">
    <BackToArchive />
    <header className="page-heading">
      <p className="eyebrow">Designer record</p>
      <h1>{data.name}</h1>
      {collections.result.status === 'ready' && collections.result.data.items.some(collection => collection.developmentFixture) && <FixtureLabel />}
    </header>
    <dl className="record-facts">
      <div><dt>Country</dt><dd>{data.country ?? 'Unknown'}</dd></div>
      <div><dt>Founded</dt><dd>{data.yearFounded ?? 'Unknown'}</dd></div>
    </dl>
    <section className="editorial-section">
      <div className="section-heading"><h2>Collections</h2>
        <Link className="text-link" to={archiveUrl({ designerId: data.id })}>Browse looks <span aria-hidden="true">→</span></Link></div>
      {collections.result.status === 'loading' && <Loading label="Loading collections" />}
      {collections.result.status === 'error' && <ErrorPanel message={collections.result.error.message}
        action={<button className="button secondary" onClick={collections.retry}>Retry collections</button>} />}
      {collections.result.status === 'ready' && <>
        {collections.result.data.items.length > 0 ? <CollectionList collections={collections.result.data.items} /> : <p>No collections on this page.</p>}
        <Pagination page={collections.result.data} />
      </>}
    </section>
  </article>;
}

export function CollectionPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const collection = useApi<Collection>('/api/collections/' + encodeURIComponent(id ?? ''));
  const lookQuery = new URLSearchParams({ collectionId: id ?? '', page: params.get('page') ?? '0', size: '12', sort: 'look-number' });
  const looks = useApi<Page<Look>>('/api/looks?' + lookQuery);
  if (collection.result.status === 'loading') return <div className="frame page-section"><Loading label="Loading collection" /></div>;
  if (collection.result.status === 'error') return <DetailError label="Collection" status={collection.result.error.status} message={collection.result.error.message} retry={collection.retry} />;
  const data = collection.result.data;

  return <article className="frame page-section">
    <BackToArchive />
    <header className="page-heading">
      <p className="eyebrow">{seasonLine(data)}</p>
      <h1>{data.title.replace(/^Development Fixture · /, '')}</h1>
      <p><Link className="text-link" to={'/designers/' + data.designerId}>{data.designerName} <span aria-hidden="true">↗</span></Link></p>
      {data.developmentFixture && <FixtureLabel />}
    </header>
    <dl className="record-facts">
      <div><dt>Collection type</dt><dd>{data.developmentFixture ? 'Synthetic development collection' : data.collectionType}</dd></div>
      <div><dt>Provenance</dt><dd><Source url={data.sourceUrl} /></dd></div>
    </dl>
    <section className="editorial-section">
      <div className="section-heading"><h2>Looks</h2></div>
      {looks.result.status === 'loading' && <Loading label="Loading collection looks" />}
      {looks.result.status === 'error' && <ErrorPanel message={looks.result.error.message}
        action={<button className="button secondary" onClick={looks.retry}>Retry looks</button>} />}
      {looks.result.status === 'ready' && <>
        {looks.result.data.items.length > 0 ? <LookGrid looks={looks.result.data.items} /> : <p>No looks on this page.</p>}
        <Pagination page={looks.result.data} />
      </>}
    </section>
  </article>;
}

function SimilarLooks({ id }: { id: number }) {
  const { result, retry } = useApi<{ version: string; items: Look[] }>(`/api/looks/${id}/similar`);
  return <section className="editorial-section">
    <h2>Fashion DNA ? Visually similar looks</h2>
    {result.status === 'loading' && <Loading label="Finding similar looks" />}
    {result.status === 'error' && (result.error.status === 404
      ? <p>This image has not been indexed yet.</p>
      : <ErrorPanel message="Visual search is unavailable." action={<button className="button secondary" onClick={retry}>Retry</button>} />)}
    {result.status === 'ready' && (result.data.items.length
      ? <LookGrid looks={result.data.items} /> : <p>No other approved matches are available.</p>)}
  </section>;
}

export function LookPage() {
  const { id } = useParams();
  const look = useApi<Look>('/api/looks/' + encodeURIComponent(id ?? ''));
  if (look.result.status === 'loading') return <div className="frame page-section"><Loading label="Loading look" /></div>;
  if (look.result.status === 'error') return <DetailError label="Look" status={look.result.error.status} message={look.result.error.message} retry={look.retry} />;
  const data = look.result.data;

  return <article className="frame page-section">
    <BackToArchive />
    <div className="look-detail">
      <figure className="detail-image">
        <LookImage key={data.image.url} image={data.image} eager />
        <figcaption>
          <span>{data.image.credit}</span>
          {data.image.rightsStatus === 'development-fixture' && <a className="text-link" href={data.image.url}>View original colors</a>}
        </figcaption>
      </figure>
      <div className="look-description">
        <p className="eyebrow">{seasonLine(data.collection)}</p>
        <h1>{data.title.replace(/^Development Fixture · /, '')}</h1>
        {data.collection.developmentFixture && <FixtureLabel />}
        <p className="detail-caption">{data.description ?? 'No description is recorded for this look.'}</p>
        <dl className="record-facts">
          <div><dt>Designer</dt><dd><Link className="text-link" to={'/designers/' + data.collection.designerId}>{data.collection.designerName}</Link></dd></div>
          <div><dt>Collection</dt><dd><Link className="text-link" to={'/collections/' + data.collection.id}>{data.collection.title}</Link></dd></div>
          <div><dt>Look number</dt><dd>{data.lookNumber ?? 'Unknown'}</dd></div>
          <div><dt>License</dt><dd>{data.image.license.startsWith("CC BY") ? <a href={data.image.license.split(" ").at(-1)}>{data.image.license}</a> : data.image.license}</dd></div>
          <div><dt>Source</dt><dd><Source url={data.image.sourceUrl} /></dd></div>
        </dl>
        <section className="attributes" aria-labelledby="attributes">
          <h2 id="attributes">Reviewed attributes</h2>
          {data.attributes.length > 0 ? <ul className="active-filters">
            {data.attributes.map(tag => <li key={tag.category + ':' + tag.slug}>
              <Link to={archiveUrl({ attribute: tag.category + ':' + tag.slug })}>
                <span>{tag.category}</span> {tag.label} <span aria-hidden="true">↗</span>
              </Link>
            </li>)}
          </ul> : <p>No reviewed attributes are available.</p>}
        </section>
      </div>
    </div>
    {!data.collection.developmentFixture && data.image.rightsStatus === 'approved' && <><Link className="text-link" to={'/dna?key='+data.id}>Compare across decades</Link><SimilarLooks id={data.id} /></>}
  </article>;
}

