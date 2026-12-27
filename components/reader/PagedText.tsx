import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FontFamily, MarginSize, MARGINS, ReaderPrefs, HIGHLIGHT_COLORS } from './pageThemes';
import { ProcessedContent } from './processContent';
import { useTouchGestures } from './useTouchGestures';
import { scrollStops } from '../../utils/readerData';
import { indexText, paint } from './textIndex';
import { TextNote } from '../../types';
import { wordAtPoint } from './readerUtils';

export type PageChangeReason = 'layout' | 'nav';

export interface PagedTextHandle {
  sync: () => void;
  goTo: (page: number, smooth?: boolean) => void;
  turn: (direction: 'next' | 'prev') => void;
  goToChapter: (tocIndex: number) => void;
  /** Text at the top of the current page (bookmark label). */
  text: () => string;
  start: () => number | undefined;
  pageAt: (offset: number) => number | undefined;
  jump: (offset:number, end?:number) => void;
  /** Reading position as 0..1 through the book. */
  fraction: () => number;
}

interface PagedTextProps {
  content: ProcessedContent;
  typography: ReaderPrefs;
  fontSize: number;
  lineHeight: number;
  fontFamily: FontFamily;
  marginSize: MarginSize;
  /** Where to open the book (0..1). Read once on mount / content change. */
  initialFraction: number;
  initialOffset?: number;
  spread: boolean;
  controlsVisible:boolean;
  notes?: TextNote[];
  onSelection: (selection?: Omit<TextNote,'note'|'id'>) => void;
  /** Must be stable. `layout` reports come from re-pagination, `nav` from the reader turning a page. */
  onPageChange: (page: number, total: number, chapterIndex: number, reason: PageChangeReason, offset?: number, fraction?:number) => void;
  /** Called before any page turn the user initiates inside the text (swipe, wheel, link). Must be stable. */
  onUserNavigate: () => void;
  onTap: () => void;
  onDefine?: (word: string) => void;
}

const FONT_CLASS: Record<FontFamily, string> = { serif: 'font-serif', sans: 'font-sans', dyslexic: 'font-dyslexic' };
const TAP_DELAY_MS = 230;
const WHEEL_THRESHOLD = 60;
const WHEEL_COOLDOWN_MS = 450;

/** The book's HTML. Memoised on the string so unrelated reader state never touches this DOM. */
const BookHtml = memo(({ html }: { html: string }) => {
  const inner = useMemo(() => ({ __html: html }), [html]);
  return <div className="book-content" dangerouslySetInnerHTML={inner} />;
});

// Keep line endings inside the spans so existing character anchors remain valid.
const PlainText = memo(({text}:{text:string}) => (
  <div className="plain-pages whitespace-pre-wrap">{(text.match(/[^\n]+\n*|\n+/g) || []).map((line,i)=><span key={i}>{line}</span>)}</div>
));

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Column-paginated text. Each page is exactly one container width (the column gap equals the
 * horizontal padding), so page N starts at (N-1) * clientWidth. Continuous mode uses
 * native vertical scrolling and the same character index for bookmarks and reflow.
 */
