import React, { useEffect, useState } from 'react';
import { Translation } from '../../types';
import Dialog from '../ui/Dialog';
import type { BookMeta } from '../../types';
import { shelves } from '../../utils/readerData';

interface AssignCategoryModalProps {
  t:Translation;
  categories:string[];
  books:BookMeta[];
  onAssign:(changes:Map<string,boolean>,created:string[])=>void;
  onClose:()=>void;
}

export function AssignCategoryModal({t,categories,books,onAssign,onClose}:AssignCategoryModalProps) {
  const [changes,setChanges]=useState(new Map<string,boolean>());
  const [created,setCreated]=useState<string[]>([]);
  const [draft,setDraft]=useState('');
  const counts=React.useMemo(()=>{
    const result=new Map<string,number>();
    books.forEach(b=>shelves(b).forEach(c=>result.set(c,(result.get(c)||0)+1)));
    return result;
  },[books]);
  const names=[...categories,...created];
  const name=draft.trim();
  const valid=name && !names.some(c=>c.toLowerCase()===name.toLowerCase());
  const add=()=>{
    if(!valid)return;
    setCreated([...created,name]);
    setChanges(new Map(changes).set(name,true));
    setDraft('');
  };
  return <Dialog isOpen onClose={onClose} title={t.category+' · '+books.length} closeLabel={t.close} footer={<>
    <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
    <button className="btn btn-primary" disabled={!!name||!changes.size} onClick={()=>onAssign(changes,created)}>{t.saveChanges}</button>
  </>}>
    {books.length>1 && <p className="hint">{t.mixedShelves}</p>}
    <div className="flex gap-2">
      <input className="input min-w-0" value={draft} maxLength={40} placeholder={t.newCategoryPlaceholder}
        aria-label={t.newCategoryPlaceholder} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)add();}}/>
      <button className="btn btn-secondary btn-icon" title={t.addCategory} aria-label={t.addCategory} disabled={!valid} onClick={add}>+</button>
    </div>
    <div>{names.map(c=>{
      const count=counts.get(c)||0;
      const mixed=!changes.has(c)&&count>0&&count<books.length;
      const checked=changes.get(c)??(count===books.length);
      return <label key={c} className="flex items-center gap-3 px-2 py-3 rounded-lg hover:bg-sunken cursor-pointer">
        <input type="checkbox" className="w-5 h-5 shrink-0" ref={el=>{if(el)el.indeterminate=mixed;}}
          checked={checked} onChange={e=>setChanges(new Map(changes).set(c,e.target.checked))}/>
        <span className="break-words min-w-0">{c}</span>
      </label>;
    })}</div>
  </Dialog>;
}

interface AddCategoryModalProps {
  isOpen: boolean;
  t: Translation;
  initial?:string;
  existing: string[];
  onAdd: (name: string) => void;
  onClose: () => void;
}

/** Create a new category. */
export const AddCategoryModal: React.FC<AddCategoryModalProps> = ({ isOpen, t, existing, initial, onAdd, onClose }) => {
  const [name, setName] = useState('');
  useEffect(() => { if (isOpen) setName(initial||''); }, [isOpen,initial]);
  const trimmed = name.trim();
  const valid = trimmed.length > 0 && trimmed!==initial && !existing.some(c => c!==initial && c.toLowerCase() === trimmed.toLowerCase());

  const submit = () => {
    if (!valid) return;
    onAdd(trimmed);
    onClose();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={initial?t.renameShelf:t.addCategory}
      closeLabel={t.cancel}
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">{t.cancel}</button>
          <button onClick={submit} disabled={!valid} className="btn btn-primary">{initial?t.saveChanges:t.addCategory}</button>
        </>
      }
    >
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t.newCategoryPlaceholder}
        className="input"
        data-autofocus
        maxLength={40}
        aria-label={t.newCategoryPlaceholder}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit(); }}
      />
    </Dialog>
  );
};
