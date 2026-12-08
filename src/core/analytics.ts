import { isDocumentPath } from '../documents/privacy.ts';
import type { ToolId } from '../tools.ts';

export const CONSENT_STORAGE_KEY = 'image-tools.analytics-consent.v1';

export type AnalyticsConsentState = 'allowed' | 'denied';
export type AnalyticsGoal = 'tool_open' | 'tool_process' | 'tool_download' | 'support_click';

type CounterCommand = (id: number, method: string, ...args: unknown[]) => void;
type CounterStub = CounterCommand & { a: IArguments[]; l: number };

declare global {
  interface Window {
    ym?: CounterCommand;
  }
}

function readCounterId(): number | undefined {
  const raw = import.meta.env?.VITE_YM_ID;
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

const privatePath = (path = typeof location === 'undefined' ? '' : location.pathname) => isDocumentPath(path.split('?')[0], import.meta.env?.BASE_URL ?? '/');
// Capture the document boundary at startup, even if a future route mistakenly uses pushState.
const privateRealm = privatePath();
const counterId = privateRealm ? undefined : readCounterId();
const initialReferrer = typeof document !== 'undefined' ? document.referrer.split(/[?#]/, 1)[0] : '';

let scriptEl: HTMLScriptElement | undefined;
let loaded = false;
let active = false;
let storageFailed = false;
let pendingPath = '';
let sentHitUrl = '';
const pendingGoals: Array<{ goal: AnalyticsGoal; params?: Record<string, unknown> }> = [];

export function isCounterConfigured(): boolean {
  return counterId !== undefined;
}

export function getAnalyticsConsent(): AnalyticsConsentState | null {
  if (storageFailed) return 'denied';
  try {
    const val = localStorage.getItem(CONSENT_STORAGE_KEY);
    return val === 'allowed' || val === 'denied' ? val : null;
  } catch {
    return 'denied';
  }
}

function canTrack(): boolean {
  return !privateRealm && !privatePath() && Boolean(counterId) && getAnalyticsConsent() === 'allowed';
}

function syncMetrica(pathname?: string) {
  if (!counterId || privateRealm || privatePath() || (pathname && privatePath(pathname))) return;
  if (!canTrack()) {
    pendingGoals.length = 0;
    if (!loaded && scriptEl) {
      scriptEl.onload = scriptEl.onerror = null;
      scriptEl.remove();
      scriptEl = undefined;
    }
    sentHitUrl = '';
    if (active) {
      window.ym?.(counterId, 'destruct');
      active = false;
    }
    return;
  }

  if (pathname) pendingPath = pathname;

  if (!scriptEl) {
    if (!window.ym) {
      const queue: CounterStub = Object.assign(
        function () {
          queue.a.push(arguments);
        },
        { a: [] as IArguments[], l: Date.now() },
      );
      window.ym = queue;
    }
    scriptEl = document.createElement('script');
    scriptEl.async = true;
    scriptEl.referrerPolicy = 'strict-origin-when-cross-origin';
    scriptEl.src = 'https://mc.yandex.ru/metrika/tag.js';
    scriptEl.onload = () => {
      loaded = true;
      syncMetrica(pendingPath || (location.pathname));
    };
    scriptEl.onerror = () => {
      scriptEl?.remove();
      scriptEl = undefined;
    };
    document.head.append(scriptEl);
  }

  if (!loaded || !window.ym) return;

  if (!active) {
    // Strictly disable Webvisor, clickmap, link tracking, and YTM without explicit behavioral consent.
    window.ym(counterId, 'init', {
      defer: true,
      clickmap: false,
      trackLinks: false,
      accurateTrackBounce: true,
      webvisor: false,
      ecommerce: false,
      sendTitle: false,
      disableYtm: true,
    });
    active = true;
  }

  const target = pathname ?? (pendingPath || (location.pathname));
  if (target && target !== sentHitUrl) {
    const referer = sentHitUrl ? location.origin + sentHitUrl : initialReferrer;
    window.ym(counterId, 'hit', location.origin + target, { referer });
    sentHitUrl = target;
  }
  while (pendingGoals.length) {
    const item = pendingGoals.shift()!;
    window.ym(counterId, 'reachGoal', item.goal, item.params);
  }
}

export function setAnalyticsConsent(value: AnalyticsConsentState): AnalyticsConsentState {
  if (privateRealm || privatePath()) return 'denied';
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, value);
    storageFailed = false;
  } catch {
    storageFailed = true;
  }
  syncMetrica();
  return getAnalyticsConsent() ?? 'denied';
}

export function trackPageView(pathname: string) {
  if (privateRealm || privatePath() || privatePath(pathname)) return;
  const path = pathname.split(/[?#]/, 1)[0];
  pendingPath = path;
  if (!counterId) return;
  if (canTrack()) syncMetrica(path);
}

export function trackGoal(
  goal: AnalyticsGoal,
  params?: { tool?: ToolId | 'home'; lang?: 'ru' | 'en'; files?: number; batch?: 'zip' },
) {
  if (privateRealm || privatePath() || params?.tool === 'photo-to-pdf' || !counterId || !canTrack()) return;
  if (!active || !loaded || !window.ym) {
    pendingGoals.push({ goal, params });
    syncMetrica(location.pathname);
    return;
  }
  window.ym(counterId, 'reachGoal', goal, params);
}
