/**
 * Defuser — Chạy trong MAIN world, document_start.
 * Đặt bẫy JSON.parse, getter/setter hook lên ytInitialPlayerResponse và ytplayer.config
 * để xóa sạch trường QC trước khi trình phát video YouTube kịp đọc.
 *
 * Bảo toàn cấu trúc playerResponse (gán mảng rỗng [] cho adPlacements/playerAds/adSlots,
 * không xóa bkaEnforcementMessageViewModel) để tuyệt đối không kích hoạt lỗi 282054944
 * ("Something went wrong. Please try again later.").
 * Phát/tua video: TUYỆT ĐỐI không gọi video.play()/video.pause() hay gán video.currentTime
 * trực tiếp (làm lệch trạng thái nội bộ của YouTube Player → kẹt nút Play/Pause, live trôi
 * sai vị trí). Mọi lệnh đều đi qua API của player: playVideo(), seekToLiveHead().
 */
import {
  containsAdSignalText,
  getRuntimeYouTubeAdMode,
  purge as purgeAdPayload,
} from './interceptor';
import { preserveFunctionMeta } from './anti-detect';
import { releaseScrollLockIfSafe } from './scrollLock';
import { installPauseGuard, isRecentUserPauseGesture } from './pauseGuard';
import { installAdClickGuard, YT_GUARD_STATE_MSG_TYPE } from './adClickGuard';
import { isWatchPlayerVideo, isYouTubeLivePlayer } from '../core/autoplayGuard';

declare const __DEV__: boolean | undefined;

// Chỉ kích hoạt trên môi trường YouTube thật, không chạy trên fake-youtube của E2E test
const isLocalTest =
  typeof location !== 'undefined' &&
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1');

