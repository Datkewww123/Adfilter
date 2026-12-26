import { readCachedSitePaused } from '../core/siteWhitelist';
import { preserveFunctionMeta } from './anti-detect';

export const YT_GUARD_STATE_MSG_TYPE = 'ADFILTER_YT_GUARD_STATE';

const AD_PLAYER_SELECTOR = '#movie_player, .html5-video-player, #player-container-id';

const SKIP_AD_CONTROL_SELECTOR =
  '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot, .ytp-skip-ad-button-slot, .ytp-ad-skip-button-container, .ytm-skip-ad-button, .videoAdUiSkipButton';

const AD_CLICKTHROUGH_HOSTS = [
  'googleadservices.com',
  'doubleclick.net',
  'googlesyndication.com',
  'adservice.google.com',
] as const;

const POINTER_GUARD_EVENTS = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
  'click',
  'auxclick',
  'dblclick',
  'touchstart',
  'touchend',
] as const;

export interface AdClickGuardOptions {
  isEnabled?: () => boolean;
  cooldownMs?: number;
}

function hostMatches(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  return h === domain || h.endsWith(`.${domain}`);
}

function tryParseUrl(rawUrl: string, baseHref: string): URL | null {
  try {
    return new URL(rawUrl, baseHref);
  } catch {
    try {
      return new URL(rawUrl, 'https://www.youtube.com');
    } catch {
      return null;
    }
  }
}

/**
 * Kiểm tra xem URL đích có phải đường dẫn click-through quảng cáo của YouTube / Google Ads không.
 */
export function isAdClickthroughUrl(rawUrl: string, baseHref = 'https://www.youtube.com'): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  const parsed = tryParseUrl(trimmed, baseHref);
  if (!parsed) return false;

  if (AD_CLICKTHROUGH_HOSTS.some((d) => hostMatches(parsed.hostname, d))) {
    return true;
  }
  const pathLower = parsed.pathname.toLowerCase();
  if (
    pathLower.includes('/pagead/aclk') ||
    pathLower.includes('/pcs/click') ||
    pathLower === '/aclk'
  ) {
    return true;
  }
  if (pathLower.startsWith('/pagead/') && parsed.search.toLowerCase().includes('adurl=')) {
    return true;
  }

  return false;
}

function resolveElement(node: unknown): Element | null {
  if (!node || typeof node !== 'object') return null;
  const candidate = node as { nodeType?: number; closest?: unknown; parentElement?: Element | null };
  if (typeof candidate.closest === 'function') {
    return node as Element;
  }
  if (candidate.parentElement && typeof candidate.parentElement.closest === 'function') {
    return candidate.parentElement;
  }
  return null;
}

export function isPlayerInAdState(player: Element | null | undefined): boolean {
  if (!player || !player.classList) return false;
  return (
    player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')
  );
}

export function isSkipAdControlTarget(rawTarget: unknown): boolean {
  const el = resolveElement(rawTarget);
  if (!el || typeof el.closest !== 'function') return false;
  if (el.closest('.ytp-ad-visit-advertiser-button, .ytp-ad-avatar-lockup-card')) return false;
  return el.closest(SKIP_AD_CONTROL_SELECTOR) !== null;
}

export function findActiveAdPlayerFromTarget(rawTarget: unknown): Element | null {
  const el = resolveElement(rawTarget);
  if (!el || typeof el.closest !== 'function') return null;
  const player = el.closest(AD_PLAYER_SELECTOR);
  return isPlayerInAdState(player) ? player : null;
}

export function isDocumentInAdState(doc?: Document | null): boolean {
  if (!doc || typeof doc.querySelectorAll !== 'function') return false;
  const players = doc.querySelectorAll(AD_PLAYER_SELECTOR);
  for (const p of players) {
    if (isPlayerInAdState(p)) return true;
  }
  return false;
}

/**
 * Chặn cú click thật của người dùng (khi màn hình đen đang tua quảng cáo)
 * không bị xuyên xuống vùng Click-Through mở trang nhà quảng cáo.
 * Các sự kiện tự động bấm nút Skip (isTrusted === false) được giữ nguyên 100%.
 */
