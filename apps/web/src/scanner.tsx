import {Analyst} from './analyst';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import type {Match} from './runway';
import {useApi} from './api';
import {instrument} from './instruments';
import './scanner.css';

type Trait={dimension:string;label:string|null;state:'unknown'|'uncertain'|'candidate'};
type View={name:string;mask:string|null;score:number|null;colors:string[];attributes:Trait[];matches:Match[]};
type Scan={garmentMatches?:Match[][];study?:string;parser:string|null;views:View[]};
const overlay=(v:View)=>'data:image/png;base64,'+v.mask;
const route=(p:Match['picture'])=>p.key<0?'/garments/'+(-p.key):'/looks/'+p.key;
const candidates=(v:View)=>v.attributes.filter(a=>a.state==='candidate'&&a.label);
function reading(v:View) {
  const run=v.matches.find(m=>m.picture.key>0)?.picture;
  const past=v.matches.find(m=>m.picture.key<0)?.picture;
  const labels=candidates(v).map(a=>a.label);
  return [labels.length?'CLIP suggests '+labels.join(', ')+'.':'No attribute cleared both candidate thresholds.',
    run?'Nearest runway frame: '+(run.creator||run.title)+' ('+run.dateLabel+').':'',
    past?'The closest museum reference is '+past.title+' ('+past.dateLabel+').':'',
    'Visual resemblance cannot establish design influence.'].join(' ');
}

async function exportReport(url:string,v:View,story:boolean) {
  const photo=new Image();
  photo.src=url;
  await photo.decode();
  const c=document.createElement('canvas');
  c.width=1080;c.height=story?1920:1350;
  const ctx=c.getContext('2d')!;
  const text=(value:string,x:number,y:number,font:string,color='#F4F2ED')=>{
    ctx.fillStyle=color;ctx.font=font;ctx.fillText(value,x,y,970);
  };
  ctx.fillStyle='#193D38';ctx.fillRect(0,0,c.width,c.height);
  text('AFTERIMAGE',52,126,'bold 128px Arial');
  text('FASHION DNA     /     '+v.name.toUpperCase()+'     /     MODEL STUDY',56,184,'26px monospace','#A5C9B8');
  const height=c.height-765;
  const scale=Math.min(970/photo.width,height/photo.height);
  const w=photo.width*scale,h=photo.height*scale;
  ctx.drawImage(photo,(1080-w)/2,220+(height-h)/2,w,h);
  if(v.mask){
    const mask=new Image();mask.src=overlay(v);await mask.decode();
    ctx.globalAlpha=.26;ctx.drawImage(mask,(1080-w)/2,220+(height-h)/2,w,h);ctx.globalAlpha=1;
  }
  v.colors.forEach((hex,i)=>{
    ctx.fillStyle=hex;ctx.fillRect(55+i*242,245+height,238,60);
    text(hex,55+i*242,height+342,'24px monospace');
  });
  text(candidates(v).map(a=>a.label).join(' / ')||'Attributes unresolved',52,height+426,'italic 56px Georgia');
  text('VISUAL REFERENCES    /    RESEMBLANCE ONLY',55,height+486,'24px monospace','#A5C9B8');
  [v.matches.find(m=>m.picture.key>0),v.matches.find(m=>m.picture.key<0)].forEach((m,i)=>{
    if(!m)return;
    const p=m.picture;
    text(p.dateLabel+'  /  '+p.title+'  /  '+(p.creator??'The Met'),55,height+538+i*90,'30px Arial');
    text(p.source,55,height+571+i*90,'22px monospace','#D0DFD8');
  });
  text('Predictions are provisional. Material appearance cannot verify composition.',55,c.height-40,'22px Arial');
  const link=document.createElement('a');
  link.href=c.toDataURL('image/png');link.download=story?'afterimage-story.png':'afterimage-portrait.png';link.click();
}

