/**
 * Service worker: owns the dictionary (IndexedDB) and answers lookups.
 *
 * On first install it loads data/jmdict-en.json (bundled with the extension)
 * into IndexedDB. That takes a little while, so lookups meanwhile answer
 * { status: 'loading', progress }.
 */
import { IndexedDbDictionary, lookup, type Entry } from '@chirami/core';
import type { LookupRequest, LookupResponse } from './messages.ts';

let state: { status: 'loading'; progress: number } | { status: 'ready' } | { status: 'error'; message: string } =
  { status: 'loading', progress: 0 };
let dictPromise: Promise<IndexedDbDictionary> | null = null;

function getDict(): Promise<IndexedDbDictionary> {
  dictPromise ??= setUp().catch((err) => {
    dictPromise = null;
    state = { status: 'error', message: String(err) };
    throw err;
  });
  return dictPromise;
}

async function setUp(): Promise<IndexedDbDictionary> {
  const db = await IndexedDbDictionary.open();
  const meta = (await (await fetch(chrome.runtime.getURL('data/meta.json'))).json()) as {
    version: string;
  };

  if ((await db.dataVersion()) === meta.version) {
    state = { status: 'ready' };
    return db;
  }

  // Keep the service worker alive while importing (Chrome stops idle workers
  // after ~30s; calling an extension API resets that timer).
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
  try {
    state = { status: 'loading', progress: 0 };
    await updateBadge();
    const entries = (await (await fetch(chrome.runtime.getURL('data/jmdict-en.json'))).json()) as Entry[];
    let lastShown = -1;
    await db.import(entries, meta.version, (p) => {
      state = { status: 'loading', progress: p };
      const pct = Math.floor(p * 100);
      if (pct !== lastShown) {
        lastShown = pct;
        void chrome.action.setBadgeText({ text: `${pct}%` });
      }
    });
    state = { status: 'ready' };
    console.log(`Chirami: imported ${entries.length} entries`);
    return db;
  } finally {
    clearInterval(keepAlive);
    await updateBadge();
  }
}

// ---- On / off ---------------------------------------------------------------

async function isEnabled(): Promise<boolean> {
  return ((await chrome.storage.local.get({ enabled: true })) as { enabled: boolean }).enabled;
}

async function toggle() {
  await chrome.storage.local.set({ enabled: !(await isEnabled()) });
  await updateBadge();
}

async function updateBadge() {
  if (state.status === 'loading') return; // progress is shown instead
  const enabled = await isEnabled();
  await chrome.action.setBadgeBackgroundColor({ color: enabled ? '#e8590c' : '#868e96' });
  await chrome.action.setBadgeText({ text: state.status === 'error' ? '!' : enabled ? '' : 'OFF' });
}

chrome.action.onClicked.addListener(() => void toggle());
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle') void toggle();
});

// ---- Lookups ----------------------------------------------------------------

chrome.runtime.onMessage.addListener((message: LookupRequest, _sender, sendResponse) => {
  if (message?.type !== 'lookup') return false;

  if (state.status === 'loading') {
    void getDict();
    sendResponse({ status: 'loading', progress: state.progress } satisfies LookupResponse);
    return false;
  }

  getDict()
    .then((dict) => lookup(dict, message.text, { maxResults: 5 }))
    .then((results) => sendResponse({ status: 'ok', results } satisfies LookupResponse))
    .catch((err) =>
      sendResponse({ status: 'error', message: String(err) } satisfies LookupResponse),
    );
  return true; // async response
});

// Start setting up as soon as the worker starts (install, browser start, wake).
void getDict().then(updateBadge, () => updateBadge());
