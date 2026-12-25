// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyMask, removeMask } from '../../src/stealth/visual-mask';

describe('visual-mask: giao diện hàm kiểm soát và chắn click xuyên màn đen', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    removeMask();
  });

  it('hàm applyMask và removeMask được định nghĩa hợp lệ', () => {
    expect(typeof applyMask).toBe('function');
    expect(typeof removeMask).toBe('function');
  });

  it('bật pointer-events: auto và hấp thụ click thật trên màn đen để không xuyên xuống link quảng cáo', () => {
    document.body.innerHTML = `<div id="movie_player" class="ad-showing"></div>`;
    const player = document.getElementById('movie_player')!;
    let leakedToPlayer = false;
    player.addEventListener('click', () => {
      leakedToPlayer = true;
    });

    applyMask();
    const mask = document.getElementById('__adfilter_visual_mask')!;
    expect(mask).not.toBeNull();
    expect(mask.style.pointerEvents).toBe('auto');
    expect(mask.style.cursor).toBe('default');

    const trustedClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(trustedClick, 'isTrusted', { value: true });
    mask.dispatchEvent(trustedClick);

    expect(trustedClick.defaultPrevented).toBe(true);
    expect(leakedToPlayer).toBe(false);

    removeMask();
    expect(mask.style.display).toBe('none');
  });
});
