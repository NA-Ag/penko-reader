import { firstOffset } from '../../utils/readerData';

// Index the rendered nodes once. Text offsets survive font changes and reflow.
// Range rectangles are read afresh so no page coordinates are stored on disk.
export function indexText(root: HTMLElement) {
  const nodes: {node: Text; start:number}[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let length = 0;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!node.length) continue;
    nodes.push({node,start:length});
    length += node.length;
  }
  const text = root.textContent || '';
  const point = (offset:number): [Text,number] => {
    let lo=0, hi=nodes.length;
    while (lo+1<hi) {
      const mid=(lo+hi)>>1;
      if (nodes[mid].start <= offset) lo=mid; else hi=mid;
    }
    const {node,start}=nodes[lo];
    return [node, Math.min(node.length, Math.max(0,offset-start))];
  };
  const span = (start:number,end:number) => {
    const range=document.createRange();
    range.setStart(...point(start));
    range.setEnd(...point(end));
    return range;
  };
  const rectAt = (offset:number) => {
    if (!length || !Number.isFinite(offset)) return;
    const n=Math.min(length-1,Math.max(0,offset));
    return span(n,n+1).getClientRects()[0] ?? span(n,length).getClientRects()[0];
  };
  const topAt=(offset:number,inset:number)=>{
    const rect=rectAt(offset);
    return rect ? Math.max(0, rect.top-root.getBoundingClientRect().top+root.scrollTop-inset) : 0;
  };
  const visibleStart=(inset:number)=>{
    const y=root.getBoundingClientRect().top+inset;
    const start=firstOffset(length,i=>(rectAt(i)?.bottom ?? Infinity)>y ? 1 : 0,1);
    return start<length ? start : undefined;
  };
  const pageAt = (offset:number) => {
    const rect=rectAt(offset);
    if (!rect) return Number.MAX_SAFE_INTEGER;
    const x=rect.left-root.getBoundingClientRect().left+root.scrollLeft;
    return Math.max(1,1+Math.floor((x+0.5)/Math.max(1,root.clientWidth)));
  };
  const startAt = (page:number) => {
    const n=firstOffset(length,pageAt,page);
    return n<length && pageAt(n)===page ? n : undefined;
  };
  const selection = () => {
    const s=window.getSelection();
    if (!s?.rangeCount || s.isCollapsed) return;
    const range=s.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    const before=document.createRange();
    before.selectNodeContents(root);
    before.setEnd(range.startContainer,range.startOffset);
    const start=before.toString().length;
    const excerpt=range.toString();
    if (excerpt.trim()) return {start,end:start+excerpt.length,excerpt};
  };
  return {text,span,pageAt,startAt,selection,topAt,visibleStart};
}

export function paint(index: ReturnType<typeof indexText>, name:string, marks:{start:number;end:number}[]) {
  if (!('highlights' in CSS) || typeof Highlight === 'undefined') return;
  const layer = new Highlight();
  for (const {start,end} of marks) {
    if (Number.isInteger(start) && Number.isInteger(end) && start>=0 && end>start && end<=index.text.length)
      layer.add(index.span(start,end));
  }
  CSS.highlights.set(name,layer);
  return () => CSS.highlights.delete(name);
}
