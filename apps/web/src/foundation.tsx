import type { ComponentProps } from 'react';

export function PlateImage({className = '', ...props}: ComponentProps<'img'>) {
  return <img decoding="async" loading="lazy" className={'plate-image '+className} {...props} />;
}

export type ObservationGroup = {
  name:string; collections:number; eligible:number; analyzed:number; matches:number;
};

export function EvidenceBar({row, selected, onSelect}: {
  row:ObservationGroup; selected:boolean; onSelect:()=>void;
}) {
  const {name, collections, eligible, analyzed, matches} = row;
  const percent = analyzed ? 100 * matches / analyzed : null;
  return <button className="chart-row" aria-pressed={selected} onClick={onSelect}>
    <strong>{name}</strong>
    <span>{collections ? collections+' collections' : 'Reference only'} / {eligible} photos</span>
    <span aria-hidden="true" className="track" data-missing={percent === null}>
      {percent !== null && <i style={{width:percent+'%'}} />}
    </span>
    <span>{percent === null ? 'No observations' : matches+' / '+analyzed+' · '+Math.round(percent)+'%'}</span>
  </button>;
}
