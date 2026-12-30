import {Analyst} from './analyst';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from './api';
import { PlateImage, type ObservationGroup } from './foundation';
import vocabulary from './instruments.json' with {type:'json'};
import { instrument } from './instruments';
import './terminal.css';

const symbols = Object.entries(vocabulary.dimensions).flatMap(([dimension,labels]) =>
  labels.map(label=>({dimension,label,id:instrument(dimension,label)!})));
type SymbolEntry = typeof symbols[number];
type Evidence = {key:number; title:string; image:string; source:string; credit:string; license:string; creator:string; collectionId:number};
type Series = {rows:ObservationGroup[]; pictures:Evidence[]; models:string[]};
type Facets = Record<string,string[]>;
const filters = {house:'House or institution', designer:'Designer', week:'Fashion week', season:'Season', kind:'Collection type'};
const storage = 'afterimage.watch.v1';
function saved():string[] {
  try {
    const ids:unknown = JSON.parse(localStorage.getItem(storage) || '[]');
    return Array.isArray(ids) ? symbols.filter(s=>ids.includes(s.id)).map(s=>s.id) : [];
  } catch { return []; }
}
function endpoint(entry:SymbolEntry, params:URLSearchParams) {
  return '/api/trends?'+new URLSearchParams({...Object.fromEntries(params),group:'year',dimension:entry.dimension,label:entry.label});
}
function value(row?:ObservationGroup) {
  return row?.analyzed ? row.matches/row.analyzed : null;
}
const format = (x:number|null)=>x===null?'No observations':Math.round(100*x)+'%';
function points(series:Series|undefined, years:number[]) {
  const map = new Map(series?.rows.map(r=>[Number(r.name),r]));
  return years.map(year=>series && series.models?.length===1 ? value(map.get(year)) : null);
}

