import { changeShelves } from '../utils/readerData';
import type {RestorePlan} from '../utils/readerData';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookMeta, StoredBook } from '../types';
import {
  deleteBook, loadAllBooks, loadAllMeta, loadContent, loadMeta,
  saveBookWithContent, saveBooksWithContent, saveMetaMany, splitBook
} from '../utils/persistence';
import { countWords } from '../utils/tokenizer';

export type ImportStatus = 'added' | 'duplicate' | 'failed';
export interface ImportResult { name: string; status: ImportStatus; error?: string; book?: BookMeta }

export const sortByRecent = <T extends BookMeta>(books: T[]): T[] =>
  [...books].sort((a, b) => (Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))) || b.lastRead - a.lastRead);

const SAVE_DELAY_MS = 400;

/**
 * The user's library, backed by IndexedDB. Only metadata lives in React state;
 * book content is loaded on demand with `loadBook`. Metadata writes are coalesced
 * per book and flushed after a short delay or when the page is hidden.
 */
export const useLibrary = () => {
  const [books, setBooks] = useState<BookMeta[]>([]);
  const [loadFailed,setLoadFailed]=useState(false);
  const [saveFailed,setSaveFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const booksRef = useRef<BookMeta[]>([]);
  booksRef.current = books;

  // --- coalesced metadata writes ---------------------------------------------
  const pendingRef = useRef(new Map<string, BookMeta>());
  const timerRef = useRef<number | null>(null);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const batch = [...pendingRef.current.values()];
    if (!batch.length) return true;
    try {
      await saveMetaMany(batch);
      for (const item of batch) {
        if (pendingRef.current.get(item.id) === item) pendingRef.current.delete(item.id);
      }
      setSaveFailed(false);
      return true;
    } catch {
      setSaveFailed(true);
      return false;
    }
  }, []);

  const scheduleSave = useCallback((meta: BookMeta) => {
    pendingRef.current.set(meta.id, meta);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { void flush(); }, SAVE_DELAY_MS);
  }, [flush]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    const onPageHide = () => { void flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      void flush();
    };
  }, [flush]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadAllMeta()
      .then(loaded => { if (!cancelled) {setBooks(sortByRecent(loaded));setLoadFailed(false);} })
      .catch(() => {if(!cancelled) setLoadFailed(true);})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = useCallback(() => {
    if (loadFailed) setAttempt(n=>n+1);
    else void flush();
  },[loadFailed,flush]);

  // --- mutations ---------------------------------------------------------------
  /** Update a book's metadata. Accepts a full book too; its content is ignored. */
  const updateBook = useCallback((book: BookMeta | StoredBook) => {
    const { meta } = splitBook(book);
    setBooks(prev => prev.map(b => (b.id === meta.id ? meta : b)));
    booksRef.current = booksRef.current.map(b => (b.id === meta.id ? meta : b));
    scheduleSave(meta);
  }, [scheduleSave]);

  const patchBook = useCallback((id: string, patch: Partial<BookMeta>) => {
    const existing = booksRef.current.find(b => b.id === id);
    if (!existing) return;
    const { meta } = splitBook({ ...existing, ...patch } as BookMeta);
    updateBook(meta);
  }, [updateBook]);

  const removeBook = useCallback(async (id: string) => {
    if (!await flush()) return false;
    try { await deleteBook(id); } catch { return false; }
    pendingRef.current.delete(id);
    booksRef.current=booksRef.current.filter(b=>b.id!==id);
    setBooks(booksRef.current);
    return true;
  }, [flush]);

  const toggleFavorite = useCallback((id: string) => {
    const b = booksRef.current.find(x => x.id === id);
    if (b) updateBook({ ...b, isFavorite: !b.isFavorite });
  }, [updateBook]);

  const organize = useCallback((ids:Set<string>|null, changes:Map<string,boolean>, rename?:[string,string]) => {
    const next=booksRef.current.map(book=>{
      if(ids && !ids.has(book.id)) return book;
      const patch=changeShelves(book,changes,rename);
      if(book.category===patch.category && JSON.stringify(book.extraCategories)===JSON.stringify(patch.extraCategories)) return book;
      const updated={...book,...patch};
      scheduleSave(updated);
      return updated;
    });
    booksRef.current=next;
    setBooks(next);
  },[scheduleSave]);

  const touch = useCallback((id: string) => patchBook(id, { lastRead: Date.now() }), [patchBook]);

  /** A book with its content, or null if it no longer exists. */
  const loadBook = useCallback(async (id: string): Promise<StoredBook | null> => {
    const meta = booksRef.current.find(b => b.id === id) || await loadMeta(id);
    if (!meta) return null;
    const content = await loadContent(id);
    if (content === undefined) return null;
    return { ...meta, content };
  }, []);

  const importFiles = useCallback(async (files: File[]): Promise<ImportResult[]> => {
    setImporting(true);
    const results: ImportResult[] = [];
    const keyOf = (title: string, type: string) => `${type}:${title.trim().toLowerCase()}`;

    try {
      // Loaded on demand so the importers (and their parsers) stay out of the startup bundle.
      const { importFile } = await import('../utils/importers');
      for (const file of files) {
        try {
          const imported = await importFile(file);
          const key = keyOf(imported.title, imported.fileType);
          let duplicate = false;
          for (const candidate of booksRef.current) {
            if (keyOf(candidate.title,candidate.fileType) === key && await loadContent(candidate.id) === imported.text) {
              duplicate = true;
              break;
            }
          }
          if (duplicate) {
            results.push({ name: imported.title, status: 'duplicate' });
            continue;
          }

          const totalTokens = imported.fileType === 'pdf'
            ? (imported.pageCount || 1)
            : Math.max(1, countWords(imported.text));
          const book: StoredBook = {
            id: crypto.randomUUID(),
            title: imported.title,
            author: imported.author,
            content: imported.text,
            fileType: imported.fileType,
            progress: 0,
            totalTokens,
            lastRead: Date.now(),
            isFavorite: false,
            coverUrl: imported.coverUrl,
            language: imported.language,
            highlights: [],
            drawings: [],
            bookmarks: []
          };
          await saveBookWithContent(book);
          const { meta } = splitBook(book);
          booksRef.current = [meta, ...booksRef.current];
          setBooks(prev => [meta, ...prev]);
          results.push({ name: book.title, status: 'added', book: meta });
        } catch (err) {
          console.error(`Failed to import ${file.name}`, err);
          results.push({ name: file.name, status: 'failed', error: err instanceof Error ? err.message : undefined });
        }
      }
    } catch (err) {
      console.error('Could not load importers', err);
      files.forEach(f => results.push({ name: f.name, status: 'failed', error: err instanceof Error ? err.message : undefined }));
    } finally {
      setImporting(false);
    }
    return results;
  }, []);

  const exportBackup = useCallback(async (categories:string[]) => {
    if (!await flush()) throw Error('storage');
    const all = await loadAllBooks();
    const payload = { app: 'penko-reader', version: 3, categories, exportedAt: Date.now(), books: all };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `penko-library-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Revoke after the download has started; revoking synchronously can cancel it in some browsers.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [flush]);

  const restoreBackup = useCallback(async (plan: RestorePlan, replace:boolean) => {
    if (!await flush()) throw Error('storage');
    const current = await loadAllMeta();
    const ids = new Set(current.map(b=>b.id));
    const valid = plan.books.filter(b=>replace || !ids.has(b.id));
    await saveBooksWithContent(valid,replace);
    const merged = new Map<string, BookMeta>(current.map(b => [b.id, b] as const));
    valid.forEach(b => merged.set(b.id, splitBook(b).meta));
    const next = sortByRecent([...merged.values()]);
    booksRef.current = next;
    setBooks(next);
    return valid;
  }, [flush]);

  return useMemo(() => ({
    books, loading, importing, loadFailed, saveFailed, retry,
    updateBook, patchBook, removeBook, toggleFavorite, organize, touch,
    loadBook, importFiles, exportBackup, restoreBackup, flush
  }), [books, loading, importing, loadFailed, saveFailed, retry, updateBook, patchBook, removeBook, toggleFavorite, organize, touch,
    loadBook, importFiles, exportBackup, restoreBackup, flush]);
};

export type Library = ReturnType<typeof useLibrary>;
