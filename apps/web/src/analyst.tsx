import {useState,useEffect,useRef} from 'react';
type Answer={status:string;model?:string;claims:{kind:string;source:string;sentence:string}[]};
export function Analyst({context,prompt}:{context:Record<string,string>;prompt:string}){
  return <Panel key={JSON.stringify(context)} context={context} prompt={prompt}/>;
}
function Panel({context,prompt}:{context:Record<string,string>;prompt:string}){
  const [question,ask]=useState(prompt);
  const [answer,set]=useState<Answer>();
  const [busy,wait]=useState(false);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  return <details><summary>Ask the analyst</summary>
    <p>{context.study?'Local processing only. The analyst receives predictions and references, never your photograph.':'Questions and selected records go to the configured model. Omit personal information.'}</p>
    <form onSubmit={async e=>{
      e.preventDefault();wait(true);set(undefined);
      controller.current=new AbortController();
      try{
        const r=await fetch('/api/analyst',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...context,question}),signal:controller.current.signal});
        if(!r.ok)throw Error();
        set(await r.json());
      }catch{set({status:'unavailable',claims:[]});}finally{wait(false);}
    }}>
      <label>Research question <input maxLength={320} style={{width:'min(100%,46ch)',color:'black',background:'white'}} value={question} onChange={e=>{ask(e.target.value);set(undefined);}} required disabled={busy}/></label>
      <button className="line-link" disabled={busy}>{busy?'Checking evidence…':'Ask about this selection'}</button>
    </form>
    <div role="status">{answer&&(answer.status==='grounded'?<>
      <small>{answer.model} / Evidence-constrained reading</small>
      {answer.claims.map(c=><p key={c.sentence}>{c.sentence} <a href={c.source}>{c.kind} ↗</a></p>)}
      <p>Similarity cannot establish influence. These records cannot predict demand.</p></>:
      <p>{answer.status==='offline'?'No eligible model configured.':answer.status==='unavailable'?'Analyst unavailable. Try again later.':'Insufficient verified evidence for this question.'}</p>)}</div>
  </details>;
}