function EvidenceNote({trait}:{trait:Trait}) {
  const id=instrument(trait.dimension,trait.label!);
  const params=new URLSearchParams({dimension:trait.dimension,label:trait.label!,group:'year'});
  const {result}=useApi<{rows:{name:string;matches:number;analyzed:number;collections:number}[];models:string[];more:boolean}>('/api/trends?'+params,!!id);
  if(!id||result.status!=='ready'||!result.data.rows) return null;
  const sample=result.data;
  const row=sample.rows.filter(r=>r.analyzed>0&&r.matches>0).at(-1);
  return <p><Link to={'/trends?symbol='+id}>{id} ↗</Link> / {row&&sample.models?.length===1&&!sample.more?
    row.name+' recorded '+row.matches+' matching photographs out of '+row.analyzed+' classified. This sample cannot establish a trend.':
    'Insufficient comparable evidence.'}</p>;
}

export function Scanner({file,url,ready,clear}:{file:File;url:string;ready:boolean;clear:()=>void}) {
  const [report,set]=useState<Scan>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState('');
  const [index,select]=useState(0);
  const [hover,peek]=useState<number>();
  const [swatch,color]=useState(0);
  const [garment,mode]=useState(false);
  const [position,scrub]=useState(0);
  const [opacity,opacityTo]=useState(38);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>{
    if(report?.study)void fetch('/api/analyst/clear',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({study:report.study}),keepalive:true}).catch(()=>{});
  },[report?.study]);
  const map=useRef<HTMLCanvasElement[]>([]);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function start(){
    const controller=new AbortController();request.current=controller;wait(true);fail('');
    try {
      const res=await fetch('/api/dna/scan',{method:'POST',body:file,headers:{'Content-Type':file.type},signal:controller.signal,cache:'no-store'});
      if(!res.ok)throw Error(res.status===429?'Inference busy. Try again in a minute.':'Scan unavailable. Whole-image search remains available.');
      const data:Scan=await res.json();
      map.current=await Promise.all(data.views.map(async v=>{
        const c=document.createElement('canvas');
        if(v.mask){
          const img=new Image();img.src=overlay(v);await img.decode();
          c.width=img.width;c.height=img.height;c.getContext('2d',{willReadFrequently:true})!.drawImage(img,0,0);
        }
        return c;
      }));
      if(!controller.signal.aborted)set(data);
    }catch(e){if(!controller.signal.aborted)fail((e as Error).message);}
    finally{wait(false);}
  }
  function choose(i:number){select(i);mode(false);color(0);scrub(0);peek(undefined);}
  function hit(e:React.PointerEvent<HTMLDivElement>){
    const box=e.currentTarget.getBoundingClientRect();
    return Math.max(0,map.current.findIndex((c,i)=>i>0&&c.getContext('2d')!.getImageData(
      Math.floor((e.clientX-box.left)*c.width/box.width),Math.floor((e.clientY-box.top)*c.height/box.height),1,1).data[3]>0));
  }
  const v=report?.views[index];
  const regions=report?.garmentMatches?.[index]??[];
  const timeline=(garment?regions:v?.matches)?.slice().sort((a,b)=>(a.picture.firstYear??9999)-(b.picture.firstYear??9999))??[];
  const selected=timeline[position];
  const active=hover??index;
  return <section id="outfit" className="scanner" aria-label="Outfit scanner">
    <div className="dna-bar"><span>AFTERIMAGE / Private study</span><button onClick={clear}>Clear upload ×</button></div>
    <div className="dna-grid">
      <div className="dna-stage">
        <div className={'dna-target'+(busy?' scanning':'')} onPointerMove={e=>{if(e.pointerType==='mouse')peek(hit(e)||undefined);}}
          onPointerLeave={()=>peek(undefined)} onPointerUp={e=>choose(hit(e))}>
          <img src={url} alt="Private outfit reference"/>
          {report?.views.map((r,i)=>r.mask&&<img key={i} src={overlay(r)} alt="" className="dna-mask"
            style={{opacity:active===i?opacity/100:active===0?.19:0}}/>)}
        </div>
        {v&&<label>Mask intensity <input type="range" min="0" max="85" value={opacity} onChange={e=>opacityTo(+e.target.value)} /></label>}
      </div>
      <div className="dna-read">
        {!v?<><small>01 / Your photograph</small><h2>Read the<br/><em>silhouette.</em></h2>
          <p>Scan one outfit at a time. Look for garment shapes, sample colors and compare the details across eras.</p>
          <button className="scan-action" disabled={!ready||busy} onClick={start}>{busy?'Tracing garments…':'Scan this outfit ↗'}</button>
          <p role="status">{busy?'Running local models. The first scan may take a moment.':'Processed in memory on the local server. No external AI, training or public posting.'}</p></>:
          <><small>View {String(index+1).padStart(2,'0')} / {report!.views.length} · Model study</small>
          <h2>{v.name}</h2>
          <div className="dna-tabs">{report!.views.map((r,i)=><button key={i} aria-pressed={index===i} onClick={()=>choose(i)}
            onMouseEnter={()=>peek(i)} onMouseLeave={()=>peek(undefined)}>{r.name}</button>)}</div>
          <p>{!report!.parser?'Segmentation model unavailable.':report!.views.length===1?'No garment region passed the mask thresholds.':
            v.score===null?'Select a highlighted garment or use the controls above.':'Predicted class · Mean pixel score '+v.score.toFixed(2)+' (uncalibrated).'}</p>
          <div className="dna-colors">{v.colors.map((hex,i)=><button key={i} style={{background:hex}} aria-label={'Inspect '+hex} aria-pressed={i===swatch} onClick={()=>color(i)}/>)}</div>
          <small>Measured pixels / {v.colors[swatch]}</small>
          <dl>{v.attributes.map(a=>{
            const id=a.label&&a.state==='candidate'?instrument(a.dimension,a.label):null;
            return <div key={a.dimension}><dt>{a.dimension}</dt><dd>{id?<Link to={'/trends?symbol='+id}>{a.label} ↗</Link>:a.label??'Unknown'}
              {a.state==='uncertain'?' · uncertain':''}</dd></div>;
          })}</dl>
          <p>CLIP predictions only. Appearance cannot confirm fabric composition. Links open the archive sample.</p></>}
        {error&&<p role="alert">{error}</p>}
      </div>
    </div>
    {v&&<><div className="dna-story">
      {report?.study&&<Analyst context={{study:report.study,view:String(index)}} prompt="Interpret this selection and its historical visual matches."/>}<small>02 / Visual echoes</small><h2>{reading(v)}</h2>
      <div className="dna-tabs">{[true,false].map(run=>{
        const m=v.matches.find(x=>run?x.picture.key>0:x.picture.key<0);
        return m&&<button key={m.picture.key} onClick={()=>{mode(false);scrub(v.matches.slice().sort((a,b)=>(a.picture.firstYear??9999)-(b.picture.firstYear??9999)).indexOf(m));}}>Inspect nearest {run?'runway':'museum'} match</button>;
      })}</div>
      {candidates(v).filter(a=>instrument(a.dimension,a.label!)).slice(0,1).map(a=><EvidenceNote key={a.dimension+a.label} trait={a}/>)}</div>
    {!!index&&<div className="dna-tabs"><button aria-pressed={!garment} onClick={()=>{mode(false);scrub(0);}}>Whole archive frames</button>
      <button aria-pressed={garment} disabled={!regions.length} onClick={()=>{mode(true);scrub(0);}}>Same predicted category ({regions.length})</button></div>}
    {garment&&<p>Comparing masked regions. Full photographs are shown for context. The interpretation above uses the original frame search.</p>}
    {selected&&<><div className="dna-dates">{timeline.map(({picture:p},i)=><button key={p.key} aria-pressed={i===position} onClick={()=>scrub(i)}>{p.dateLabel}</button>)}</div>
      <input aria-label="Explore visual references" type="range" value={position} min={0} max={timeline.length-1} onChange={e=>scrub(+e.target.value)}/>
      <div className="dna-pair"><img src={url} alt="Outfit comparison"/><img key={selected.picture.key} className="plate-image" src={selected.picture.image} alt={selected.picture.title}/></div>
      <p><Link to={route(selected.picture)}>{selected.picture.title} · {selected.picture.dateLabel} ↗</Link> / {selected.picture.key>0?'Runway':'Museum'} · Cosine {selected.score.toFixed(3)}</p>
      <a href={selected.picture.source}>{selected.picture.credit} · {selected.picture.license}</a></>}
      <div className="dna-bar"><span>03 / Save locally · Includes your photo</span>
        {[false,true].map(story=><button key={String(story)} onClick={()=>exportReport(url,v,story).catch(()=>fail('PNG export failed.'))}>{story?'Story 9:16':'Portrait 4:5'} ↓</button>)}
      </div></>}
  </section>;
}
