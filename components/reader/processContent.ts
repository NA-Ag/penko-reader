/**
 * Prepares stored book content for the paged reader: detects HTML, sanitises it
 * defensively (older stored books may predate the importers' sanitiser), and indexes
 * chapter headings for the table of contents. Results are cached per book so reopening
 * a book in the same session is instant.
 */

import { sanitizeTree } from '../../utils/importHelpers';

export interface TocEntry { index: number; label: string }

export interface ProcessedContent {
  html: string;
  isHtml: boolean;
  toc: TocEntry[];
}

/** Bounded sniff: never runs a backtracking regex over a multi-megabyte string. */
const HTML_TAG = /<[a-z][a-z0-9]*(?:\s[^<>]*)?\/?>/i;
export const looksLikeHtml = (s: string): boolean => HTML_TAG.test(s.slice(0, 20000));

/** Books restored from a backup never went through an importer, so the full cleaner runs here too. */
const sanitize = (root: ParentNode) => {
  sanitizeTree(root);
  // Prefix ids so book anchors can never collide with (or target) the app's own elements.
  root.querySelectorAll('[id], [name]').forEach(el => {
    for (const name of ['id', 'name']) {
      const value = el.getAttribute(name);
      if (value !== null) el.setAttribute(name, `bk-${value}`);
    }
  });
};

const cache = new Map<string, { content: string; result: ProcessedContent }>();
const CACHE_LIMIT = 3;

export const processContent = (bookId: string, content: string): ProcessedContent => {
  const hit = cache.get(bookId);
  if (hit && hit.content === content) return hit.result;

  let result: ProcessedContent;
  if (!looksLikeHtml(content)) {
    result = { html: content, isHtml: false, toc: [] };
  } else {
    try {
      const doc = new DOMParser().parseFromString(content, 'text/html');
      sanitize(doc.body);
      const toc: TocEntry[] = [];
      doc.body.querySelectorAll('h1, h2, .chapter').forEach((header, index) => {
        header.setAttribute('data-toc-index', String(index));
        const label = (header.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) || `${index + 1}`;
        toc.push({ index, label });
      });
      result = { html: doc.body.innerHTML, isHtml: true, toc };
    } catch (e) {
      console.error('Could not process book HTML', e);
      // Fall back to plain text rather than rendering unsanitised markup.
      const div = document.createElement('div');
      div.textContent = content;
      result = { html: div.textContent || '', isHtml: false, toc: [] };
    }
  }

  cache.set(bookId, { content, result });
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  return result;
};
