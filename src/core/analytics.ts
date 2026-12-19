import { referrerOrigin } from './referrer.ts';
import { isDocumentPath } from '../documents/privacy.ts';
import { tools, type ToolId } from '../tools.ts';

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

// Enabled only by the dedicated PHOTO wrapper. Never enable other origins/routes
// from this profile, including unknown SPA paths and generated format entries.
const strictPhoto = import.meta.env?.VITE_YM_PROFILE === 'photo-opt-in';
const photoTools = new Set<string>(tools.map(t => t.id).filter(id => id !== 'photo-to-pdf'));
function photoPath(value: string): boolean {
  const match = /^\/(?:en\/)?(?:([a-z0-9-]+)\/)?$/.exec(value);
  return !!match && (!match[1] || photoTools.has(match[1]));
}
function scopeOK(): boolean {
  return !strictPhoto || (typeof location !== 'undefined' && location.origin === 'https://photo.goldlexx.ru' &&
    !location.search && !location.hash && photoPath(location.pathname));
}

function readCounterId(): number | undefined {
  const raw = import.meta.env?.VITE_YM_ID;
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

const privatePath = (path = typeof location === 'undefined' ? '' : location.pathname) => isDocumentPath(path.split('?')[0], import.meta.env?.BASE_URL ?? '/');
// Capture the document boundary at startup, even if a future route mistakenly uses pushState.
// Even with defer=true the official SDK sends a bootstrap request using the
// unmodified document.referrer. Do not initialize if that value contains more
// than a bare HTTP(S) origin. Normal cross-origin search referrals retain it.
const sourceRef = typeof document === 'undefined' ? '' : document.referrer;
const originRef = referrerOrigin(sourceRef);
const unsafeInitialRef = !!sourceRef && (!originRef ||
  (sourceRef !== originRef && sourceRef !== originRef + '/'));
const privateRealm = privatePath() || !scopeOK() || (strictPhoto && unsafeInitialRef);
const counterId = privateRealm ? undefined : readCounterId();
const initialReferrer = originRef;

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
  return !privateRealm && !privatePath() && scopeOK() && Boolean(counterId) && getAnalyticsConsent() === 'allowed';
}

function stopMetrica() {
  pendingGoals.length = 0;
  if (!loaded && scriptEl) {
    scriptEl.onload = scriptEl.onerror = null;
    scriptEl.remove();
    scriptEl = undefined;
  }
  sentHitUrl = '';
  if (active && counterId) {
    window.ym?.(counterId, 'destruct');
    active = false;
  }
}

if (strictPhoto && counterId) {
  function stopOutsidePhotoScope() {
    if (!scopeOK()) stopMetrica();
  }
  // Revocation or deletion in a different same-origin tab must tear down
  // the SDK here too. Do not automatically start tracking in other tabs.
  window.addEventListener('storage', (event) => {
    if ((event.key === CONSENT_STORAGE_KEY || event.key === null) && getAnalyticsConsent() !== 'allowed') stopMetrica();
  });
  window.addEventListener('hashchange', stopOutsidePhotoScope);
  window.addEventListener('popstate', stopOutsidePhotoScope);
}

function syncMetrica(pathname?: string) {
  if (!counterId || privateRealm) return;
  if (!canTrack()) {
    stopMetrica();
    return;
  }
  if (pathname && privatePath(pathname)) return;

  if (strictPhoto && pathname && !photoPath(pathname)) return;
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
      syncMetrica(strictPhoto ? location.pathname : (pendingPath || location.pathname));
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
      accurateTrackBounce: !strictPhoto,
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
  if (strictPhoto && !scopeOK()) {
    stopMetrica();
    return;
  }
  if (privateRealm || privatePath() || privatePath(pathname) || (strictPhoto && !photoPath(pathname))) return;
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
  if (strictPhoto) {
    if (!['tool_open','tool_process','tool_download','support_click'].includes(goal)) return;
    if (params?.tool && !photoTools.has(params.tool) && params.tool !== 'home') return;
    // Allow only enumerated, low-cardinality metadata, not files or user input.
    params = {
      ...(params?.tool ? { tool: params.tool } : {}),
      ...(params?.lang === 'ru' || params?.lang === 'en' ? { lang: params.lang } : {}),
      ...(params?.batch === 'zip' ? { batch: 'zip' as const } : {}),
    };
  }
  if (!active || !loaded || !window.ym) {
    pendingGoals.push({ goal, params });
    syncMetrica(location.pathname);
    return;
  }
  window.ym(counterId, 'reachGoal', goal, params);
}
