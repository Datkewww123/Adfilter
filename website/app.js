(function () {
  const RELEASE_DOWNLOAD_PREFIX = 'https://github.com/Datkewww123/Adfilter/releases/download/';
  const LATEST_RELEASE_API = 'https://api.github.com/repos/Datkewww123/Adfilter/releases/latest';
  const FALLBACK_RELEASE_URL = 'https://github.com/Datkewww123/Adfilter/releases/latest';

  /* ── 1. Scrolled Header Separation ───────────────────────── */
  const header = document.getElementById('siteHeader');
  if (header) {
    const syncHeader = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 12);
    };
    window.addEventListener('scroll', syncHeader, { passive: true });
    syncHeader();
  }

  /* ── 2. Platform Selector & Live GitHub Releases Lookup ─── */
  const releaseState = {
    version: 'v3.2.2',
    platform: 'chromium',
    chromium: { url: FALLBACK_RELEASE_URL, file: 'adfilter-chromium-v3.2.2.zip' },
    firefox: { url: FALLBACK_RELEASE_URL, file: 'adfilter-firefox-v3.2.2.zip' },
  };

  const platformBtns = Array.from(document.querySelectorAll('[data-platform]'));
  const downloadBtn = document.getElementById('btn-download');

  function renderDownloadCta() {
    if (downloadBtn) {
      const target = releaseState[releaseState.platform];
      downloadBtn.setAttribute('href', target.url);
      if (target.url.startsWith(RELEASE_DOWNLOAD_PREFIX)) {
        downloadBtn.setAttribute('download', target.file);
      } else {
        downloadBtn.removeAttribute('download');
      }
      downloadBtn.textContent =
        releaseState.platform === 'firefox'
          ? `Tải AdFilter ${releaseState.version} cho Firefox`
          : `Tải AdFilter ${releaseState.version} cho Chromium`;
    }

    for (const btn of platformBtns) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-platform') === releaseState.platform ? 'true' : 'false');
    }
  }

  for (const btn of platformBtns) {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-platform');
      if (p === 'chromium' || p === 'firefox') {
        releaseState.platform = p;
        renderDownloadCta();
      }
    });
  }

  renderDownloadCta();

  /* ── 3. Interactive Filter Curtain Workbench ─────────────── */
  const SCENARIOS = {
    youtube: {
      url: 'youtube.com/watch?v=dQw4w9WgXcQ',
      domain: 'youtube.com',
      protectedSummary: 'Đang bảo vệ luồng phát, chuyển video mới nhanh dưới 1 giây.',
      exposedSummary: 'Đang tắt bộ lọc trên youtube.com. Quảng cáo đầu video sẽ hiện.',
      blockedLabel: 'Đang chặn 2 lớp quảng cáo',
      exposedLabel: 'Đang lộ 2 lớp quảng cáo',
    },
    movie: {
      url: 'phim-demo.example/xem-phim/tap-1',
      domain: 'phim-demo.example',
      protectedSummary: 'Đã chặn video VAST, lớp phủ click và banner cố định mép dưới.',
      exposedSummary: 'Đang tắt bộ lọc. Bấm Play có thể bật tab quảng cáo ngoài ý muốn.',
      blockedLabel: 'Đang chặn 3 bẫy quảng cáo',
      exposedLabel: 'Đang lộ 3 bẫy quảng cáo',
    },
    manga: {
      url: 'truyen-demo.example/doc-truyen/chuong-42',
      domain: 'truyen-demo.example',
      protectedSummary: 'Đã gỡ hộp thoại bắt tắt trình chặn và giữ nguyên chuột phải.',
      exposedSummary: 'Đang tắt bộ lọc. Hộp thoại che trang có thể khóa cuộn.',
      blockedLabel: 'Đang gỡ 2 khung che đọc',
      exposedLabel: 'Đang lộ 2 khung che đọc',
    },
  };

  const workbench = document.getElementById('workbench');
  const curtainViewport = document.getElementById('curtainViewport');
  const curtainSlider = document.getElementById('curtainSlider');
  const curtainHandle = document.getElementById('curtainHandle');
  const curtainPct = document.getElementById('curtainPct');
  const workbenchUrl = document.getElementById('workbenchUrl');
  const workbenchStatus = document.getElementById('workbenchStatus');
  const miniPopupState = document.getElementById('miniPopupState');
  const miniPopupDomain = document.getElementById('miniPopupDomain');
  const miniDomainState = document.getElementById('miniDomainState');
  const miniPopupToggle = document.getElementById('miniPopupToggle');
  const miniPopupSummary = document.getElementById('miniPopupSummary');
  const scenarioTabs = Array.from(document.querySelectorAll('[data-scenario]'));
  const allScenes = Array.from(document.querySelectorAll('.scene'));

  let activeScenario = 'youtube';
  let splitPct = 52;

  function renderWorkbench() {
    if (!workbench) return;
    const meta = SCENARIOS[activeScenario] || SCENARIOS.youtube;
    const isExposed = splitPct < 10;

    workbench.style.setProperty('--split', `${splitPct}%`);
    workbench.setAttribute('data-state', isExposed ? 'exposed' : 'protected');

    if (curtainSlider && Number(curtainSlider.value) !== splitPct) {
      curtainSlider.value = String(splitPct);
    }
    if (curtainPct) {
      curtainPct.textContent = `${splitPct}%`;
    }
    if (workbenchUrl) {
      workbenchUrl.textContent = meta.url;
    }
    if (workbenchStatus) {
      workbenchStatus.textContent = isExposed ? meta.exposedLabel : meta.blockedLabel;
    }
    if (miniPopupState) {
      miniPopupState.textContent = isExposed ? 'Đã tạm dừng' : 'Đang bảo vệ';
    }
    if (miniPopupDomain) {
      miniPopupDomain.textContent = meta.domain;
    }
    if (miniDomainState) {
      miniDomainState.textContent = isExposed ? 'Tạm dừng' : 'Đang lọc';
    }
    if (miniPopupToggle) {
      miniPopupToggle.textContent = isExposed ? 'Bật lại' : 'Tạm dừng';
    }
    if (miniPopupSummary) {
      miniPopupSummary.textContent = isExposed ? meta.exposedSummary : meta.protectedSummary;
    }

    for (const tab of scenarioTabs) {
      const selected = tab.getAttribute('data-scenario') === activeScenario;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected ? '0' : '-1');
    }

    for (const scene of allScenes) {
      const match = scene.getAttribute('data-scene') === activeScenario;
      scene.classList.toggle('is-active', match);
    }
  }

  for (const tab of scenarioTabs) {
    tab.addEventListener('click', () => {
      const next = tab.getAttribute('data-scenario');
      if (next && SCENARIOS[next]) {
        activeScenario = next;
        renderWorkbench();
      }
    });

    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const idx = scenarioTabs.indexOf(tab);
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const target = scenarioTabs[(idx + dir + scenarioTabs.length) % scenarioTabs.length];
        const next = target.getAttribute('data-scenario');
        if (next && SCENARIOS[next]) {
          activeScenario = next;
          renderWorkbench();
          target.focus();
        }
      }
    });
  }

  if (curtainSlider) {
    curtainSlider.addEventListener('input', () => {
      splitPct = Math.max(0, Math.min(100, Number(curtainSlider.value) || 0));
      renderWorkbench();
    });
  }

  if (miniPopupToggle) {
    miniPopupToggle.addEventListener('click', () => {
      splitPct = splitPct < 10 ? 100 : 0;
      renderWorkbench();
    });
  }

  if (curtainHandle && curtainViewport) {
    let dragging = false;
    const updateFromClientX = (clientX) => {
      const rect = curtainViewport.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = ((clientX - rect.left) / rect.width) * 100;
      splitPct = Math.round(Math.max(0, Math.min(100, ratio)));
      renderWorkbench();
    };

    curtainHandle.addEventListener('pointerdown', (e) => {
      dragging = true;
      curtainHandle.setPointerCapture?.(e.pointerId);
      updateFromClientX(e.clientX);
    });
    curtainHandle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      updateFromClientX(e.clientX);
    });
    const endDrag = () => {
      dragging = false;
    };
    curtainHandle.addEventListener('pointerup', endDrag);
    curtainHandle.addEventListener('pointercancel', endDrag);
  }

  renderWorkbench();

  /* ── 4. Band 2: Layer Architecture Inspector ─────────────── */
  const layerTabs = Array.from(document.querySelectorAll('[data-layer]'));
  const layerPanels = Array.from(document.querySelectorAll('[data-layer-panel]'));
  const pipelineDiagram = document.getElementById('pipelineDiagram');

  function activateLayer(layerId) {
    if (pipelineDiagram) {
      pipelineDiagram.setAttribute('data-active-layer', layerId);
    }
    for (const tab of layerTabs) {
      const selected = tab.getAttribute('data-layer') === layerId;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected ? '0' : '-1');
    }
    for (const panel of layerPanels) {
      const match = panel.getAttribute('data-layer-panel') === layerId;
      panel.classList.toggle('is-active', match);
      panel.hidden = !match;
    }
  }

  for (const tab of layerTabs) {
    tab.addEventListener('click', () => {
      const id = tab.getAttribute('data-layer');
      if (id) activateLayer(id);
    });

    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const idx = layerTabs.indexOf(tab);
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const target = layerTabs[(idx + dir + layerTabs.length) % layerTabs.length];
        const id = target.getAttribute('data-layer');
        if (id) {
          activateLayer(id);
          target.focus();
        }
      }
    });
  }

  /* ── 5. Band 3: Interactive Browser Install Switcher ─────── */
  const BROWSER_GUIDES = {
    chrome: {
      url: 'chrome://extensions',
      zipPrefix: 'adfilter-chromium',
      step2Title: 'Giải nén vào thư mục cố định',
      step2Body: 'Giải nén file zip vào thư mục bạn không xóa (ví dụ D:\\AdFilter\\) sao cho thấy file manifest.json bên trong.',
      step3Title: 'Bật Developer mode trên Chrome',
      step3Body: 'Dán địa chỉ chrome://extensions vào thanh địa chỉ, sau đó bật công tắc Developer mode ở góc trên bên phải.',
      step4Title: 'Nạp tiện ích và tải lại tab',
      step4Body: 'Bấm Load unpacked, chọn thư mục đã giải nén, ghim biểu tượng AdFilter rồi nhấn F5 ở các tab đang mở.',
    },
    coccoc: {
      url: 'coccoc://extensions',
      zipPrefix: 'adfilter-chromium',
      step2Title: 'Giải nén vào thư mục cố định',
      step2Body: 'Giải nén file zip vào thư mục riêng cố định sao cho thấy file manifest.json nằm ngay cấp đầu.',
      step3Title: 'Bật chế độ nhà phát triển',
      step3Body: 'Mở coccoc://extensions trên thanh địa chỉ, bật công tắc Chế độ dành cho nhà phát triển ở góc phải.',
      step4Title: 'Nạp thư mục và ghim biểu tượng',
      step4Body: 'Bấm Tải tiện ích đã giải nén, chọn thư mục AdFilter, ghim ra thanh công cụ và nhấn F5 các tab đang mở.',
    },
    edge: {
      url: 'edge://extensions',
      zipPrefix: 'adfilter-chromium',
      step2Title: 'Giải nén vào thư mục cố định',
      step2Body: 'Giải nén file zip vào thư mục bạn giữ lâu dài sao cho thấy file manifest.json nằm trực tiếp bên trong.',
      step3Title: 'Bật Developer mode trên Edge',
      step3Body: 'Mở edge://extensions, sau đó bật công tắc Developer mode ở thanh menu bên trái của trang quản lý.',
      step4Title: 'Nạp tiện ích và tải lại tab',
      step4Body: 'Bấm Load unpacked, chọn thư mục AdFilter, ghim lên thanh công cụ và nhấn F5 tại các tab đang mở.',
    },
    brave: {
      url: 'brave://extensions',
      zipPrefix: 'adfilter-chromium',
      step2Title: 'Giải nén vào thư mục cố định',
      step2Body: 'Giải nén file zip vào thư mục cố định. Nếu dùng AdFilter trên YouTube, nên tắt Brave Shields riêng cho trang đó.',
      step3Title: 'Bật Developer mode trên Brave',
      step3Body: 'Mở brave://extensions trên thanh địa chỉ và bật công tắc Developer mode ở góc trên bên phải.',
      step4Title: 'Nạp thư mục và ghim biểu tượng',
      step4Body: 'Bấm Load unpacked, chọn thư mục đã giải nén, ghim biểu tượng AdFilter rồi nhấn F5 các tab đang mở.',
    },
    firefox: {
      url: 'about:debugging#/runtime/this-firefox',
      zipPrefix: 'adfilter-firefox',
      step2Title: 'Giữ nguyên file zip',
      step2Body: 'Với Firefox bạn không cần giải nén. Chỉ cần lưu file adfilter-firefox-v*.zip ở nơi dễ tìm trên máy.',
      step3Title: 'Mở trang Debugging Firefox',
      step3Body: 'Dán địa chỉ about:debugging#/runtime/this-firefox vào thanh địa chỉ để mở trình nạp add-on cục bộ.',
      step4Title: 'Chọn file zip trực tiếp',
      step4Body: 'Bấm Load Temporary Add-on rồi chọn thẳng file adfilter-firefox-v*.zip. Xem hướng dẫn bên dưới để cài cố định.',
    },
  };

  const browserTabs = Array.from(document.querySelectorAll('[data-browser]'));
  const installUrlCode = document.getElementById('installUrlCode');
  const copyUrlBtn = document.getElementById('copyUrlBtn');
  const step1Body = document.getElementById('installStep1Body');
  const step2Title = document.getElementById('installStep2Title');
  const step2Body = document.getElementById('installStep2Body');
  const step3Title = document.getElementById('installStep3Title');
  const step3Body = document.getElementById('installStep3Body');
  const step4Title = document.getElementById('installStep4Title');
  const step4Body = document.getElementById('installStep4Body');

  let activeBrowser = 'chrome';
  let copyTimer = null;

  function renderInstallGuide() {
    const info = BROWSER_GUIDES[activeBrowser] || BROWSER_GUIDES.chrome;
    const zipName = `${info.zipPrefix}-${releaseState.version}.zip`;

    if (installUrlCode) installUrlCode.textContent = info.url;
    if (step1Body) {
      step1Body.textContent = `Chọn đúng phiên bản ở đầu trang để tải về file ${zipName}. Không dùng nút tải mã nguồn thô trên GitHub.`;
    }
    if (step2Title) step2Title.textContent = info.step2Title;
    if (step2Body) step2Body.textContent = info.step2Body;
    if (step3Title) step3Title.textContent = info.step3Title;
    if (step3Body) step3Body.textContent = info.step3Body;
    if (step4Title) step4Title.textContent = info.step4Title;
    if (step4Body) step4Body.textContent = info.step4Body;

    for (const tab of browserTabs) {
      tab.setAttribute('aria-selected', tab.getAttribute('data-browser') === activeBrowser ? 'true' : 'false');
    }
  }

  for (const tab of browserTabs) {
    tab.addEventListener('click', () => {
      const next = tab.getAttribute('data-browser');
      if (next && BROWSER_GUIDES[next]) {
        activeBrowser = next;
        renderInstallGuide();
      }
    });
  }

  if (copyUrlBtn) {
    copyUrlBtn.addEventListener('click', () => {
      const info = BROWSER_GUIDES[activeBrowser] || BROWSER_GUIDES.chrome;
      const done = () => {
        copyUrlBtn.textContent = 'Đã sao chép';
        if (copyTimer) window.clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => {
          copyUrlBtn.textContent = 'Sao chép địa chỉ';
        }, 1800);
      };

      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(info.url).then(done).catch(done);
      } else {
        done();
      }
    });
  }

  renderInstallGuide();

  /* ── 6. Fetch Latest GitHub Release Assets Safely ────────── */
  function isSafeReleaseAssetUrl(url) {
    return typeof url === 'string' && url.startsWith(RELEASE_DOWNLOAD_PREFIX);
  }

  if (downloadBtn || step1Body) {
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

        if (typeof rel.tag_name === 'string' && /^v\d+\.\d+\.\d+/.test(rel.tag_name)) {
          releaseState.version = rel.tag_name;
        }
        if (chromeZip) {
          releaseState.chromium = { url: chromeZip.browser_download_url, file: chromeZip.name };
        }
        if (firefoxZip) {
          releaseState.firefox = { url: firefoxZip.browser_download_url, file: firefoxZip.name };
        }

        renderDownloadCta();
        renderInstallGuide();
      })
      .catch(() => {
        // Giữ nguyên URL fallback tới trang Releases mới nhất
      });
  }
})();