export function Terminal({facets}:{facets:Facets}) {
  const [url,setUrl]=useSearchParams();
  const entry=symbols.find(s=>s.id===url.get('symbol')) ?? symbols.find(s=>s.id==='COLOR.BLUE')!;
  const [query,search]=useState('');
  const choices=symbols.filter(s=>s.id.replace(/[._]/g,' ').includes(query.trim().toUpperCase().replace(/[._]/g,' ')));
  const [watch,setWatch]=useState(saved);
  const [warning,warn]=useState(false);
  const [rolling,smooth]=useState(false);
  const [overlay,compare]=useState('');
  const [otherHouse,setOther]=useState('');
  const [comparisonField,field]=useState('house');
  const [scope,filter]=useState<Record<string,string>>({});
  const end=Math.max(1,...(facets?.year??[]).map(Number));
  const first=Math.max(1,Math.min(end,...(facets?.year??[]).map(Number)));
  const [[lo,hi],range]=useState([Math.max(first,end-29),end]);
  const [cursor,inspect]=useState<number>();
  const years=Array.from({length:hi-lo+1},(_,i)=>lo+i);
  const params=new URLSearchParams({...scope,start:String(lo),end:String(hi)});
  const base=endpoint(entry,params);
  const coverage=useApi<{eligibleSeasons:number;minimumConsecutive:number}>('/api/signals/coverage?'+new URLSearchParams({dimension:entry.dimension,label:entry.label})).result;
  const {result}=useApi<Series>(base);
  const data=result.status==='ready'?result.data:undefined;
  const line=points(data,years);
  const index=cursor===undefined?Math.max(0,line.map(v=>v!==null).lastIndexOf(true)):Math.min(cursor,years.length-1);
  const year=years[index];
  const row=data?.rows.find(r=>Number(r.name)===year);
  const second=symbols.find(s=>s.id===overlay);
  if(otherHouse) params.set(comparisonField,otherHouse);
  const comparison=useApi<Series>(endpoint(second??entry,params),Boolean(second||otherHouse)).result;
  const alternate=comparison.status==='ready'?comparison.data:undefined;
  const compatible=alternate?.models?.length===1 && alternate.models[0]===data?.models?.[0];
  const extra=points(compatible?alternate:undefined,years);
  const moving=line.map((v,i)=>i>=2 && v!==null && line[i-1]!==null && line[i-2]!==null
    ? (v+line[i-1]!+line[i-2]!)/3 : null);
  const x=(i:number)=>years.length===1?500:45+i*910/(years.length-1);
  const y=(v:number)=>28+188*(1-v);
  function plot(values:(number|null)[],style:string) {
    return <g className={style}>{values.map((v,i)=>v===null?null:<g key={i}>
      {i>0 && values[i-1]!==null && <line x1={x(i-1)} x2={x(i)} y1={y(values[i-1]!)} y2={y(v)} />}

    </g>)}</g>;
  }
  function select(id:string) { setUrl({symbol:id}); search(''); inspect(undefined); }
  function adjust(a:number,b:number) {
    range([a,b]); inspect(undefined);
  }
  function toggle() {
    const next=watch.includes(entry.id)?watch.filter(id=>id!==entry.id):[...watch,entry.id];
    try { localStorage.setItem(storage,JSON.stringify(next)); setWatch(next); warn(false); } catch { warn(true); }
  }
  return <section className="terminal" aria-label="Trend Terminal">
    <div className="instrument"><strong>{entry.id}</strong>
      <button aria-pressed={watch.includes(entry.id)} onClick={toggle}>{watch.includes(entry.id)?'✓ Watching':'+ Watch'}</button></div>
    {warning && <p role="alert">Browser storage unavailable. Watchlist unchanged.</p>}
    {watch.length>0 && <div className="rail">Saved here {watch.map(id=><button key={id} onClick={()=>select(id)}>{id}</button>)}</div>}
    <div className="controls">
      <label>Find instrument<input type="search" placeholder="Color, pleated…" value={query} onChange={e=>search(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter' && choices.length) select(choices[0].id);}} /></label>
      <label>Instrument<select value={choices.some(c=>c.id===entry.id)?entry.id:''} onChange={e=>select(e.target.value)}>
        <option disabled value="">{choices.length?'Choose a match':'No matches'}</option>
        {choices.map(s=><option key={s.id}>{s.id}</option>)}</select></label>
      <label>Overlay<select value={overlay} onChange={e=>{compare(e.target.value);setOther('');}}>
        <option value="">None</option>{symbols.map(s=><option key={s.id}>{s.id}</option>)}</select></label>
      <label>Comparison field<select value={comparisonField} onChange={e=>{field(e.target.value);setOther('');}}>
        <option value="house">House / org.</option><option value="designer">Designer</option><option value="season">Season</option>
      </select></label>
      <label>Comparison sample<select value={otherHouse} onChange={e=>{setOther(e.target.value);compare('');}}>
        <option value="">None</option>{facets?.[comparisonField]?.map(h=><option key={h}>{h}</option>)}</select></label>
    </div>
    <details><summary>Filter sample · {Object.values(scope).filter(Boolean).length} active</summary>
      <div className="controls">{Object.entries(filters).map(([key,name])=><label key={key}>{name}
        <select aria-label={name} value={scope[key]??''} onChange={e=>{filter({...scope,[key]:e.target.value});inspect(undefined);}}>
          <option value="">All</option>{facets?.[key]?.map(v=><option key={v}>{v}</option>)}</select></label>)}</div></details>
    <div className="rail">
      <label>From <select value={lo} onChange={e=>adjust(+e.target.value,hi)}>
        {Array.from({length:Math.min(30,hi-first+1)},(_,i)=><option key={i}>{hi-i}</option>)}</select></label>
      <label>Through <select value={hi} onChange={e=>adjust(lo,+e.target.value)}>
        {Array.from({length:Math.min(30,end-lo+1)},(_,i)=><option key={i}>{lo+i}</option>)}</select></label>
      <button disabled={lo<=first} onClick={()=>adjust(lo-1,hi-1)}>← Earlier</button>
      <button disabled={hi>=end} onClick={()=>adjust(lo+1,hi+1)}>Later →</button>
      <button disabled={lo===hi} onClick={()=>adjust(lo+1,hi)}>Zoom in</button>
      <button disabled={hi-lo>=29||lo===first&&hi===end} onClick={()=>lo>first?adjust(lo-1,hi):adjust(lo,hi+1)}>Zoom out</button>
      <label><input type="checkbox" checked={rolling} onChange={e=>smooth(e.target.checked)}/> 3-year mean</label>
    </div>
    {comparison.status==='error' && (second||otherHouse) && <p role="alert">Comparison unavailable.</p>}
    {result.status==='error' ? <p role="alert">Could not load observations.</p> : !data ? <p role="status">Loading series…</p> :
      data.models?.length>1 ? <p>Mixed classifier versions. Narrow the sample.</p> : <>
      <div className="readout"><b>{year}</b><strong>{format(line[index])}</strong>
        <span>{row?.matches??0} matches / {row?.analyzed??0} classified · {row?.eligible??0} photos · {row?.collections??0} {row?.collections===1?'collection':'collections'}</span></div>
      <div id="chart" className="plot" onPointerMove={e=>{
        if(e.pointerType==='touch') return;
        const box=e.currentTarget.getBoundingClientRect();
        inspect(Math.max(0,Math.min(years.length-1,Math.round(((e.clientX-box.left)*1000/box.width-45)*(years.length-1)/910))));
      }}>
        <svg viewBox="0 0 1000 244" preserveAspectRatio="none" aria-hidden="true">
          {[0,.25,.5,.75,1].map(v=><line key={v} x1="45" x2="955" y1={y(v)} y2={y(v)}/>)}
          {years.map((yr,i)=><line key={yr} x1={x(i)} x2={x(i)} y1="18" y2="226" className={i===index?'cursor':''}/>)}
          {line[index]!==null && <line className="cursor" x1="45" x2="955" y1={y(line[index]!)} y2={y(line[index]!)}/>}
          {(second||otherHouse)&&plot(extra,'compare')}{plot(line,'primary-line')}{rolling&&plot(moving,'average')}
        </svg>
        <span>100%</span><span>0%</span>
        {rolling&&moving.map((v,i)=>v===null?null:<i key={i} className="point ring" style={{left:x(i)/10+'%',top:y(v)/244*100+'%'}}/>)}
        {line.map((v,i)=>v===null?null:<i key={i} className="point" style={{left:x(i)/10+'%',top:y(v)/244*100+'%'}}/>)}
        {(second||otherHouse)&&extra.map((v,i)=>v===null?null:<i key={i} className="point square" style={{left:x(i)/10+'%',top:y(v)/244*100+'%'}}/>)}
      </div>
      <input type="range" aria-label="Inspect year" min={0} max={years.length-1} value={index} aria-valuetext={String(year)} onChange={e=>inspect(+e.target.value)}/>
      <div className="axis"><span>{lo}</span><span>Collection year</span><span>{hi}</span></div>
      <p>● {entry.id} · {Object.values(scope).filter(Boolean).join(' / ')||'All editions'} {second||otherHouse? ` / □ ${otherHouse||overlay} · ${compatible?format(extra[index]):'No comparable data'}`:''}
        {rolling?' / ◯ Three consecutive years · '+format(moving[index]):''}</p>
      <Analyst context={{...scope,year:String(year),dimension:entry.dimension,label:entry.label,
        ...(second||otherHouse?{dimension2:(second??entry).dimension,label2:(second??entry).label,...(otherHouse?{[comparisonField+'2']:otherHouse}:{})}:{})}}
        prompt={second||otherHouse?'Compare these chart observations':'What does this sample show?'}/>
      {coverage.status==='ready'&&<p>Forecast withheld / {coverage.data.eligibleSeasons} qualifying seasons across the archive. At least {coverage.data.minimumConsecutive} consecutive seasons are required.</p>}
      <p>Share of classified photographs. Gaps mean missing evidence. Multiple views may show one outfit. Forecasts and recurrence require broader coverage.</p>
      {line[index]!==null && row?.matches ? <Gallery url={base+'&row='+year}/> : <p>{line[index]===null?'No classified sample for this year.':'No matching photographs.'}</p>}
    </>}
  </section>;
}

function Gallery({url}:{url:string}) {
  const [stable,set]=useState(url);
  useEffect(()=>{const id=setTimeout(()=>set(url),130);return ()=>clearTimeout(id);},[url]);
  const {result}=useApi<Series>(stable);
  if(stable!==url||result.status==='loading') return <p role="status">Loading evidence…</p>;
  if(result.status==='error') return <p role="alert">Evidence unavailable.</p>;
  return <div className="proof">{result.data.pictures.map(p=><figure key={p.key}>
    <Link to={'/looks/'+p.key}><PlateImage src={p.image} alt={p.title}/></Link>
    <figcaption><Link to={'/collections/'+p.collectionId}>{p.creator} ↗</Link><br/>{p.title}<br/>
      <a href={p.source}>{p.credit} · {p.license}</a></figcaption>
  </figure>)}</div>;
}
