import type { LookupResult } from '@chirami/core';

/**
 * The floating popup. Lives in a closed shadow root so page CSS can't touch it,
 * and ignores the mouse (pointer-events: none) so it never blocks hovering.
 */

const CSS = `
:host { all: initial; }
.box {
  position: fixed; z-index: 2147483647; pointer-events: none; box-sizing: border-box;
  max-width: 420px; max-height: 70vh; overflow: hidden;
  padding: 10px 12px; border-radius: 10px;
  font: 14px/1.45 system-ui, "Segoe UI", "Yu Gothic UI", "Meiryo", sans-serif;
  background: #fffdf8; color: #222; border: 1px solid #e9dcc5;
  box-shadow: 0 6px 24px rgba(0,0,0,.18);
}
@media (prefers-color-scheme: dark) {
  .box { background: #23211e; color: #eee; border-color: #4a4338; }
  .reading, .reasons, .pos { color: #b8ad9c !important; }
  .entry + .entry { border-top-color: #3d3830 !important; }
}
.entry + .entry { margin-top: 8px; padding-top: 8px; border-top: 1px solid #efe6d6; }
.head { font-size: 18px; }
.word { font-weight: 600; color: #c2410c; }
.reading { color: #6b6255; margin-left: 6px; font-size: 15px; }
.reasons { color: #6b6255; font-size: 12px; margin: 1px 0 3px; }
ol { margin: 2px 0 0; padding-left: 20px; }
li { margin: 1px 0; }
.pos { color: #8a7f70; font-size: 11px; margin-right: 4px; }
.msg { font-size: 13px; }
`;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]!);

export class Popup {
  private host: HTMLElement | null = null;
  private box!: HTMLDivElement;

  private ensure() {
    if (this.host?.isConnected) return;
    this.host = document.createElement('chirami-popup');
    const root = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    this.box = document.createElement('div');
    this.box.className = 'box';
    root.append(style, this.box);
    document.documentElement.append(this.host);
  }

  showResults(results: LookupResult[], x: number, y: number) {
    this.ensure();
    // The first (longest) match gets more senses; shorter matches stay compact.
    this.box.innerHTML = results.map((r, i) => renderEntry(r, i === 0 ? 4 : 2)).join('');
    this.box.style.display = 'block';
    this.moveTo(x, y);
  }

  showMessage(text: string, x: number, y: number) {
    this.ensure();
    this.box.innerHTML = `<div class="msg">${esc(text)}</div>`;
    this.box.style.display = 'block';
    this.moveTo(x, y);
  }

  hide() {
    if (this.box) this.box.style.display = 'none';
  }

  /**
   * Below-right of the mouse; goes above when there's more room there.
   * Never covers the line being read: if it doesn't fit on either side,
   * it is cut to the available height.
   */
  moveTo(x: number, y: number) {
    if (!this.box || this.box.style.display === 'none') return;
    const gap = 18;
    const margin = 4;
    this.box.style.maxHeight = '';
    const { width, height } = this.box.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;

    let left = x + 8;
    if (left + width > vw - margin) left = Math.max(margin, vw - width - margin);

    const below = vh - (y + gap) - margin;
    const above = y - gap - margin;
    let top: number;
    if (height <= below || below >= above) {
      top = y + gap;
      if (height > below) this.box.style.maxHeight = `${below}px`;
    } else {
      const shown = Math.min(height, above);
      if (height > above) this.box.style.maxHeight = `${above}px`;
      top = y - gap - shown;
    }
    this.box.style.left = `${left}px`;
    this.box.style.top = `${top}px`;
  }
}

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
