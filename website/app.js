(function () {
  const RELEASE_DOWNLOAD_PREFIX = 'https://github.com/Datkewww123/Adfilter/releases/download/';
  const LATEST_RELEASE_API = 'https://api.github.com/repos/Datkewww123/Adfilter/releases/latest';

  const SCENARIO_META = {
    youtube: {
      url: 'youtube.com/watch?v=dQw4w9WgXcQ',
      domain: 'youtube.com',
      blockedText: 'Đã ẩn 2 quảng cáo',
      exposedText: 'Lộ 2 quảng cáo',
      protectedStatus: 'Đang theo dõi luồng phát. Chuyển bài nhanh dưới 1 giây.',
      pausedStatus: 'Đang tạm dừng bảo vệ trên youtube.com. Quảng cáo sẽ hiển thị.',
    },
    movie: {
      url: 'phim-demo.example/xem-phim/tap-1',
      domain: 'phim-demo.example',
      blockedText: 'Đã chặn 3 lớp quảng cáo',
      exposedText: 'Lộ 3 bẫy quảng cáo',
      protectedStatus: 'Đã chặn video VAST, lớp phủ click và banner mép dưới.',
      pausedStatus: 'Đang tạm dừng bảo vệ. Pop-under và banner có thể tự bật.',
    },
    manga: {
      url: 'truyen-demo.example/doc-truyen/chuong-42',
      domain: 'truyen-demo.example',
      blockedText: 'Đã gỡ 2 khung chặn đọc',
      exposedText: 'Lộ 2 khung quảng cáo',
      protectedStatus: 'Đã gỡ hộp thoại bắt tắt trình chặn và mở khóa chuột phải.',
      pausedStatus: 'Đang tạm dừng bảo vệ. Hộp thoại che trang có thể xuất hiện.',
    },
  };

  const stage = document.getElementById('demoStage');
  const shieldToggle = document.getElementById('demoShieldToggle');
  const shieldToggleLabel = document.getElementById('demoShieldToggleLabel');
  const popupToggle = document.getElementById('miniPopupToggle');
  const popupBadge = document.getElementById('miniPopupBadge');
  const popupDomain = document.getElementById('miniPopupDomain');
  const popupSiteState = document.getElementById('miniPopupSiteState');
  const popupStatus = document.getElementById('miniPopupStatus');
  const urlBar = document.getElementById('demoUrl');
  const countLabel = document.getElementById('demoCount');
  const tabs = Array.from(document.querySelectorAll('.demo-tab'));
  const panels = Array.from(document.querySelectorAll('.scenario-panel'));

  let activeScenario = 'youtube';
  let isProtected = true;

  function renderDemo() {
    if (!stage) return;
    const meta = SCENARIO_META[activeScenario] || SCENARIO_META.youtube;

    stage.setAttribute('data-protected', isProtected ? 'true' : 'false');

    if (urlBar) urlBar.textContent = meta.url;
    if (countLabel) countLabel.textContent = isProtected ? meta.blockedText : meta.exposedText;
    if (shieldToggle) shieldToggle.setAttribute('aria-pressed', isProtected ? 'true' : 'false');
    if (shieldToggleLabel) {
      shieldToggleLabel.textContent = isProtected ? 'AdFilter: Bật' : 'AdFilter: Tạm dừng';
    }
    if (popupBadge) popupBadge.textContent = isProtected ? 'Đang bảo vệ' : 'Đã tạm dừng';
    if (popupDomain) popupDomain.textContent = meta.domain;
    if (popupSiteState) {
      popupSiteState.textContent = isProtected ? 'Đang bảo vệ' : 'Tạm dừng trên trang này';
    }
    if (popupToggle) popupToggle.textContent = isProtected ? 'Tạm dừng' : 'Bật lại';
    if (popupStatus) {
      popupStatus.textContent = isProtected ? meta.protectedStatus : meta.pausedStatus;
    }

    for (const tab of tabs) {
      const selected = tab.getAttribute('data-scenario') === activeScenario;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected ? '0' : '-1');
    }

    for (const panel of panels) {
      const match = panel.getAttribute('data-panel') === activeScenario;
      panel.classList.toggle('is-active', match);
      panel.hidden = !match;
    }
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const next = tab.getAttribute('data-scenario');
      if (next && SCENARIO_META[next]) {
        activeScenario = next;
        renderDemo();
      }
    });

    tab.addEventListener('keydown', (e) => {
      const idx = tabs.indexOf(tab);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const target = tabs[(idx + dir + tabs.length) % tabs.length];
        const next = target.getAttribute('data-scenario');
        if (next && SCENARIO_META[next]) {
          activeScenario = next;
          renderDemo();
          target.focus();
        }
      }
    });
  }

  function toggleProtection() {
    isProtected = !isProtected;
    renderDemo();
  }

  if (shieldToggle) shieldToggle.addEventListener('click', toggleProtection);
  if (popupToggle) popupToggle.addEventListener('click', toggleProtection);

  renderDemo();

  function isSafeReleaseAssetUrl(url) {
    return typeof url === 'string' && url.startsWith(RELEASE_DOWNLOAD_PREFIX);
  }

  fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then((rel) => {
      if (!rel || typeof rel !== 'object') return;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const chromeZip = assets.find(
        (a) =>
          a &&
          typeof a.name === 'string' &&
          a.name.includes('chromium') &&
          a.name.endsWith('.zip') &&
          isSafeReleaseAssetUrl(a.browser_download_url),
      );
      const firefoxZip = assets.find(
        (a) =>
          a &&
          typeof a.name === 'string' &&
          a.name.includes('firefox') &&
          a.name.endsWith('.zip') &&
          isSafeReleaseAssetUrl(a.browser_download_url),
      );

      const verBadge = document.getElementById('ver-badge');
      const chromeBtn = document.getElementById('btn-chrome');
      const firefoxBtn = document.getElementById('btn-firefox');

      if (verBadge && typeof rel.tag_name === 'string' && /^v\d+\.\d+\.\d+/.test(rel.tag_name)) {
        verBadge.textContent = rel.tag_name;
      }
      if (chromeBtn && chromeZip) {
        chromeBtn.setAttribute('href', chromeZip.browser_download_url);
        chromeBtn.setAttribute('download', chromeZip.name);
      }
      if (firefoxBtn && firefoxZip) {
        firefoxBtn.setAttribute('href', firefoxZip.browser_download_url);
        firefoxBtn.setAttribute('download', firefoxZip.name);
      }
    })
    .catch(() => {
      // Giữ nguyên đường dẫn fallback tới trang Releases mới nhất
    });
})();
