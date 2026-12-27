import {shelves} from '../../utils/readerData';
import React from 'react';
import { BookMeta, LanguageCode, Translation } from '../../types';
import { fmt } from '../../utils/translations';
import Dialog from '../ui/Dialog';
import BookCover from '../library/BookCover';
import { formatLabel, minutesLeft, progressPercent, relativeTime } from '../library/bookVisuals';
import { BoltIcon, BookOpenIcon, FolderIcon, StarIcon, TrashIcon } from '../ui/Icons';

interface BookDetailModalProps {
  book: BookMeta | null;
  t: Translation;
  language: LanguageCode;
  onClose: () => void;
  onOpen: (book: BookMeta) => void;
  onSpeedRead: (book: BookMeta) => void;
  onToggleFavorite: (book: BookMeta) => void;
  onCategory: (book: BookMeta) => void;
  onEdit: (book:BookMeta)=>void;
  onDelete: (book: BookMeta) => void;
}

/** A book's details and every action you can take on it. */
const BookDetailModal: React.FC<BookDetailModalProps> = ({ book, t, language, onClose, onOpen, onSpeedRead, onToggleFavorite, onCategory, onEdit, onDelete }) => {
  const [editing,setEditing]=React.useState(false);
  const [error,setError]=React.useState(false);
  const [busy,setBusy]=React.useState(false);
  React.useEffect(()=>{setEditing(false);setError(false);},[book?.id]);
  if (!book) return null;
  if (editing) return <Dialog isOpen onClose={()=>setEditing(false)} title={t.editBook} closeLabel={t.close}>
    <form className="space-y-4" onSubmit={async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      const data=new FormData(form);
      const title=String(data.get('title')).trim();
      if (!title) return;
      const file=data.get('cover') as File;
      let coverUrl=data.has('remove') ? undefined : book.coverUrl;
      if(file?.size) {
        setBusy(true);
        try {
          const {downscaleImage}=await import('../../utils/importHelpers');
          if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error();
          coverUrl=await downscaleImage(new Uint8Array(await file.arrayBuffer()),file.type,600);
          if(!coverUrl) throw Error();
        } catch {setError(true);return;}
        finally {setBusy(false);}
      }
      if(!form.isConnected)return;
      onEdit({...book,title,author:String(data.get('author')).trim()||undefined,coverUrl});
      setEditing(false);
    }}>
      <label className="block">{t.sortTitle}<input className="input w-full mt-1" required name="title" defaultValue={book.title}/></label>
      <label className="block">{t.author}<input className="input w-full mt-1" name="author" defaultValue={book.author}/></label>
      <label className="block">{t.cover}<input className="input w-full mt-1" type="file" accept="image/jpeg,image/png,image/webp" name="cover"/></label>
      {book.coverUrl && <label className="block"><input type="checkbox" name="remove"/> {t.delete} · {t.cover}</label>}
      {error && <p role="alert">{t.fileError}</p>}
      <button disabled={busy} className="btn btn-primary">{t.saveChanges}</button>
    </form>
  </Dialog>;
  const pct = progressPercent(book);
  const left = minutesLeft(book);

  return (
    <Dialog isOpen onClose={onClose} size="md" closeLabel={t.close}>
      <div className="flex gap-5 pt-2">
        <div className="w-20 sm:w-32 shrink-0"><BookCover book={book} size="sm" /></div>
        <div className="flex-1 min-w-0 flex flex-col pr-6">
          <h2 className="display text-xl sm:text-2xl leading-tight line-clamp-3">{book.title}</h2>
          <p className="text-sm text-ink-soft mt-1">{book.author || t.unknownAuthor}</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">{t.format}</dt><dd className="text-ink">{formatLabel(book.fileType)}</dd>
            <dt className="text-muted">{t.lastOpened}</dt><dd className="text-ink">{relativeTime(book.lastRead, language)}</dd>
            {book.category && (<><dt className="text-muted">{t.category}</dt><dd className="text-ink break-words max-h-24 overflow-auto">{shelves(book).join(' · ')}</dd></>)}
          </dl>
          <div className="mt-auto pt-4">
            <div className="progress"><span style={{ width: `${pct}%` }} /></div>
            <p className="text-xs text-muted mt-1.5 tabular">
              {pct >= 100 ? t.finished : `${pct}%`}{left !== null && pct > 0 && pct < 100 && <> · {fmt(t.minutesLeft, { count: left })}</>}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 pt-2">
        <button onClick={() => onOpen(book)} className="btn btn-primary" data-autofocus>
          <BookOpenIcon size={16} /> {pct > 0 && pct < 100 ? t.continueAction : t.openBook}
        </button>
        <button onClick={() => onSpeedRead(book)} className="btn btn-secondary">
          <BoltIcon size={16} /> {t.speedRead}
        </button>
      </div>

      <button className="btn btn-ghost btn-sm" onClick={()=>setEditing(true)}>{t.editBook}</button>
      <div className="flex flex-wrap items-center gap-1 border-t border-line pt-3 -mx-2">
        <button onClick={() => onToggleFavorite(book)} className={`btn btn-ghost btn-sm ${book.isFavorite ? 'text-accent-ink' : ''}`} aria-pressed={Boolean(book.isFavorite)}>
          <StarIcon size={15} filled={Boolean(book.isFavorite)} /> {t.favorites}
        </button>
        <button onClick={() => onCategory(book)} className="btn btn-ghost btn-sm">
          <FolderIcon size={15} /> {t.category}
        </button>
        <button onClick={() => onDelete(book)} className="btn btn-danger-ghost btn-sm ml-auto">
          <TrashIcon size={15} /> {t.delete}
        </button>
      </div>
    </Dialog>
  );
};

export default BookDetailModal;
