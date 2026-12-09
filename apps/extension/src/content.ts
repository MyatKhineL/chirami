/**
 * Content script: finds the text under the mouse, asks the background for a
 * lookup, highlights the matched word and shows the popup.
 */
import type { LookupRequest, LookupResponse } from './messages.ts';
import { Popup } from './popup.ts';

const MAX_CHARS = 20;
const HOVER_DELAY_MS = 40;

let enabled = true;
void chrome.storage.local.get({ enabled: true }).then((v) => (enabled = v.enabled as boolean));
chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) {
    enabled = changes.enabled.newValue as boolean;
    if (!enabled) clear();
  }
});

const popup = new Popup();
let timer: number | undefined;
let requestId = 0;
let currentKey = '';

document.addEventListener(
  'mousemove',
  (e) => {
    if (!enabled) return;
    window.clearTimeout(timer);
    const { clientX: x, clientY: y } = e;
    timer = window.setTimeout(() => void onHover(x, y), HOVER_DELAY_MS);
  },
  { passive: true },
);
document.addEventListener('keydown', (e) => e.key === 'Escape' && clear());
window.addEventListener('scroll', () => clear(), { passive: true, capture: true });
window.addEventListener('blur', () => clear());

// ---- Finding the text under the mouse --------------------------------------

interface TextPosition {
  node: Text;
  offset: number;
}

function caretAt(x: number, y: number): TextPosition | null {
  let node: Node | null = null;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos) ({ offsetNode: node, offset } = pos);
  } else if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(x, y);
    if (range) ({ startContainer: node, startOffset: offset } = range);
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = node as Text;

  // The caret API snaps to the nearest text even when the mouse is in empty
  // space, so check that the mouse is really over a character. The caret sits
  // between characters, so try the character after it and the one before.
  const range = document.createRange();
  for (const o of [offset, offset - 1]) {
    if (o < 0 || o >= text.length) continue;
    range.setStart(text, o);
    range.setEnd(text, o + 1);
    for (const r of range.getClientRects()) {
      if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1) {
        return { node: text, offset: o };
      }
    }
  }
  return null;
}

const SKIP_PARENTS = new Set(['RT', 'RP', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA']);

interface Segment {
  node: Text;
  start: number;
  end: number;
}

/** Text from the position onwards, continuing into following text nodes (e.g. across <b>…</b>). */
function textFrom(pos: TextPosition): { text: string; segments: Segment[] } {
  let text = pos.node.data.slice(pos.offset);
  const segments: Segment[] = [{ node: pos.node, start: pos.offset, end: pos.node.length }];

  const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT);
  walker.currentNode = pos.node;
  while (text.length < MAX_CHARS) {
    const next = walker.nextNode() as Text | null;
    if (!next) break;
    if (SKIP_PARENTS.has(next.parentElement?.tagName ?? '')) continue; // skip furigana
    text += next.data;
    segments.push({ node: next, start: 0, end: next.length });
  }
  return { text: text.slice(0, MAX_CHARS), segments };
}

/** A DOM Range covering the first `length` characters of the segments. */
function rangeFor(segments: Segment[], length: number): Range {
  const range = document.createRange();
  range.setStart(segments[0]!.node, segments[0]!.start);
  let remaining = length;
  for (const seg of segments) {
    const size = seg.end - seg.start;
    if (remaining <= size) {
      range.setEnd(seg.node, seg.start + remaining);
      return range;
    }
    remaining -= size;
  }
  const last = segments.at(-1)!;
  range.setEnd(last.node, last.end);
  return range;
}

// ---- Highlight ---------------------------------------------------------------

const HIGHLIGHT = 'chirami-match';
let highlightStyleAdded = false;

function highlight(range: Range | null) {
  if (!('highlights' in CSS)) return;
  if (!range) {
    CSS.highlights.delete(HIGHLIGHT);
    return;
  }
  if (!highlightStyleAdded) {
    const style = document.createElement('style');
    style.textContent = `::highlight(${HIGHLIGHT}) { background-color: rgba(255, 196, 0, 0.45); color: inherit; }`;
    (document.head ?? document.documentElement).append(style);
    highlightStyleAdded = true;
  }
  CSS.highlights.set(HIGHLIGHT, new Highlight(range));
}

// ---- Hover → lookup → popup ---------------------------------------------------

function clear() {
  currentKey = '';
  requestId++;
  popup.hide();
  highlight(null);
}

async function onHover(x: number, y: number) {
  const pos = caretAt(x, y);
  if (!pos) return clear();

  const { text, segments } = textFrom(pos);
  const key = `${text}|${segments[0]!.start}`;
  if (key === currentKey) {
    popup.moveTo(x, y);
    return;
  }

  const id = ++requestId;
  let response: LookupResponse;
  try {
    response = await chrome.runtime.sendMessage({ type: 'lookup', text } satisfies LookupRequest);
  } catch {
    return; // extension was reloaded; this content script is orphaned
  }
  if (id !== requestId) return; // the mouse moved on

  if (response.status === 'loading') {
    currentKey = '';
    popup.showMessage(`Chirami: preparing the dictionary… ${Math.round(response.progress * 100)}%`, x, y);
    return;
  }
  if (response.status === 'error') {
    popup.showMessage(`Chirami error: ${response.message}`, x, y);
    return;
  }
  if (!response.results.length) return clear();

  currentKey = key;
  highlight(rangeFor(segments, response.results[0]!.matchLen));
  popup.showResults(response.results, x, y);
}
