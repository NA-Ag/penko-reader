import type { StoredBook } from '../types';

export type RestorePlan = { books: StoredBook[]; conflicts: number; skipped: number; categories: string[] };

function validAnnotations(book: StoredBook) {
  return (book.notes ?? []).every(n =>
    typeof n.id === 'string' && typeof n.excerpt === 'string' && typeof n.note === 'string' &&
    Number.isInteger(n.start) && Number.isInteger(n.end) && n.start >= 0 && n.end > n.start
  ) && (book.bookmarks ?? []).every(b =>
    typeof b.id === 'string' && typeof b.label === 'string' && Number.isFinite(b.page) &&
    (b.offset == null || Number.isFinite(b.offset)) && (b.fraction == null || Number.isFinite(b.fraction))
  ) && (book.highlights ?? []).every(h =>
    typeof h.color === 'string' && [h.page,h.x,h.y,h.width,h.height].every(Number.isFinite)
  ) && (book.drawings ?? []).every(d =>
    typeof d.color === 'string' && Number.isFinite(d.page) && Number.isFinite(d.strokeWidth) &&
    Array.isArray(d.points) && d.points.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))
  );
}

export function planRestore(data: unknown, existing: Set<string>): RestorePlan {
  const envelope = data as { books?: unknown; categories?: unknown; app?: string };
  const list = Array.isArray(data) ? data : envelope?.books;
  if (!Array.isArray(list) || (envelope.app && envelope.app !== 'penko-reader')) throw Error('invalid');
  const books: StoredBook[] = [];
  const ids = new Set<string>();
  let skipped = 0, conflicts = 0;
  for (const raw of list) {
    if (!raw || typeof raw.id !== 'string' || !raw.id || ids.has(raw.id) ||
        typeof raw.title !== 'string' || !raw.title.trim() || typeof raw.content !== 'string' ||
        (raw.extraCategories!=null && (!Array.isArray(raw.extraCategories) ||
          raw.extraCategories.some((c:unknown)=>typeof c!=='string' || !c.trim()))) ||
        !['txt','epub','html','pdf','md','docx','fb2','mobi'].includes(raw.fileType) ||
        ['author','category','coverUrl','language'].some(k => raw[k] != null && typeof raw[k] !== 'string') ||
        ['bookmarks','highlights','drawings','notes'].some(k => raw[k] != null && (!Array.isArray(raw[k]) ||
          raw[k].some((item: unknown) => !item || typeof item !== 'object'))) || !validAnnotations(raw)) {
      skipped++;
      continue;
    }
    ids.add(raw.id);
    if (existing.has(raw.id)) conflicts++;
    const book = {...raw,...changeShelves(raw,new Map())};
    if (!Number.isFinite(book.rsvpProgress)) delete book.rsvpProgress;
    for (const key of ['progress','lastRead']) if (!Number.isFinite(book[key])) book[key] = 0;
    if (!(Number.isFinite(book.totalTokens) && book.totalTokens > 0)) book.totalTokens = 1;
    if (book.notes) book.notes=book.notes.map((n:NonNullable<StoredBook['notes']>[number]) =>
      n.shade == null || [0,1,2,3,4].includes(n.shade) ? n : {...n,shade:0});
    if (!Number.isInteger(book.textOffset) || book.textOffset < 0) delete book.textOffset;
    if (book.coverUrl && !/^data:image\/(jpeg|jpg|png|webp|gif|avif|bmp);/i.test(book.coverUrl)) delete book.coverUrl;
    books.push(book);
  }
  if (!books.length && list.length) throw Error('invalid');
  const categories = Array.isArray(envelope.categories) ? envelope.categories.filter((c): c is string => typeof c === 'string' && !!c.trim()) : [];
  return {books, skipped, conflicts, categories:[...new Set(categories)]};
}

export function findPassages(text: string, query: string) {
  const term = query.trim();
  if (!term) return [];
  const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  const hits: {start:number; end:number; label:string}[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index!;
    hits.push({start, end:start+term.length, label:text.slice(Math.max(0,start-24), start+term.length+42).replace(/\s+/g,' ')});
    if (hits.length === 100) break;
  }
  return hits;
}

export function firstOffset(length: number, pageAt: (position:number) => number, page: number) {
  let lo = 0, hi = length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (pageAt(mid) < page) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function notebookEntries(books: Omit<StoredBook,'content'>[], query='', bookId='', shade=-1) {
  const q = query.trim().toLowerCase();
  return books.filter(b=>!bookId || b.id===bookId).flatMap(book =>
    (book.notes || []).filter(n=>
      (shade<0 || (n.shade ?? 0)===shade) &&
      (!q || [book.title, book.author, n.excerpt, n.note].some(s=>s?.toLowerCase().includes(q)))
    ).map(note=>({book,note})));
}

export function notebookText(entries: ReturnType<typeof notebookEntries>) {
  return entries.map(({book,note}) => [
    [book.title,book.author].filter(Boolean).join(' — '),
    note.excerpt.split(/\r?\n/).map(line=>'> '+line).join('\n'),
    note.note
  ].filter(Boolean).join('\n\n')).join('\n\n———\n\n');
}

// Use a screenful with some overlap for keyboard navigation. Only the bottom
// of the document is the last stop, including short final screens.
export function scrollStops(height:number, viewport:number, inset:number) {
  const max = Math.max(0,height-viewport);
  const count = Math.ceil(max/Math.max(1,viewport-2*inset-36));
  const step = count ? max/count : 1;
  return {
    max, total:count+1,
    top:(page:number)=>page>=count+1?max:Math.round(Math.max(0,page-1)*step),
    page:(y:number)=>y>=max-0.5 ? count+1 : Math.max(1,Math.floor((y+0.5)/step)+1)
  };
}

export function completeBooks(meta: Omit<StoredBook,'content'>[], records:{id:string;content:string}[]) {
  const contents=new Map(records.map(c=>[c.id,c.content]));
  return meta.map(b=>{
    const content=contents.get(b.id);
    if(typeof content!=='string') throw Error('Missing book content');
    return {...b,content};
  });
}

type Membership = Pick<StoredBook,'category'|'extraCategories'>;
export function shelves(book:Membership):string[] {
  return [...new Set([book.category,...(book.extraCategories||[])].filter((v):v is string=>!!v?.trim()))];
}

// The first shelf stays in the original field for readers of older backups.
export function changeShelves(book:Membership, changes:ReadonlyMap<string,boolean>, rename?:[string,string]):Membership {
  const names=new Set(shelves(book).map(name=>rename && name===rename[0]?rename[1]:name));
  changes.forEach((add,name)=>add?names.add(name):names.delete(name));
  const [category,...rest]=names;
  return {category,extraCategories:rest.length?rest:undefined};
}