const PagedText = forwardRef<PagedTextHandle, PagedTextProps>((props, ref) => {
  const { content, fontSize, lineHeight, fontFamily, marginSize, initialFraction } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const cb = useRef(props);
  cb.current = props;

  const [width, setWidth] = useState(0);
  const index = useRef<ReturnType<typeof indexText> | null>(null);
  const anchor = useRef(props.initialOffset);
  const clearHit = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    index.current = indexText(containerRef.current!);
    anchor.current = cb.current.initialOffset;
    const change = () => {
      if (window.getSelection()?.isCollapsed) cb.current.onSelection();
      else cb.current.onSelection(index.current?.selection());
    };
    document.addEventListener('selectionchange', change);
    return () => { document.removeEventListener('selectionchange',change); clearHit.current?.(); };
  }, [content]);
  useLayoutEffect(() => {
    if (!index.current) return;
    const source = index.current;
    const layers = HIGHLIGHT_COLORS.map((_,i)=>paint(source,'reader-notes-'+i,
      (props.notes || []).filter(n=>(n.shade ?? 0)===i)));
    return () => layers.forEach(remove=>remove?.());
  }, [content, props.notes]);
  const pageRef = useRef(1);
  const totalRef = useRef(1);
  const fractionRef = useRef(initialFraction);
  const chapterPagesRef = useRef<{ index: number; page: number }[]>([]);
  const relayoutTimer = useRef<number | null>(null);
  const scrollTimer = useRef<number | null>(null);
  const tapTimer = useRef<number | null>(null);
  const suppressClickUntil = useRef(0);
  const wheel = useRef({ acc: 0, lastTurn: 0, resetTimer: 0 as number | 0 });

  // Reset position when a different book's content arrives.
  const contentRef = useRef(content);
  if (contentRef.current !== content) {
    contentRef.current = content;
    fractionRef.current = initialFraction;
  }

  // Cap the line length on wide screens: extra space becomes side padding.
  const minPadX = MARGINS[marginSize].x;
  const padY = MARGINS[marginSize].y;
  const continuous = props.typography.continuous;
  const spread = !continuous && props.spread && width >= 1024;
  const {measure,justify,paragraphs,indent} = props.typography;
  const columns = spread ? 2 : 1;
  const padX = width > 0 ? Math.max(minPadX, Math.floor((width / columns - fontSize * measure) / 2)) : minPadX;
  const padXRef = useRef(padX);
  padXRef.current = padX;

  const chapterFor = (page: number) => {
    let idx = -1;
    for (const c of chapterPagesRef.current) {
      if (c.page <= page) idx = c.index; else break;
    }
    return idx;
  };

  const report = useCallback((reason: PageChangeReason) => {
    if (reason === 'nav') {
      clearHit.current?.();
      anchor.current = index.current?.startAt(pageRef.current);
    }
    cb.current.onPageChange(pageRef.current, totalRef.current, chapterFor(pageRef.current), reason, anchor.current);
  }, []);

  const stops=useRef(scrollStops(0,1,0));
  const lastTop=useRef(0);
  const inset=()=>MARGINS[cb.current.marginSize].y;
  const visibleInset=()=>cb.current.controlsVisible?56:0;
  const syncScroll=useCallback((force=false,offset?:number)=>{
    const el=containerRef.current;
    if(!el || !cb.current.typography.continuous || (!force && el.scrollTop===lastTop.current)) return;
    lastTop.current=el.scrollTop;
    clearHit.current?.();
    const {max,page,total}=stops.current;
    pageRef.current=page(el.scrollTop);
    fractionRef.current=max ? Math.max(0,Math.min(1,el.scrollTop/max)) : 0;
    anchor.current=offset ?? index.current?.visibleStart(visibleInset());
    cb.current.onPageChange(pageRef.current,total,chapterFor(pageRef.current),'nav',anchor.current,fractionRef.current);
  },[]);
  const moveVertical=useCallback((y:number,offset?:number)=>{
    const el=containerRef.current;
    if(!el) return;
    el.scrollTop=y;
    syncScroll(true,offset);
  },[syncScroll]);
  const elementTop=(el:Element,root:HTMLElement)=>el.getBoundingClientRect().top-root.getBoundingClientRect().top+root.scrollTop-inset();
  const pageOfElement = (el: Element): number => {
    const container = containerRef.current;
    if (!container) return 1;
    if(cb.current.typography.continuous) return stops.current.page(elementTop(el,container));
    const stride = container.clientWidth || 1;
    const offset = el.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft - padXRef.current;
    return Math.max(1, Math.floor(offset / stride + 0.02) + 1);
  };

  const relayout = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if(scrollTimer.current!==null) {
      window.clearTimeout(scrollTimer.current);
      scrollTimer.current=null;
    }
    const stride = el.clientWidth || 1;
    // Let a final unpaired column scroll all the way to the left page.
    el.style.removeProperty('--spread-end');
    const scrolling=cb.current.typography.continuous;
    if(scrolling) stops.current=scrollStops(el.scrollHeight,el.clientHeight,inset());
    const total = scrolling ? stops.current.total : Math.max(1, Math.ceil(el.scrollWidth / stride - 0.05));
    if (el.classList.contains('spread-pages')) el.style.setProperty('--spread-end', (total * stride - 1)+'px');
    totalRef.current = total;

    const chapters: { index: number; page: number }[] = [];
    el.querySelectorAll('[data-toc-index]').forEach(h => {
      chapters.push({ index: Number(h.getAttribute('data-toc-index')), page: pageOfElement(h) });
    });
    chapters.sort((a, b) => a.page - b.page || a.index - b.index);
    chapterPagesRef.current = chapters;

    if(scrolling) {
      el.scrollLeft=0;
      const y=anchor.current===undefined ? fractionRef.current*stops.current.max : index.current?.topAt(anchor.current,inset());
      el.scrollTop=y ?? 0;
      lastTop.current=el.scrollTop;
      pageRef.current=stops.current.page(el.scrollTop);
      report('layout');
      return;
    }
    el.scrollTop=0;
    const anchored = anchor.current !== undefined ? index.current?.pageAt(anchor.current) : undefined;
    const target = anchored && anchored <= total ? anchored : Math.min(total, Math.max(1, Math.round(fractionRef.current * (total - 1)) + 1));
    el.scrollLeft = (target - 1) * stride;
    pageRef.current = target;
    report('layout');
  }, [report]);

  useEffect(()=>{
    const sync=()=>syncScroll();
    window.addEventListener('pagehide',sync,true);
    document.addEventListener('visibilitychange',sync,true);
    return ()=>{
      window.removeEventListener('pagehide',sync,true);
      document.removeEventListener('visibilitychange',sync,true);
    };
  },[syncScroll]);
  const scheduleRelayout = useCallback(() => {
    if (relayoutTimer.current) window.clearTimeout(relayoutTimer.current);
    relayoutTimer.current = window.setTimeout(relayout, 120);
  }, [relayout]);

  // Re-paginate synchronously whenever anything that affects layout changes (no flash of the wrong page).
  useLayoutEffect(() => {
    relayout();
  }, [content, fontSize, lineHeight, fontFamily, padX, padY, width, continuous, spread, paragraphs, indent, justify, relayout]);

  // Container width (debounced through React state), late web fonts, and late-loading images.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { setWidth(el.clientWidth); scheduleRelayout(); });
    });
    ro.observe(el);
    setWidth(el.clientWidth);

    const onAssetLoad = (e: Event) => { if ((e.target as Element)?.tagName === 'IMG') scheduleRelayout(); };
    el.addEventListener('load', onAssetLoad, true);
    const fonts = (document as any).fonts as FontFaceSet | undefined;
    fonts?.ready.then(() => scheduleRelayout());
    fonts?.addEventListener?.('loadingdone', scheduleRelayout);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener('load', onAssetLoad, true);
      fonts?.removeEventListener?.('loadingdone', scheduleRelayout);
      [relayoutTimer, scrollTimer, tapTimer].forEach(r => { if (r.current) window.clearTimeout(r.current); });
      window.clearTimeout(wheel.current.resetTimer);
    };
  }, [scheduleRelayout]);

  const goTo = useCallback((page: number, smooth = true) => {
    const el = containerRef.current;
    if (!el) return;
    const stride = el.clientWidth || 1;
    const total = totalRef.current;
    const target = Math.min(total, Math.max(1, Math.round(page)));
    if(cb.current.typography.continuous) {
      moveVertical(stops.current.top(target));
      return;
    }
    el.scrollTo({ left: (target - 1) * stride, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
    const changed = target !== pageRef.current;
    pageRef.current = target;
    fractionRef.current = total > 1 ? (target - 1) / (total - 1) : 0;
    if (changed) report('nav');
  }, [report]);

  const userTurn = useCallback((direction: 'next' | 'prev') => {
    cb.current.onUserNavigate();
    goTo(pageRef.current + (direction === 'next' ? 1 : -1));
  }, [goTo]);

  useImperativeHandle(ref, () => ({
    sync:()=>syncScroll(),
    goTo,
    turn: (direction) => goTo(pageRef.current + (direction === 'next' ? 1 : -1)),
    goToChapter: (tocIndex) => {
      const known = chapterPagesRef.current.find(c => c.index === tocIndex);
      const el = containerRef.current?.querySelector(`[data-toc-index="${tocIndex}"]`);
      const page = known?.page ?? (el ? pageOfElement(el) : null);
      if (el && cb.current.typography.continuous) moveVertical(elementTop(el,containerRef.current!));
      else if (page !== null) goTo(page, false);
    },
    text: () => index.current?.text || '',
    start: () => cb.current.typography.continuous ? index.current?.visibleStart(visibleInset()) : index.current?.startAt(pageRef.current),
    pageAt: offset => {
      if(cb.current.typography.continuous) return stops.current.page(index.current?.topAt(offset,inset())??0);
      const page = index.current?.pageAt(offset);
      return page && page <= totalRef.current ? page : undefined;
    },
    jump: (offset,end) => {
      const map = index.current;
      if (!map) return;
      if(cb.current.typography.continuous) moveVertical(map.topAt(offset,inset()),offset);
      else {
        goTo(map.pageAt(offset), false);
        anchor.current = offset;
        cb.current.onPageChange(pageRef.current,totalRef.current,chapterFor(pageRef.current),'nav',offset);
      }
      clearHit.current?.();
      if (end) clearHit.current = paint(map,'reader-find',[{start:offset,end}]);
    },
    fraction: () => fractionRef.current,
  }), [goTo,moveVertical,syncScroll]);

  // Focus navigation or find-in-page can still move the scroll position: snap back to a page boundary.
  const onScroll = () => {
    if (continuous) {
      if (containerRef.current?.scrollTop===lastTop.current) return;
      cb.current.onUserNavigate();
      if (!scrollTimer.current) scrollTimer.current=window.setTimeout(()=>{
        scrollTimer.current=null;
        syncScroll();
      },100);
      return;
    }
    if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      scrollTimer.current=null;
      if(cb.current.typography.continuous) return;
      const el = containerRef.current;
      if (!el) return;
      const stride = el.clientWidth || 1;
      const page = Math.min(totalRef.current, Math.max(1, Math.round(el.scrollLeft / stride) + 1));
      const snapped = Math.min(el.scrollWidth - el.clientWidth, (page - 1) * stride);
      if (Math.abs(el.scrollLeft - snapped) > 1) el.scrollLeft = snapped;
      if (page !== pageRef.current) {
        pageRef.current = page;
        fractionRef.current = totalRef.current > 1 ? (page - 1) / (totalRef.current - 1) : 0;
        report('nav');
      }
    }, 150);
  };

  const onWheel = (e: React.WheelEvent) => {
    const w = wheel.current;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    w.acc += delta;
    window.clearTimeout(w.resetTimer);
    w.resetTimer = window.setTimeout(() => { w.acc = 0; }, 200);
    const now = Date.now();
    if (Math.abs(w.acc) > WHEEL_THRESHOLD && now - w.lastTurn > WHEEL_COOLDOWN_MS) {
      w.lastTurn = now;
      userTurn(w.acc > 0 ? 'next' : 'prev');
      w.acc = 0;
    }
  };

  const followLink = (href: string) => {
    if (/^(https?:|mailto:)/i.test(href)) {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    const fragment = href.includes('#') ? href.slice(href.indexOf('#') + 1) : '';
    if (!fragment) return;
    let id = fragment;
    try { id = decodeURIComponent(fragment); } catch { /* keep raw */ }
    const esc = CSS.escape(`bk-${id}`);
    const target = containerRef.current?.querySelector(`[id="${esc}"], [name="${esc}"]`);
    if (target) {
      cb.current.onUserNavigate();
      goTo(pageOfElement(target), false);
    }
  };

  const define = (x: number, y: number) => {
    const onDefine = cb.current.onDefine;
    if (!onDefine) return;
    const word = wordAtPoint(x, y);
    if (word) onDefine(word);
  };

  const onClick = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest?.('a[href]');
    if (link && containerRef.current?.contains(link)) {
      e.preventDefault();
      followLink(link.getAttribute('href') || '');
      return;
    }
    if (Date.now() < suppressClickUntil.current) return;
    if (tapTimer.current) window.clearTimeout(tapTimer.current);
    if (e.detail > 1) return; // second click of a double-click: don't toggle chrome
    if (window.getSelection()?.toString()) return; // finishing a text selection
    // Delay so a double-click (define) doesn't also toggle the chrome twice.
    tapTimer.current = window.setTimeout(() => cb.current.onTap(), cb.current.onDefine ? TAP_DELAY_MS : 0);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tapTimer.current) window.clearTimeout(tapTimer.current);
    define(e.clientX, e.clientY);
  };

  const gestures = useTouchGestures({
    canSwipe:()=>!continuous,
    onSwipe: userTurn,
    onDoubleTap: (x, y) => {
      if (tapTimer.current) window.clearTimeout(tapTimer.current);
      suppressClickUntil.current = Date.now() + 400;
      define(x, y);
    },
  });

  return (
    <div
      ref={containerRef}
      className={'flex-1 overflow-hidden select-text '+(spread?'spread-pages':'')}
      style={{
        overflowY: continuous?'auto':'hidden',
        overscrollBehavior:'contain',
        overflowAnchor:'none',
        columnCount: continuous ? 'auto' : spread ? 2 : 1,
        backgroundImage: spread ? 'linear-gradient(to right, transparent 49.9%, rgb(var(--line)) 50%, transparent 50.1%)' : undefined,
        columnGap: `${padX * 2}px`,
        columnFill: 'auto',
        height: '100%',
        padding: `${padY}px ${padX}px`,
        touchAction: 'manipulation',
      }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onWheel={continuous?undefined:onWheel}
      onScroll={onScroll}
      {...gestures}
    >
      <div
        className={`${continuous?"":"h-full"} ${FONT_CLASS[fontFamily]}`}
        style={{ fontSize: `${fontSize}px`, lineHeight, textAlign: justify?'justify':'start', hyphens: 'auto',
          '--paragraph-gap': paragraphs+'em', '--first-indent': indent?'1.4em':'0' } as React.CSSProperties}
      >
        {content.isHtml ? <BookHtml html={content.html} /> : <PlainText text={content.html}/>}
      </div>
    </div>
  );
});

PagedText.displayName = 'PagedText';

export default memo(PagedText);
