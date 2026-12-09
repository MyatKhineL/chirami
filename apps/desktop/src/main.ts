/**
 * Runs inside the (hidden) popup window. Rust watches the mouse and sends
 * "hover" events with the text under the cursor; this page looks it up,
 * renders the result and asks Rust to show the window at the right place.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { IndexedDbDictionary, lookup, type Entry, type LookupResult } from '@chirami/core';

interface HoverPayload {
  text: string;
  /** Mouse position in physical screen pixels */
  x: number;
  y: number;
}

const box = document.getElementById('box')!;

// ---- Dictionary (same IndexedDB setup as the browser extension) -------------

let progress = 0;
let ready = false;

const dictPromise = (async () => {
  const db = await IndexedDbDictionary.open();
  const meta = (await (await fetch('data/meta.json')).json()) as { version: string };
  if ((await db.dataVersion()) !== meta.version) {
    const entries = (await (await fetch('data/jmdict-en.json')).json()) as Entry[];
    await db.import(entries, meta.version, (p) => (progress = p));
  }
  ready = true;
  return db;
})();

// ---- Events from Rust ---------------------------------------------------------

let requestId = 0;

await listen<HoverPayload>('hover', async ({ payload }) => {
  const id = ++requestId;

  if (!ready) {
    box.innerHTML = `<div class="msg">Chirami: preparing the dictionary… ${Math.round(progress * 100)}%</div>`;
    await showAt(payload);
    return;
  }

  const results = await lookup(await dictPromise, payload.text, { maxResults: 5 });
  if (id !== requestId) return; // the mouse moved on
  if (!results.length) {
    await invoke('hide_popup');
    return;
  }
  box.innerHTML = results.map((r, i) => renderEntry(r, i === 0 ? 4 : 2)).join('');
  await showAt(payload);
});

await listen('hide', async () => {
  requestId++;
  await invoke('hide_popup');
});

/** Measures the rendered box and asks Rust to show the window next to the mouse. */
async function showAt({ x, y }: HoverPayload) {
  await new Promise(requestAnimationFrame);
  const dpr = window.devicePixelRatio || 1;
  const rect = box.getBoundingClientRect();
  await invoke('show_popup', {
    x,
    y,
    width: Math.ceil(window.innerWidth * dpr),
    height: Math.ceil(rect.height * dpr),
  });
}

// ---- Rendering -------------------------------------------------------------------

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]!);

function renderEntry(r: LookupResult, maxSenses: number): string {
  const { entry } = r;
  const word = entry.k[0] ?? entry.r[0] ?? '';
  const reading = entry.k.length ? entry.r.join('、') : entry.r.slice(1).join('、');
  const reasons = r.reasons.filter((x) => x !== 'te-form').reverse();
  const senses = entry.s
    .slice(0, maxSenses)
    .map(
      (s) =>
        `<li>${s.pos.length ? `<span class="pos">${esc(s.pos.join(', '))}</span>` : ''}${esc(s.g.join('; '))}</li>`,
    )
    .join('');
  return `<div class="entry">
    <div class="head"><span class="word">${esc(word)}</span>${reading ? `<span class="reading">${esc(reading)}</span>` : ''}</div>
    ${reasons.length ? `<div class="reasons">← ${esc(reasons.join(' ← '))}</div>` : ''}
    <ol>${senses}</ol>
  </div>`;
}
