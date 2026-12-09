import type { LookupResult } from '@chirami/core';

/** content script → background */
export interface LookupRequest {
  type: 'lookup';
  text: string;
}

/** background → content script */
export type LookupResponse =
  | { status: 'ok'; results: LookupResult[] }
  | { status: 'loading'; progress: number }
  | { status: 'error'; message: string };