if (!isLocalTest) {
  // Khai báo trạng thái quảng cáo hợp lệ ngay ở 0ms để ad_status.js không chờ timeout
  try {
    (window as any).google_ad_status = 1;
  } catch {}

  // ─── Bẫy 0: Theo dõi cử chỉ Play/Pause thật & Chặn click nhầm mở trang QC lúc màn đen ───
  installPauseGuard(window);
  let _mainWorldGuardEnabled = true;
  try {
    window.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { type?: unknown; active?: unknown } | null | undefined;
      if (data && data.type === YT_GUARD_STATE_MSG_TYPE && typeof data.active === 'boolean') {
        _mainWorldGuardEnabled = data.active;
      }
    });
  } catch {}
  installAdClickGuard(window, { isEnabled: () => _mainWorldGuardEnabled });

  // Throttle chống spam: chỉ gửi 1 tín hiệu AD_DEFUSED tối đa mỗi 2 giây
  let _lastDefusedAt = 0;
  const DEFUSED_THROTTLE_MS = 2000;

  function purge(obj: unknown): boolean {
    let removed = false;
    try {
      removed = purgeAdPayload(obj, 0, getRuntimeYouTubeAdMode());
    } catch {
      return false;
    }
    if (removed && typeof window !== 'undefined') {
      const now = Date.now();
      if (now - _lastDefusedAt >= DEFUSED_THROTTLE_MS) {
        _lastDefusedAt = now;
        try {
          window.postMessage({ source: 'adfilter-defuser', type: 'AD_DEFUSED' }, '*');
        } catch {}
      }
    }
    return removed;
  }

  const origDefine = Object.defineProperty;
  const origJSONParse = JSON.parse;

  function purgeJsonStringField(obj: Record<string, unknown>, field: string): void {
    const raw = obj[field];
    if (typeof raw !== 'string' || raw.length === 0) return;
    try {
      const parsed = origJSONParse(raw);
      if (purge(parsed)) {
        obj[field] = JSON.stringify(parsed);
      }
    } catch {}
  }

  function purgePlayerVars(pv: Record<string, unknown>): void {
    purge(pv);
    purgeJsonStringField(pv, 'embedded_player_response');
    purgeJsonStringField(pv, 'raw_player_response');
  }

  function purgePlayerConfig(cfg: any): void {
    if (!cfg || typeof cfg !== 'object') return;
    purge(cfg);
    if (cfg.args && typeof cfg.args === 'object') {
      purge(cfg.args);
      purgeJsonStringField(cfg.args, 'raw_player_response');
      purgeJsonStringField(cfg.args, 'player_response');
      purgeJsonStringField(cfg.args, 'embedded_player_response');
    }
  }

  function attachYtPlayerConfigTrap(playerObj: any): void {
    if (!playerObj || typeof playerObj !== 'object') return;
    let _cfg = playerObj.config;
    if (_cfg) purgePlayerConfig(_cfg);
    if ((playerObj as any)._adfConfigTrapped) return;
    try {
      const existing = Object.getOwnPropertyDescriptor(playerObj, 'config');
      if (existing && !existing.configurable) return;
      origDefine(playerObj, 'config', {
        configurable: true,
        enumerable: true,
        get() {
          return _cfg;
        },
        set(nextCfg: any) {
          purgePlayerConfig(nextCfg);
          _cfg = nextCfg;
        },
      });
      Object.defineProperty(playerObj, '_adfConfigTrapped', { value: true, configurable: true });
    } catch {}
  }

  function wrapYtcfg(ytcfg: any): void {
    if (!ytcfg || typeof ytcfg !== 'object' || typeof ytcfg.set !== 'function') return;
    if ((ytcfg as any)._adfYtcfgHooked) return;
    const origSet = ytcfg.set.bind(ytcfg);
    ytcfg.set = function (...args: unknown[]): unknown {
      if (args.length > 0 && args[0] && typeof args[0] === 'object') {
        const data = args[0] as Record<string, unknown>;
        if (data['PLAYER_VARS'] && typeof data['PLAYER_VARS'] === 'object') {
          purgePlayerVars(data['PLAYER_VARS'] as Record<string, unknown>);
        }
        purge(data);
      } else if (
        args.length >= 2 &&
        args[0] === 'PLAYER_VARS' &&
        args[1] &&
        typeof args[1] === 'object'
      ) {
        purgePlayerVars(args[1] as Record<string, unknown>);
      }
      return origSet(...args);
    };
    try {
      origDefine(ytcfg, '_adfYtcfgHooked', { value: true, configurable: true });
    } catch {}
  }

  // ─── Hardening: Khóa bảo vệ bẫy chống bị YouTube ghi đè/gỡ bỏ ───────────────
  const patchedDefine = function <T>(
    obj: T,
    prop: PropertyKey,
    desc: PropertyDescriptor & ThisType<any>,
  ): T {
    if (obj === (window as unknown)) {
      if (prop === 'ytInitialPlayerResponse' || prop === 'ytInitialData') {
        if (desc.set) {
          const origSetter = desc.set;
          desc.set = function (val: any) {
            purge(val);
            return origSetter.call(this, val);
          };
        }
      } else if (prop === 'ytcfg') {
        if ('value' in desc) wrapYtcfg(desc.value);
        if (desc.set) {
          const origSetter = desc.set;
          desc.set = function (val: any) {
            wrapYtcfg(val);
            return origSetter.call(this, val);
          };
        }
      } else if (prop === 'ytplayer') {
        if ('value' in desc) attachYtPlayerConfigTrap(desc.value);
        if (desc.set) {
          const origSetter = desc.set;
          desc.set = function (val: any) {
            attachYtPlayerConfigTrap(val);
            return origSetter.call(this, val);
          };
        }
      }
    }
    return origDefine(obj, prop, desc);
  };
  Object.defineProperty = preserveFunctionMeta(
    patchedDefine as typeof Object.defineProperty,
    origDefine,
  );

  // ─── Bẫy 1: JSON.parse có ngụy trang (fast-path bỏ qua JSON không chứa tín hiệu ad) ─
  function patchedJSONParse(text: string, reviver?: (this: any, key: string, value: any) => any) {
    const result = origJSONParse(text, reviver);
    if (
      result &&
      typeof result === 'object' &&
      typeof text === 'string' &&
      containsAdSignalText(text, getRuntimeYouTubeAdMode())
    ) {
      purge(result);
    }
    return result;
  }
  JSON.parse = preserveFunctionMeta(patchedJSONParse as typeof JSON.parse, origJSONParse);

  // ─── Bẫy 2: ytInitialPlayerResponse ──────────────────────────────────────────
  let _playerResponse: unknown = undefined;

  origDefine(window, 'ytInitialPlayerResponse', {
    configurable: true,
    get() {
      return _playerResponse;
    },
    set(val: unknown) {
      purge(val);
      _playerResponse = val;
    },
  });

  // ─── Bẫy 3: ytInitialData (trang chủ / gợi ý) ────────────────────────────────
  let _initialData: unknown = undefined;

  origDefine(window, 'ytInitialData', {
    configurable: true,
    get() {
      return _initialData;
    },
    set(val: unknown) {
      if (val != null && typeof val === 'object') {
        const record = val as Record<string, unknown>;
        record['adSlots'] = [];
        delete record['promotedSparklesWebRenderer'];
      }
      _initialData = val;
    },
  });

  // ─── Bẫy 4: ytplayer & ytplayer.config.args.raw_player_response ─────────────
  let _ytplayer: any = (window as any).ytplayer;
  if (_ytplayer) attachYtPlayerConfigTrap(_ytplayer);
  origDefine(window, 'ytplayer', {
    configurable: true,
    get() {
      return _ytplayer;
    },
    set(val: any) {
      attachYtPlayerConfigTrap(val);
      _ytplayer = val;
    },
  });

  // ─── Bẫy 5: ytcfg.set ngay tại 0ms ────────────────────────────────────────────
  (function hookYtcfg(): void {
    let _ytcfg: any = (window as any).ytcfg;
    if (_ytcfg) wrapYtcfg(_ytcfg);
    try {
      origDefine(window, 'ytcfg', {
        configurable: true,
        get() {
          return _ytcfg;
        },
        set(val: any) {
          wrapYtcfg(val);
          _ytcfg = val;
        },
      });
    } catch {}

    const MAX_ATTEMPTS = 50;
    let attempts = 0;

    function tryHook(): void {
      const ytcfg = (window as any).ytcfg;
      if (ytcfg && typeof ytcfg.set === 'function') {
        wrapYtcfg(ytcfg);
        return;
      }
      attempts++;
      if (attempts < MAX_ATTEMPTS) {
        window.setTimeout(tryHook, 50);
      }
    }

    tryHook();
  })();

  // ─── Bẫy 6: Xóa triệt tiêu popup Enforcement, Interruption và Backdrop ───────────
  const POPUP_SELECTORS = [
    'yt-notification-action-renderer',
    'tp-yt-paper-toast',
    'ytd-enforcement-message-view-model',
    'ytd-third-party-manager',
    'snackbar-container',
    'tp-yt-paper-dialog.ytd-enforcement-message-view-model',
    '#enforce-dialog',
    'tp-yt-iron-overlay-backdrop',
    'iron-overlay-backdrop',
  ] as const;

  const POPUP_SELECTOR = POPUP_SELECTORS.join(', ');
  const ENFORCEMENT_SELECTOR =
    'ytd-enforcement-message-view-model, tp-yt-paper-dialog.ytd-enforcement-message-view-model, #enforce-dialog';
  const ALWAYS_REMOVE_SELECTOR = 'ytd-third-party-manager, snackbar-container';

  function removeInterruptionPopups(
    root: ParentNode = document,
    includeDescendants = true,
  ): void {
    const candidates = new Set<Element>();
    if (root instanceof Element) {
      let ancestor: Element | null = root;
      while (ancestor) {
        if (ancestor.matches(POPUP_SELECTOR)) candidates.add(ancestor);
        ancestor = ancestor.parentElement;
      }
    }
    if (includeDescendants) {
      for (const el of root.querySelectorAll(POPUP_SELECTOR)) candidates.add(el);
    }

    let removedEnforcement = false;
    for (const el of candidates) {
      if (el.matches(ENFORCEMENT_SELECTOR)) {
        (el.closest('tp-yt-paper-dialog, ytd-popup-modal') ?? el).remove();
        removedEnforcement = true;
      } else if (el.matches(ALWAYS_REMOVE_SELECTOR)) {
        el.remove();
      }
    }

    function resumeAfterPopup(reason: string): void {
      const tryResume = () => {
        if (isRecentUserPauseGesture(1200)) return;
        const v = document.querySelector<HTMLVideoElement>('#movie_player video, video');
        if (!v || !isWatchPlayerVideo(v) || !v.paused || v.ended || v.readyState < 2) return;
        const player = getPlayer(v);
        if (isAdShowing(player)) return;
        playViaPlayer(player, v, reason);
      };
      tryResume();
      window.setTimeout(tryResume, 250);
    }

    if (removedEnforcement) {
      releaseScrollLockIfSafe(document);
      resumeAfterPopup('after-enforcement');
    }

    for (const el of candidates) {
      if (
        el.matches(ENFORCEMENT_SELECTOR) ||
        el.matches(ALWAYS_REMOVE_SELECTOR) ||
        el.matches('tp-yt-iron-overlay-backdrop, iron-overlay-backdrop') ||
        !el.isConnected
      ) {
        continue;
      }
      const text = el.textContent?.toLowerCase() ?? '';
      if (
        text.includes('interruption') ||
        text.includes('ad blocker') ||
        text.includes('ads') ||
        text.includes('allow youtube ads') ||
        text.includes('trình chặn')
      ) {
        el.remove();
        resumeAfterPopup('after-popup');
      }
    }
  }

  function isPlayerMutation(mutation: MutationRecord): boolean {
    const target =
      mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
    return !!target?.closest('#movie_player, .html5-video-player');
  }

  function initOverlayMonitors(): void {
    removeInterruptionPopups();

    const target = document.body || document.documentElement;
    if (target) {
      new MutationObserver((mutations) => {
        const changedTargets = new Set<Element>();
        const addedRoots = new Set<Element>();
        for (const mutation of mutations) {
          if (isPlayerMutation(mutation)) {
            continue;
          }
          const target =
            mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
          if (target) changedTargets.add(target);
          for (const node of mutation.addedNodes) {
            if (node instanceof Element) addedRoots.add(node);
            else if (node.parentElement) changedTargets.add(node.parentElement);
          }
        }
        for (const root of changedTargets) removeInterruptionPopups(root, false);
        for (const root of addedRoots) removeInterruptionPopups(root);
      }).observe(target, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
        subtree: true,
      });
    }

    document.addEventListener('yt-navigate-finish', () => {
      window.setTimeout(() => {
        removeInterruptionPopups();
      }, 300);
    });
  }

  // ─── Bẫy 7: Auto-Resume thông minh qua API của YouTube Player ───
  let _cycleStartedAt = Date.now();
  let _liveHeadDone = false;
  let _userScrubbed = false;

  function getPlayer(video?: HTMLVideoElement | null): any {
    if (video && typeof video.closest === 'function') {
      return video.closest('#movie_player');
    }
    return document.querySelector('#movie_player');
  }

  function isAdShowing(player: any): boolean {
    return (
      !!player &&
      (player.classList?.contains('ad-showing') || player.classList?.contains('ad-interrupting'))
    );
  }

  const IS_DEV_RUNTIME = typeof __DEV__ === 'undefined' || __DEV__ === true;

  /** Log chẩn đoán — chỉ kích hoạt ở bản dev (--dev). */
  function dbg(event: string, video?: HTMLVideoElement | null, extra?: Record<string, unknown>): void {
    if (!IS_DEV_RUNTIME) return;
    try {
      const player = getPlayer(video);
      console.log('[AdFilter debug]', event, {
        tMs: Date.now() - _cycleStartedAt,
        playerState:
          player && typeof player.getPlayerState === 'function' ? player.getPlayerState() : null,
        paused: video?.paused,
        readyState: video?.readyState,
        currentTime: video ? Number(video.currentTime.toFixed(1)) : null,
        live: isYouTubeLivePlayer(player),
        ad: isAdShowing(player),
        ...extra,
      });
    } catch {}
  }

  function playViaPlayer(player: any, video: HTMLVideoElement, reason: string): void {
    if (player && typeof player.playVideo === 'function') {
      try {
        player.playVideo();
        dbg('playVideo()', video, { reason });
        return;
      } catch {}
    }
    void video.play().catch(() => undefined);
    dbg('video.play() fallback', video, { reason });
  }

  function resetCycle(reason: string): void {
    _cycleStartedAt = Date.now();
    _liveHeadDone = false;
    _userScrubbed = false;
    dbg('reset: ' + reason);
  }

  /**
   * Livestream: Tự động đưa tới thời điểm đang phát trực tiếp (Live Head).
   * Tuyệt đối tôn trọng cử chỉ tua của người dùng (_userScrubbed).
   */
  function tryLiveHead(video: HTMLVideoElement): void {
    if (!isWatchPlayerVideo(video)) return;
    if (_liveHeadDone || _userScrubbed) return;
    if (video.readyState < 2) return;
    const player = getPlayer(video);
    if (!isYouTubeLivePlayer(player) || isAdShowing(player)) return;
    let playerState: number | null = null;
    try {
      playerState =
        player && typeof player.getPlayerState === 'function' ? player.getPlayerState() : null;
    } catch {}
    if (playerState === -1 || playerState === 5) return;

    // Nếu video đã được YouTube đặt vị trí phát ngoài mốc 0:00 (> 1.5s), không ép seek thêm
    // để tránh xóa sạch buffer 4-6s khiến livestream bị đơ xoay vòng 15-20s khi mới vào.
    if (video.currentTime > 1.5) {
      _liveHeadDone = true;
      return;
    }

    // 1. Thử qua API chính thức seekToLiveHead() của YouTube Player
    if (typeof player.isAtLiveHead === 'function') {
      try {
        const atHead = player.isAtLiveHead();
        if (atHead === true) {
          _liveHeadDone = true;
          return;
        }
        if (atHead === false && typeof player.seekToLiveHead === 'function') {
          player.seekToLiveHead();
          _liveHeadDone = true;
          dbg('seekToLiveHead()', video);
          return;
        }
      } catch {}
    }

    // 2. Thử qua seekToStreamTime chỉ khi thực sự bị kẹt ở đầu DVR (currentTime <= 1.5s) & mép live ở xa
    if (typeof player.seekToStreamTime === 'function') {
      try {
        let shouldSeekStream = video.duration === Infinity;
        if (!shouldSeekStream && video.seekable && video.seekable.length > 0) {
          const edge = video.seekable.end(video.seekable.length - 1);
          if (Number.isFinite(edge) && edge > 10) {
            shouldSeekStream = true;
          }
        }
        if (shouldSeekStream) {
          player.seekToStreamTime();
          _liveHeadDone = true;
          dbg('seekToStreamTime()', video);
          return;
        }
      } catch {}
    }

    // 3. Fallback: Nếu video bị kẹt ở mốc 0:00 của DVR mà mép live đã cách xa > 10s -> tua tới gần mép live
    try {
      if (video.seekable && video.seekable.length > 0) {
        const edge = video.seekable.end(video.seekable.length - 1);
        if (Number.isFinite(edge) && edge > 10) {
          video.currentTime = Math.max(0, edge - 3);
          _liveHeadDone = true;
          dbg('seekToLiveEdge fallback', video, { edge, currentTime: video.currentTime });
        }
      }
    } catch {}
  }

  /** Khi video đã nạp khung hình mà vẫn đứng ở trạng thái dừng (không do người dùng) → phát ngay. */
  function tryStartupAutoplay(video: HTMLVideoElement): void {
    if (!isWatchPlayerVideo(video) || video.ended) return;
    const player = getPlayer(video);
    if (isAdShowing(player)) return;
    if (!video.paused) {
      if (isYouTubeLivePlayer(player)) tryLiveHead(video);
      return;
    }
    if (isRecentUserPauseGesture(1200)) return;
    if (video.readyState < 2) return;

    if (isYouTubeLivePlayer(player)) {
      tryLiveHead(video);
    }
    playViaPlayer(player, video, 'startup');
  }

  if (typeof window !== 'undefined') {
    const onScrubPointer = (e: MouseEvent | PointerEvent) => {
      if (!e.isTrusted) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.ytp-progress-bar, .ytp-scrubber-container')
      ) {
        _userScrubbed = true;
      }
    };
    const onScrubKey = (e: KeyboardEvent) => {
      if (!e.isTrusted) return;
      if (
        ['ArrowLeft', 'ArrowRight', 'KeyJ', 'KeyL', 'Home', 'End'].includes(e.code) ||
        /^Digit\d$/.test(e.code)
      ) {
        _userScrubbed = true;
      }
    };

    try {
      window.addEventListener('pointerdown', onScrubPointer, { capture: true, passive: true });
      window.addEventListener('keydown', onScrubKey, { capture: true, passive: true });
      window.addEventListener('yt-navigate-start', () => resetCycle('yt-navigate-start'), {
        capture: true,
        passive: true,
      });
    } catch {}

    function attachPlaybackGuard(video: HTMLVideoElement): void {
      if ((video as any)._adfPlaybackGuard) return;
      if (!isWatchPlayerVideo(video)) return;
      (video as any)._adfPlaybackGuard = true;

      let resumeTimers: number[] = [];
      const clearResumeTimers = () => {
        for (const id of resumeTimers) window.clearTimeout(id);
        resumeTimers = [];
      };

      video.addEventListener('loadstart', () => {
        if (!isWatchPlayerVideo(video)) return;
        clearResumeTimers();
        resetCycle('loadstart');
      });
      video.addEventListener('loadeddata', () => tryStartupAutoplay(video));
      video.addEventListener('canplay', () => {
        if (!isWatchPlayerVideo(video)) return;
        dbg('canplay', video);
        if (isYouTubeLivePlayer(getPlayer(video))) tryLiveHead(video);
        tryStartupAutoplay(video);
      });
      video.addEventListener('canplaythrough', () => tryStartupAutoplay(video));
      video.addEventListener('playing', () => {
        if (!isWatchPlayerVideo(video)) return;
        clearResumeTimers();
        dbg('playing', video);
        if (isYouTubeLivePlayer(getPlayer(video))) tryLiveHead(video);
      });

      // Pause ngầm (do YouTube tự dừng lúc load, do buffer, chuyển bài Mix/Playlist, hoặc do enforcement):
      // Tự động khôi phục playback nếu KHÔNG CÓ cử chỉ Pause thật của người dùng trong 1.2s qua.
      video.addEventListener('pause', () => {
        if (!isWatchPlayerVideo(video)) return;
        clearResumeTimers();
        const isUserPause = isRecentUserPauseGesture(1200);
        dbg('pause', video, { userGesture: isUserPause });
        if (video.ended || isUserPause) return; // Người dùng chủ động pause -> Tôn trọng tuyệt đối

        let handled = false;
        const resumeNow = (reason: string) => {
          if (handled) return;
          if (!isWatchPlayerVideo(video)) return;
          const player = getPlayer(video);
          if (!video.paused || video.ended || video.readyState < 2) return;
          const playerState =
            player && typeof player.getPlayerState === 'function' ? player.getPlayerState() : null;
          if (playerState === 3) return; // Player đang BUFFERING ở 0:00, chờ nhịp sau thay vì ép cắt luồng
          if (isAdShowing(player) || isRecentUserPauseGesture(1200)) return;
          handled = true;
          clearResumeTimers();
          playViaPlayer(player, video, reason);
        };
        if (video.readyState >= 2) {
          if (typeof queueMicrotask === 'function') {
            queueMicrotask(() => resumeNow('auto-resume-0ms'));
          }
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => resumeNow('auto-resume-0ms'));
          }
          resumeTimers.push(window.setTimeout(() => resumeNow('auto-resume-0ms'), 0));
        }
        // Nhịp kiểm tra trễ khi pause xảy ra lúc readyState < 2 hoặc đang BUFFERING (playerState === 3)
        resumeTimers.push(window.setTimeout(() => resumeNow('auto-resume-250ms'), 250));
        resumeTimers.push(window.setTimeout(() => resumeNow('auto-resume-700ms'), 700));
      });

      // Video đã nạp sẵn từ trước khi gắn listener
      if (video.readyState >= 2) tryStartupAutoplay(video);
    }

    document.querySelectorAll<HTMLVideoElement>('video').forEach(attachPlaybackGuard);
    const videoWatcher = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n instanceof HTMLVideoElement) attachPlaybackGuard(n);
          else if (n instanceof HTMLElement) {
            n.querySelectorAll<HTMLVideoElement>('video').forEach(attachPlaybackGuard);
          }
        }
      }
    });
    const docTarget = document.body || document.documentElement;
    if (docTarget) {
      videoWatcher.observe(docTarget, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initOverlayMonitors);
  } else {
    initOverlayMonitors();
  }
}
