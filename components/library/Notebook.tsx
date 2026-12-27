import React, {useMemo, useState} from 'react';
import {BookMeta,Translation} from '../../types';
import {notebookEntries,notebookText} from '../../utils/readerData';
import {HIGHLIGHT_COLORS} from '../reader/pageThemes';
import {BackIcon,DownloadIcon} from '../ui/Icons';

export interface NotebookProps {
  books: BookMeta[];
  t: Translation;
  onJump: (book:BookMeta,offset:number)=>void;
  onBack: ()=>void;
}

export default function Notebook({books,t,onJump,onBack}:NotebookProps) {
  const [query,setQuery]=useState('');
  const [bookId,setBookId]=useState('');
  const [shade,setShade]=useState(-1);
  const entries=useMemo(()=>notebookEntries(books,query,bookId,shade),[books,query,bookId,shade]);
  const download=()=>{
    const url=URL.createObjectURL(new Blob([notebookText(entries)],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='Penko Reader - '+t.notebook+'.txt';
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  return <section className="space-y-6">
    <button className="btn btn-ghost btn-sm" onClick={onBack}><BackIcon size={16}/>{t.library}</button>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="display text-3xl">{t.notebook}</h1>
      <button className="btn btn-primary" disabled={!entries.length} onClick={download}>
        <DownloadIcon size={16}/>{t.exportNotes} ({entries.length})
      </button>
    </header>
    <div className="card flex items-center flex-wrap p-4 gap-4">
      <input className="input flex-1 min-w-[12rem]" type="search" value={query} placeholder={t.search}
        aria-label={t.search} onChange={e=>setQuery(e.target.value)}/>
      <select className="input flex-1 min-w-[12rem] max-w-full" value={bookId} aria-label={t.library} onChange={e=>setBookId(e.target.value)}>
        <option value="">{t.allBooks}</option>
        {books.filter(b=>b.notes?.length).map(b=><option value={b.id} key={b.id}>{b.title}</option>)}
      </select>
      <div role="group" className="flex gap-2 flex-wrap" aria-label={t.highlightColor}>
        <button className="btn btn-ghost btn-sm" aria-pressed={shade===-1} onClick={()=>setShade(-1)}>{t.viewAll}</button>
        {HIGHLIGHT_COLORS.map(({value},i)=><button key={value} aria-label={t.highlightColor+' '+(i+1)} className="swatch"
          style={{background:value}} aria-pressed={shade===i} onClick={()=>setShade(shade===i?-1:i)}/>)}
      </div>
    </div>
    {!entries.length && <p className="p-8 text-center text-ink-soft">{query||bookId||shade>=0?t.notes+' · 0':t.noNotes}</p>}
    <div className="notebook-grid">{entries.map(({book,note})=>
      <button key={JSON.stringify([book.id,note.id])} className="card p-6 text-left" onClick={()=>onJump(book,note.start)}>
        <span className="hint block truncate">{book.title}{book.author?' · '+book.author:''}</span>
        <span className="block font-serif text-xl mt-4 border-l-4 pl-4 line-clamp-6" style={{borderColor:HIGHLIGHT_COLORS[note.shade??0]?.value}}>{note.excerpt}</span>
        {note.note && <span className="block mt-4 whitespace-pre-wrap text-ink-soft text-sm">{note.note}</span>}
      </button>)}</div>
  </section>;
}
