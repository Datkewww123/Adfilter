// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findActiveAdPlayerFromTarget,
  installAdClickGuard,
  isAdClickthroughUrl,
  isDocumentInAdState,
} from '../../src/stealth/adClickGuard';
import { SITE_WHITELIST_CACHE_KEY } from '../../src/core/siteWhitelist';

describe('adClickGuard — chặn click nhầm vào màn hình đen nhảy sang trang quảng cáo', () => {
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    vi.useRealTimers();
  });

  it('nhận diện chính xác các URL click-through quảng cáo của YouTube / Google Ads', () => {
    expect(
      isAdClickthroughUrl('https://www.googleadservices.com/pagead/aclk?sa=L&ai=C123'),
    ).toBe(true);
    expect(
      isAdClickthroughUrl('https://adclick.g.doubleclick.net/pcs/click?xai=AKAOjs'),
    ).toBe(true);
    expect(isAdClickthroughUrl('https://www.youtube.com/pagead/aclk?sa=L&adurl=https://shop.vn')).toBe(
      true,
    );
    expect(isAdClickthroughUrl('/pagead/aclk?sa=L', 'https://www.youtube.com/watch?v=123')).toBe(
      true,
    );
    expect(isAdClickthroughUrl('/pagead/aclk?sa=L', 'about:blank')).toBe(true);

    // Không chặn nhầm các link YouTube, link ngoài hợp lệ, URL giả mạo tên miền hoặc URL hỏng cú pháp
    expect(isAdClickthroughUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isAdClickthroughUrl('https://github.com/Datkewww123/Adfilter')).toBe(false);
    expect(isAdClickthroughUrl('https://googleadservices.com.example.org/watch')).toBe(false);
    expect(isAdClickthroughUrl('https://example.org/?ref=googleadservices.com')).toBe(false);
    expect(isAdClickthroughUrl('https://example.org/?next=doubleclick.net/pcs/click')).toBe(false);
    expect(isAdClickthroughUrl('http://[::1')).toBe(false);
  });

  it('chặn đứng click thật (isTrusted=true) bên trong #movie_player khi đang .ad-showing', () => {
    document.body.innerHTML = `
      <div id="movie_player" class="html5-video-player ad-showing">
        <div class="html5-video-container"><video></video></div>
      </div>
    `;
    const player = document.getElementById('movie_player')!;
    const videoContainer = player.querySelector('.html5-video-container')!;
    const ytClickThroughSpy = vi.fn();
    player.addEventListener('click', ytClickThroughSpy);

    cleanup = installAdClickGuard(window);

    const trustedClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(trustedClick, 'isTrusted', { value: true });
    videoContainer.dispatchEvent(trustedClick);

    expect(trustedClick.defaultPrevented).toBe(true);
    expect(ytClickThroughSpy).not.toHaveBeenCalled();
  });

  it('KHÔNG chặn synthetic click (isTrusted=false) để Actuator vẫn tự bấm nút Skip Ads 0ms', () => {
    document.body.innerHTML = `
      <div id="movie_player" class="html5-video-player ad-showing">
        <button class="ytp-skip-ad-button">Skip</button>
      </div>
    `;
    const skipBtn = document.querySelector<HTMLButtonElement>('.ytp-skip-ad-button')!;
    const skipSpy = vi.fn();
    skipBtn.addEventListener('click', skipSpy);

    cleanup = installAdClickGuard(window);

    // btn.click() trong JS luôn có event.isTrusted === false
    skipBtn.click();
    expect(skipSpy).toHaveBeenCalledTimes(1);
  });

  it('KHÔNG chặn click thật của người dùng khi video chính đang phát bình thường (không có .ad-showing)', () => {
    document.body.innerHTML = `
      <div id="movie_player" class="html5-video-player playing-mode">
        <div class="html5-video-container"><video></video></div>
      </div>
    `;
    const player = document.getElementById('movie_player')!;
    const videoContainer = player.querySelector('.html5-video-container')!;
    const normalClickSpy = vi.fn();
    player.addEventListener('click', normalClickSpy);

    cleanup = installAdClickGuard(window);

    const trustedClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(trustedClick, 'isTrusted', { value: true });
    videoContainer.dispatchEvent(trustedClick);

    expect(trustedClick.defaultPrevented).toBe(false);
    expect(normalClickSpy).toHaveBeenCalledTimes(1);
  });

  it('khóa window.open mở trang nhà quảng cáo trong lúc .ad-showing và trong 600ms hậu quảng cáo, nhưng giữ nguyên khi xem video bình thường', () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div id="movie_player" class="html5-video-player ad-showing">
        <div class="html5-video-container"></div>
      </div>
    `;
    const player = document.getElementById('movie_player')!;
    const container = player.querySelector('.html5-video-container')!;
    const origOpenSpy = vi.fn(() => ({ closed: false }) as unknown as WindowProxy);
    window.open = origOpenSpy;

    cleanup = installAdClickGuard(window, { cooldownMs: 600 });

    // 1. Đang .ad-showing -> chặn mọi lệnh window.open sang trang nhà quảng cáo
    expect(window.open('https://advertiser-landing.example/promo', '_blank')).toBeNull();
    expect(origOpenSpy).not.toHaveBeenCalled();

    // 2. Người dùng lỡ click lúc màn hình đen ngay trước khi .ad-showing vừa gỡ -> vẫn chặn trong 600ms cooldown
    const trustedDown = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    Object.defineProperty(trustedDown, 'isTrusted', { value: true });
    container.dispatchEvent(trustedDown);

    player.classList.remove('ad-showing');
    vi.advanceTimersByTime(200);
    expect(window.open('https://advertiser-landing.example/delayed', '_blank')).toBeNull();
    expect(origOpenSpy).not.toHaveBeenCalled();

    // 3. Hết cooldown & đang xem video chính -> mở link ngoài hợp lệ bình thường, nhưng vẫn luôn chặn googleadservices
    vi.advanceTimersByTime(600);
    expect(
      window.open('https://www.googleadservices.com/pagead/aclk?sa=L', '_blank'),
    ).toBeNull();
    expect(origOpenSpy).not.toHaveBeenCalled();

    expect(window.open('https://github.com/Datkewww123/Adfilter', '_blank')).not.toBeNull();
    expect(origOpenSpy).toHaveBeenCalledTimes(1);
  });

  it('tôn trọng cờ tạm dừng trang (Whitelist) và hàm tắt bảo vệ isEnabled=false', () => {
    document.body.innerHTML = `<div id="movie_player" class="ad-showing"><div id="inner"></div></div>`;
    const player = document.getElementById('movie_player')!;
    const inner = document.getElementById('inner')!;
    expect(isDocumentInAdState(document)).toBe(true);
    expect(findActiveAdPlayerFromTarget(inner)).toBe(player);

    let active = false;
    cleanup = installAdClickGuard(window, { isEnabled: () => active });

    const clickWhenOff = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(clickWhenOff, 'isTrusted', { value: true });
    inner.dispatchEvent(clickWhenOff);
    expect(clickWhenOff.defaultPrevented).toBe(false);

    active = true;
    window.localStorage.setItem(SITE_WHITELIST_CACHE_KEY, '1');
    const clickWhenWhitelisted = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(clickWhenWhitelisted, 'isTrusted', { value: true });
    inner.dispatchEvent(clickWhenWhitelisted);
    expect(clickWhenWhitelisted.defaultPrevented).toBe(false);
  });
});
