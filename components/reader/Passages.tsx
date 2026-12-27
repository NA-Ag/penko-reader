import React, {useState, useMemo} from 'react';
import type {TextNote, Translation} from '../../types';
import {findPassages} from '../../utils/readerData';
import {HIGHLIGHT_COLORS} from './pageThemes';
import {TrashIcon} from '../ui/Icons';

export type PassageProps = {
  t: Translation;
  text: () => string;
  notes: TextNote[];
  onJump:(start:number,end:number)=>void;
  onEdit:(note:TextNote)=>void;
  onDelete:(id:string)=>void;
};

export function Passages({t,text,notes,onJump,onEdit,onDelete}:PassageProps) {
  const [query,setQuery]=useState('');
  const results=useMemo(()=>findPassages(text(),query),[text,query]);
  return <div className="p-2 space-y-3">
    <input className="input w-full" type="search" maxLength={250} value={query} aria-label={t.findText} placeholder={t.findText}
      onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
        if(e.key==='Escape'){ e.currentTarget.blur(); setQuery(''); }
        if(e.key==='Enter' && results[0]) onJump(results[0].start,results[0].end);
      }}/>
    {query.trim() ? <div>
      <p className="hint">{results.length}{results.length===100?'+':''}</p>
      {results.map(hit=><button key={hit.start} className="w-full text-left py-3 text-sm border-b border-line hover:text-accent-ink break-words"
        onClick={()=>onJump(hit.start,hit.end)}>{hit.label}</button>)}
    </div> : notes.length ? notes.map(n=><div key={n.id} className="card p-3">
      <button className="text-left w-full break-words" onClick={()=>onJump(n.start,n.end)}>
        <span className="font-serif border-l-4 pl-3 line-clamp-4" style={{borderColor:HIGHLIGHT_COLORS[n.shade??0]?.value}}>{n.excerpt}</span>
        <span className="block whitespace-pre-wrap text-sm my-2">{n.note}</span>
      </button>
      <div className="flex justify-between">
        <button className="btn btn-sm btn-secondary" onClick={()=>onEdit(n)}>{t.notes}</button>
        <button className="btn btn-icon btn-danger-ghost" aria-label={t.delete} onClick={()=>onDelete(n.id)}><TrashIcon size={15}/></button>
      </div>
    </div>) : <p className="hint">{t.noNotes}</p>}
  </div>;
}