export function installAdClickGuard(
  win: Window = window,
  options: AdClickGuardOptions = {},
): () => void {
  const cooldownMs = options.cooldownMs ?? 600;
  const restorers: Array<() => void> = [];
  let lastAdInteractionAt = 0;

  const isGuardActive = (): boolean => {
    try {
      if (options.isEnabled && !options.isEnabled()) return false;
      const storage = (win as unknown as { localStorage?: Storage | null }).localStorage ?? null;
      if (readCachedSitePaused(storage)) return false;
    } catch {}
    return true;
  };

  const isWithinAdWindow = (): boolean => {
    const doc = (win as unknown as { document?: Document | null }).document ?? null;
    if (isDocumentInAdState(doc)) return true;
    return lastAdInteractionAt > 0 && Date.now() - lastAdInteractionAt <= cooldownMs;
  };

  const onCapturePointer = (e: Event): void => {
    if (!isGuardActive()) return;
    // Cho phép toàn bộ synthetic click (e.isTrusted !== true) từ Actuator bấm nút Skip Ads
    if (e.isTrusted !== true) return;

    const composedFirst =
      typeof (e as Event & { composedPath?: () => EventTarget[] }).composedPath === 'function'
        ? (e as Event & { composedPath: () => EventTarget[] }).composedPath()[0]
        : undefined;
    const rawTarget = composedFirst ?? e.target;

    // Luôn cho phép click vào đúng nút Skip Ads (cả synthetic lẫn thao tác thật)
    if (isSkipAdControlTarget(rawTarget)) return;

    if (!findActiveAdPlayerFromTarget(rawTarget)) return;

    lastAdInteractionAt = Date.now();
    e.preventDefault?.();
    e.stopPropagation?.();
    e.stopImmediatePropagation?.();
  };

  if (typeof win.addEventListener === 'function') {
    for (const evtName of POINTER_GUARD_EVENTS) {
      try {
        win.addEventListener(evtName, onCapturePointer, { capture: true, passive: false });
        restorers.push(() => {
          try {
            win.removeEventListener(evtName, onCapturePointer, { capture: true });
          } catch {}
        });
      } catch {}
    }
  }

  // Khóa window.open mở trang nhà quảng cáo trong lúc .ad-showing / .ad-interrupting
  const origOpen = win.open;
  if (typeof origOpen === 'function') {
    const wrapOpen = (owner: Window, baseOpen: Window['open']): Window['open'] => {
      const patchedOpen: Window['open'] = function (
        this: Window,
        url?: string | URL,
        target?: string,
        features?: string,
      ): WindowProxy | null {
        if (isGuardActive()) {
          const urlStr = url != null ? String(url) : '';
          const baseHref = win.location?.href || 'https://www.youtube.com';
          if (isAdClickthroughUrl(urlStr, baseHref) || isWithinAdWindow()) {
            return null;
          }
        }
        return baseOpen.call(this || owner, url, target, features);
      };
      preserveFunctionMeta(
        patchedOpen as (...args: unknown[]) => unknown,
        baseOpen as (...args: unknown[]) => unknown,
      );
      return patchedOpen;
    };

    try {
      const patchedWinOpen = wrapOpen(win, origOpen);
      win.open = patchedWinOpen;
      restorers.push(() => {
        try {
          if (win.open === patchedWinOpen) win.open = origOpen;
        } catch {}
      });

      const winProto = (win as unknown as { Window?: { prototype?: Window } }).Window?.prototype;
      if (winProto && typeof winProto.open === 'function' && winProto.open !== patchedWinOpen) {
        const origProtoOpen = winProto.open;
        const patchedProtoOpen = wrapOpen(win, origProtoOpen);
        winProto.open = patchedProtoOpen;
        restorers.push(() => {
          try {
            if (winProto.open === patchedProtoOpen) winProto.open = origProtoOpen;
          } catch {}
        });
      }
    } catch {}
  }

  // Khóa thẻ <a> quảng cáo được kích hoạt bằng anchor.click() trong lúc quảng cáo đang chạy
  const anchorProto = (
    win as unknown as { HTMLAnchorElement?: { prototype?: HTMLAnchorElement } }
  ).HTMLAnchorElement?.prototype;
  const origAnchorClick = anchorProto?.click;
  if (anchorProto && typeof origAnchorClick === 'function') {
    const patchedAnchorClick = function (this: HTMLAnchorElement): void {
      if (isGuardActive()) {
        const href = this.href || this.getAttribute?.('href') || '';
        const target = (this.target || this.getAttribute?.('target') || '').toLowerCase();
        const baseHref = win.location?.href || 'https://www.youtube.com';
        if (
          isAdClickthroughUrl(href, baseHref) ||
          (target === '_blank' && isWithinAdWindow())
        ) {
          return;
        }
      }
      return origAnchorClick.call(this);
    };
    preserveFunctionMeta(
      patchedAnchorClick as (...args: unknown[]) => unknown,
      origAnchorClick as (...args: unknown[]) => unknown,
    );
    try {
      anchorProto.click = patchedAnchorClick;
      restorers.push(() => {
        try {
          if (anchorProto.click === patchedAnchorClick) anchorProto.click = origAnchorClick;
        } catch {}
      });
    } catch {}
  }

  return () => {
    while (restorers.length > 0) {
      try {
        restorers.pop()?.();
      } catch {}
    }
  };
}
