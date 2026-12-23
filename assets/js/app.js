/* ==========================================================================
   منطق سایت — نیازی به ویرایش این فایل نیست
   ========================================================================== */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const cfg = window.SITE_CONFIG || {};
  const PRODUCTS = window.PRODUCTS || [];
  const CATEGORIES = window.CATEGORIES || [];
  const BRANDS = window.BRANDS || [];

  const fa = n => Number(n).toLocaleString('fa-IR');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function normalizeDigits(v) {
    return String(v == null ? '' : v)
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }
  /* یکسان‌سازی متن فارسی/عربی و ارقام برای جستجو (هم‌راستا با foldFa در Worker) */
  function foldFa(v) {
    return normalizeDigits(v)
      .toLowerCase()
      .replace(/\u064A/g, '\u06CC')
      .replace(/\u0649/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      .replace(/\u0629/g, '\u0647')
      .replace(/[\u0623\u0625\u0622]/g, '\u0627')
      .replace(/[\u0640\u200C\u200D\u200E\u200F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const ILL = {
    adapters: 'assets/img/ill/adapter.svg',
    poe: 'assets/img/ill/poe.svg',
    'poe-switches': 'assets/img/ill/poe-switches.svg',
    switches: 'assets/img/ill/switch.svg',
    cables: 'assets/img/ill/cables.svg',
    modems: 'assets/img/ill/modem.svg',
    routers: 'assets/img/ill/routers.svg',
    antennas: 'assets/img/ill/antenna.svg',
    cameras: 'assets/img/ill/camera-bullet.svg',
    nvr: 'assets/img/ill/nvr.svg'
  };
  const icon = (name) => {
    const map = {
      search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
      copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
      check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
      info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
      phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2z"/></svg>',
      arrow: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>'
    };
    return map[name] || '';
  };

  /* ---------------- Toast ---------------- */
  let toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  /* ---------------- Helpers ---------------- */
  function copyLegacy(text) {
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.focus(); ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => copyLegacy(text));
    }
    return copyLegacy(text);
  }

  function imgFor(p) { return p.img || ILL[p.cat] || ILL.adapters; }
  function fallbackFor(p) { return ILL[p.cat] || ILL.adapters; }
  function catTitle(id) { const c = CATEGORIES.find(x => x.id === id); return c ? c.title : ''; }

  function messengerList() {
    const m = cfg.messengers || {};
    return Object.keys(m).map(function (key) {
      const v = m[key] || {};
      const uname = (v.username || '').trim();
      return {
        key: key, label: v.label || key, color: v.color || '#0aa6a6',
        enabled: !!uname,
        href: uname ? String(v.url || '#').replace('{u}', encodeURIComponent(uname)) : '#'
      };
    });
  }

  function bindMessengerButtons(container) {
    if (!container) return;
    let html = '<a class="msg-btn primary" href="tel:' + esc(cfg.phone || '') + '"><span class="dot" style="--c:#fff"></span>تماس تلفنی</a>';
    messengerList().forEach(function (m) {
      if (m.enabled) {
        html += '<a class="msg-btn" style="--c:' + esc(m.color) + '" href="' + esc(m.href) + '" target="_blank" rel="noopener"><span class="dot"></span>' + esc(m.label) + '</a>';
      } else {
        html += '<span class="msg-btn disabled" style="--c:' + esc(m.color) + '" title="به‌زودی فعال می‌شود"><span class="dot"></span>' + esc(m.label) + '</span>';
      }
    });
    container.innerHTML = html;
  }

  /* ---------------- Header / Footer ---------------- */
  function initChrome() {
    $$('[data-site-name]').forEach(el => { el.textContent = cfg.name || ''; });
    $$('[data-phone-link]').forEach(el => { el.setAttribute('href', 'tel:' + (cfg.phone || '')); });
    $$('[data-phone-text]').forEach(el => { el.textContent = cfg.phoneDisplay || cfg.phone || ''; });
    $$('[data-address]').forEach(el => { el.textContent = cfg.address || ''; });
    $$('[data-hours]').forEach(el => { el.textContent = cfg.hours || ''; });
    $$('[data-year]').forEach(el => { el.textContent = fa(new Date().getFullYear()); });
    $$('[data-total-products]').forEach(el => { el.textContent = fa(PRODUCTS.length); });

    const page = document.body.getAttribute('data-page');
    $$('.nav a[data-nav]').forEach(a => { a.classList.toggle('active', a.getAttribute('data-nav') === page); });

    const btn = $('#menuBtn'), nav = $('#mainNav');
    if (btn && nav) {
      const setMenu = function (open) {
        nav.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('aria-label', open ? 'بستن منو' : 'باز و بسته کردن منو');
      };
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        setMenu(!nav.classList.contains('open'));
      });
      nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') setMenu(false); });
      document.addEventListener('click', function (e) {
        if (nav.classList.contains('open') && !nav.contains(e.target) && !btn.contains(e.target)) setMenu(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); btn.focus(); }
      });
      window.addEventListener('resize', function () {
        if (window.innerWidth > 960 && nav.classList.contains('open')) setMenu(false);
      });
    }
  }

  /* ---------------- Product card ---------------- */
  function priceNodeHtml(p) {
    const idAttr = ' data-price-for="' + esc(p.id) + '"';
    return p.price
      ? '<div class="price"' + idAttr + '><span class="price-label">قیمت</span><strong>' + fa(p.price) + ' <span class="unit">تومان</span></strong></div>'
      : '<div class="price-ask"' + idAttr + '><span class="price-label">قیمت</span><strong>استعلام قیمت</strong></div>';
  }

  function updateCardPrices() {
    $$('[data-price-for]').forEach(function (el) {
      const id = el.getAttribute('data-price-for');
      const p = PRODUCTS.find(function (x) { return x.id === id; });
      if (p) el.outerHTML = priceNodeHtml(p);
    });
  }

  function card(p) {
    const href = 'product.html?id=' + encodeURIComponent(p.id);
    const chips = (p.specs || []).slice(0, 2).map(s => '<span class="spec-chip">' + esc(s[1]) + '</span>').join('');
    const badge = p.badge ? '<span class="badge ' + esc(p.badgeClass || '') + '">' + esc(p.badge) + '</span>' : '';
    const priceHtml = priceNodeHtml(p);
    return '<article class="card">' +
      '<a class="card-media" href="' + href + '" aria-label="' + esc(p.name) + '">' + badge +
        '<img src="' + esc(imgFor(p)) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + fallbackFor(p) + '\'">' +
      '</a>' +
      '<div class="card-body">' +
        '<span class="brand-tag">' + esc(p.brand) + '</span>' +
        '<a class="card-title" href="' + href + '">' + esc(p.name) + '</a>' +
        '<div class="card-model"><span class="ltr">' + esc(p.model) + '</span></div>' +
        '<div class="card-specs">' + chips + '</div>' +
        '<div class="card-foot">' + priceHtml +
          '<a class="btn btn-dark btn-sm" href="' + href + '">مشاهده و سفارش</a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* ---------------- Home ---------------- */
  function initHome() {
    const catGrid = $('#catGrid');
    if (catGrid) {
      catGrid.innerHTML = CATEGORIES.map(function (c) {
        const count = PRODUCTS.filter(p => p.cat === c.id).length;
        return '<a class="cat-card" href="shop.html?cat=' + encodeURIComponent(c.id) + '">' +
          '<span class="cat-icon"><img src="' + c.icon + '" alt="' + esc(c.title) + '" loading="lazy"></span>' +
          '<span class="cat-name">' + esc(c.title) + '</span>' +
          '<span class="cat-count">' + fa(count) + ' محصول</span>' +
        '</a>';
      }).join('');
    }
    const feat = $('#featuredGrid');
    if (feat) {
      const items = PRODUCTS.filter(p => p.featured).slice(0, 8);
      feat.innerHTML = items.map(card).join('');
    }
    $$('[data-rail-section]').forEach(initRail);
  }

  /* ---------------- Home product rails (horizontal strips) ---------------- */
  /* ترتیب نمایش آنتن‌ها در نوار صفحه اصلی: LHG ← SQ (SXTsq) ← QRT ← SXT ← سایر آنتن‌ها */
  function antennaRailRank(p) {
    const txt = [p.id, p.name, p.model].join(' ');
    if (/lhg/i.test(txt)) return 0;
    if (/sxtsq|\bsq\b/i.test(txt)) return 1;
    if (/\bqrt\b/i.test(txt)) return 2;
    if (/\bsxt\b/i.test(txt)) return 3;
    return 4;
  }

  function initRail(section) {
    const track = $('.rail-track', section);
    if (!track) return;
    const cat = section.getAttribute('data-rail-section');
    let items = PRODUCTS.filter(p => p.cat === cat);
    if (cat === 'antennas') {
      items = items.slice().sort((a, b) => antennaRailRank(a) - antennaRailRank(b));
    }
    track.innerHTML = items.map(card).join('');

    const countEl = $('[data-rail-count]', section);
    if (countEl) countEl.textContent = fa(items.length);

    const prevBtn = $('[data-rail-prev]', section);
    const nextBtn = $('[data-rail-next]', section);
    const rtl = getComputedStyle(track).direction === 'rtl';
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function maxScroll() { return Math.max(0, track.scrollWidth - track.clientWidth); }
    function position() { return Math.abs(track.scrollLeft); }
    function sync() {
      const max = maxScroll();
      const pos = position();
      const hasOverflow = max > 2;
      if (prevBtn) {
        prevBtn.hidden = !hasOverflow;
        prevBtn.disabled = pos <= 2;
      }
      if (nextBtn) {
        nextBtn.hidden = !hasOverflow;
        nextBtn.disabled = pos >= max - 2;
      }
    }
    function go(next) {
      const amount = Math.max(track.clientWidth * 0.8, 260);
      track.scrollBy({ left: amount * (next ? 1 : -1) * (rtl ? -1 : 1), behavior: reduceMotion ? 'auto' : 'smooth' });
    }
    if (prevBtn) prevBtn.addEventListener('click', function () { go(false); });
    if (nextBtn) nextBtn.addEventListener('click', function () { go(true); });

    let rafId = 0;
    track.addEventListener('scroll', function () {
      if (rafId) return;
      rafId = requestAnimationFrame(function () { rafId = 0; sync(); });
    }, { passive: true });
    window.addEventListener('resize', sync);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync).catch(function () {});
    sync();
  }

  /* ---------------- Shop ---------------- */
  function initShop() {
    const grid = $('#productGrid');
    if (!grid) return;
    const params = new URLSearchParams(location.search);
    const state = {
      cat: params.get('cat') || 'all',
      brand: params.get('brand') || 'all',
      q: params.get('q') || '',
      sort: 'default'
    };

    const catChips = $('#catChips');
    const brandChips = $('#brandChips');
    const searchInput = $('#searchInput');
    const sortSelect = $('#sortSelect');
    const countEl = $('#resultsCount');

    if (CATEGORIES.find(c => c.id === state.cat) == null) state.cat = 'all';
    const usedBrands = BRANDS.filter(b => PRODUCTS.some(p => p.brand === b));
    PRODUCTS.forEach(p => { if (usedBrands.indexOf(p.brand) === -1) usedBrands.push(p.brand); });
    if (state.brand !== 'all' && usedBrands.indexOf(state.brand) === -1) state.brand = 'all';

    function chip(label, value, active) {
      return '<button type="button" class="chip-btn' + (active ? ' active' : '') + '" data-value="' + esc(value) + '">' + esc(label) + '</button>';
    }

    function drawChips() {
      catChips.innerHTML = chip('همه', 'all', state.cat === 'all') + CATEGORIES.map(c => chip(c.title, c.id, state.cat === c.id)).join('');
      brandChips.innerHTML = chip('همه', 'all', state.brand === 'all') + usedBrands.map(b => chip(b, b, state.brand === b)).join('');
    }

    function syncUrl() {
      const u = new URLSearchParams();
      if (state.cat !== 'all') u.set('cat', state.cat);
      if (state.brand !== 'all') u.set('brand', state.brand);
      if (state.q.trim()) u.set('q', state.q.trim());
      const qs = u.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    }

    function render() {
      const q = foldFa(state.q);
      let list = PRODUCTS.filter(function (p) {
        if (state.cat !== 'all' && p.cat !== state.cat) return false;
        if (state.brand !== 'all' && p.brand !== state.brand) return false;
        if (!q) return true;
        const hay = foldFa([p.name, p.model, p.brand, p.desc, catTitle(p.cat)].concat((p.specs || []).map(s => s[0] + ' ' + s[1])).join(' '));
        return q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
      });
      if (state.sort === 'name') list = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'fa'));
      else if (state.sort === 'brand') list = list.slice().sort((a, b) => (a.brand + a.name).localeCompare(b.brand + b.name, 'fa'));
      else list = list.slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));

      grid.innerHTML = list.length
        ? list.map(card).join('')
        : '<div class="empty-state"><strong>محصولی با این مشخصات پیدا نشد</strong>فیلترها را تغییر دهید یا عبارت دیگری جستجو کنید.<br><button type="button" class="btn btn-outline btn-sm" id="clearFilters" style="margin-top:14px">حذف همه فیلترها</button></div>';

      if (countEl) countEl.innerHTML = '<strong>' + fa(list.length) + '</strong> محصول از ' + fa(PRODUCTS.length) + ' محصول';
      drawChips();
      syncUrl();
      const clearBtn = $('#clearFilters');
      if (clearBtn) clearBtn.addEventListener('click', function () {
        state.cat = 'all'; state.brand = 'all'; state.q = ''; state.sort = 'default';
        searchInput.value = ''; sortSelect.value = 'default'; render();
      });
    }

    catChips.addEventListener('click', function (e) {
      const b = e.target.closest('[data-value]'); if (!b) return;
      state.cat = b.getAttribute('data-value'); render();
    });
    brandChips.addEventListener('click', function (e) {
      const b = e.target.closest('[data-value]'); if (!b) return;
      state.brand = b.getAttribute('data-value'); render();
    });
    searchInput.value = state.q;
    searchInput.addEventListener('input', function () { state.q = searchInput.value; render(); });
    sortSelect.addEventListener('change', function () { state.sort = sortSelect.value; render(); });

    render();
  }

  /* ---------------- Product detail ---------------- */
  function initProduct() {
    const root = $('#pdRoot');
    if (!root) return;
    const id = new URLSearchParams(location.search).get('id');
    const p = PRODUCTS.find(x => x.id === id);

    if (!p) {
      root.innerHTML = '<div class="empty-state" style="margin-top:26px"><strong>محصول مورد نظر پیدا نشد</strong>ممکن است لینک اشتباه باشد یا محصول از لیست حذف شده باشد.<br><a class="btn btn-primary btn-sm" href="shop.html" style="margin-top:16px">مشاهده همه محصولات</a></div>';
      return;
    }

    document.title = p.name + ' | ' + (cfg.name || '');
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', (p.desc || '').slice(0, 150));

    const crumbCat = catTitle(p.cat);
    const badge = p.badge ? '<span class="badge ' + esc(p.badgeClass || '') + '">' + esc(p.badge) + '</span>' : '';
    const chips = (p.specs || []).map(s => '<span class="spec-chip">' + esc(s[1]) + '</span>').join('');
    const specRows = (p.specs || []).map(s => '<tr><td>' + esc(s[0]) + '</td><td>' + esc(s[1]) + '</td></tr>').join('');
    const feats = (p.features || []).map(f => '<li>' + icon('check') + '<span>' + esc(f) + '</span></li>').join('');
    const productPriceHtml = function () {
      return p.price
        ? '<span class="buy-price">' + fa(p.price) + ' <span class="unit">تومان</span></span>'
        : '<span class="buy-price ask">استعلام قیمت</span>';
    };

    root.innerHTML =
      '<div class="crumbs">' +
        '<a href="index.html">خانه</a><span class="sep">/</span>' +
        '<a href="shop.html">محصولات</a><span class="sep">/</span>' +
        '<a href="shop.html?cat=' + encodeURIComponent(p.cat) + '">' + esc(crumbCat) + '</a><span class="sep">/</span>' +
        '<span>' + esc(p.name) + '</span>' +
      '</div>' +
      '<div class="pd-grid">' +
        '<div class="pd-media">' + badge +
          '<img src="' + esc(imgFor(p)) + '" alt="' + esc(p.name) + '" onerror="this.onerror=null;this.src=\'' + fallbackFor(p) + '\'">' +
        '</div>' +
        '<div class="pd-info">' +
          '<div class="pd-brand-row"><span class="brand-tag">' + esc(p.brand) + '</span><span class="spec-chip">' + esc(crumbCat) + '</span></div>' +
          '<h1 class="pd-title">' + esc(p.name) + '</h1>' +
          '<div class="pd-model">مدل: <span class="ltr">' + esc(p.model) + '</span></div>' +
          '<p class="pd-desc">' + esc(p.desc) + '</p>' +
          '<div class="pd-chips">' + chips + '</div>' +
          '<div class="buy-box">' +
            '<div class="buy-top">' +
              '<div class="buy-price-wrap"><span class="buy-price-label">' + (p.price ? 'قیمت' : 'قیمت و موجودی') + '</span>' + productPriceHtml() + '</div>' +
              '<div class="qty">' +
                '<button type="button" data-qty="1" aria-label="افزایش تعداد">+</button>' +
                '<input id="qtyInput" type="number" min="1" max="999" value="1" inputmode="numeric" aria-label="تعداد">' +
                '<button type="button" data-qty="-1" aria-label="کاهش تعداد">−</button>' +
              '</div>' +
            '</div>' +
            '<div class="order-block">' +
              '<div class="order-block-head"><span>متن سفارش / استعلام</span>' +
                '<button type="button" class="copy-btn" id="copyOrder">' + icon('copy') + 'کپی متن</button>' +
              '</div>' +
              '<div class="order-text" id="orderText"></div>' +
            '</div>' +
            '<div class="msg-title">ارسال سفارش از طریق:</div>' +
            '<div class="msg-grid" id="msgGrid"></div>' +
            '<div class="buy-note">' + icon('info') + '<span>متن سفارش را کپی کنید، سپس یکی از پیام‌رسان‌ها را باز کرده و متن را برای ما ارسال کنید. سفارش تلفنی هم پذیرفته می‌شود.</span></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pd-sub">' +
        '<div class="pd-block"><h2>مشخصات فنی</h2><table class="spec-table">' + specRows + '</table></div>' +
        '<div class="pd-block"><h2>ویژگی‌ها</h2><ul class="feature-list">' + feats + '</ul></div>' +
      '</div>' +
      '<div id="relatedWrap" style="margin-top:52px"></div>';

    const qtyInput = $('#qtyInput');
    const orderText = $('#orderText');

    function currentQty() {
      let n = parseInt(qtyInput.value, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > 999) n = 999;
      return n;
    }
    function buildOrderText() {
      const qty = currentQty();
      if (p.price) {
        return 'سلام، از سایت ' + (cfg.name || '') + ' قصد خرید این محصول را دارم:\n\n' +
          '• محصول: ' + p.name + '\n' +
          '• مدل: ' + p.model + '\n' +
          '• تعداد: ' + fa(qty) + ' عدد\n' +
          '• قیمت سایت: ' + fa(p.price) + ' تومان\n\n' +
          'لطفاً موجودی و شرایط ارسال را اعلام کنید.';
      }
      return 'سلام، از سایت ' + (cfg.name || '') + ' برای این محصول استعلام قیمت دارم:\n\n' +
        '• محصول: ' + p.name + '\n' +
        '• مدل: ' + p.model + '\n' +
        '• تعداد: ' + fa(qty) + ' عدد\n\n' +
        'لطفاً قیمت و موجودی را اعلام کنید.';
    }
    function refreshOrder() {
      qtyInput.value = currentQty();
      orderText.textContent = buildOrderText();
    }
    function updateProductPriceUI() {
      const wrap = $('.buy-price-wrap', root);
      if (wrap) {
        wrap.innerHTML = '<span class="buy-price-label">' + (p.price ? 'قیمت' : 'قیمت و موجودی') + '</span>' + productPriceHtml();
      }
      refreshOrder();
    }
    refreshOrder();
    window.addEventListener('mh:prices', updateProductPriceUI);

    $$('[data-qty]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        qtyInput.value = Math.min(999, Math.max(1, currentQty() + parseInt(b.getAttribute('data-qty'), 10)));
        refreshOrder();
      });
    });
    qtyInput.addEventListener('input', refreshOrder);
    qtyInput.addEventListener('blur', refreshOrder);

    $('#copyOrder').addEventListener('click', function () {
      copyText(buildOrderText()).then(function () { toast('متن سفارش کپی شد'); })
        .catch(function () { toast('کپی نشد؛ متن را دستی انتخاب و کپی کنید'); });
    });

    bindMessengerButtons($('#msgGrid'));

    const related = PRODUCTS.filter(x => x.cat === p.cat && x.id !== p.id).slice(0, 4);
    if (related.length) {
      $('#relatedWrap').innerHTML =
        '<div class="section-head" style="margin-bottom:22px"><div><div class="section-kicker">پیشنهاد ما</div>' +
        '<h2 class="section-title" style="margin-bottom:0">محصولات مرتبط</h2></div>' +
        '<a class="btn btn-outline btn-sm" href="shop.html?cat=' + encodeURIComponent(p.cat) + '">مشاهده همه ' + esc(crumbCat) + '</a></div>' +
        '<div class="product-grid">' + related.map(card).join('') + '</div>';
    }
  }

  /* ---------------- Contact page ---------------- */
  function initContact() {
    const cards = $('#msgCards');
    if (cards) {
      cards.innerHTML = messengerList().map(function (m) {
        const sub = m.enabled ? 'ارسال پیام' : 'به‌زودی فعال می‌شود';
        const tag = m.enabled ? 'a' : 'div';
        const attrs = m.enabled ? ' href="' + esc(m.href) + '" target="_blank" rel="noopener"' : '';
        return '<' + tag + ' class="msg-card' + (m.enabled ? '' : ' disabled') + '" style="--c:' + esc(m.color) + '"' + attrs + '>' +
          '<span class="dot"></span><span><strong>' + esc(m.label) + '</strong><span>' + sub + '</span></span></' + tag + '>';
      }).join('');
    }

    const form = $('#quickForm');
    if (!form) return;
    const nameEl = $('#cfName'), phoneEl = $('#cfPhone'), msgEl = $('#cfMsg'), prev = $('#cfPreview'), copyBtn = $('#cfCopy');

    function build() {
      const name = nameEl.value.trim() || '—';
      const phone = phoneEl.value.trim() || '—';
      const msg = msgEl.value.trim();
      if (!msg) { prev.textContent = 'پیام شما اینجا نمایش داده می‌شود تا بتوانید آن را کپی و در پیام‌رسان ارسال کنید.'; return ''; }
      const text = 'سلام، از سایت ' + (cfg.name || '') + ' پیام دارم:\n\n' +
        '• نام: ' + name + '\n' +
        '• شماره تماس: ' + phone + '\n\n' +
        '• پیام: ' + msg;
      prev.textContent = text;
      return text;
    }
    [nameEl, phoneEl, msgEl].forEach(el => el.addEventListener('input', build));
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    copyBtn.addEventListener('click', function () {
      const text = build();
      if (!text) { toast('اول پیام خود را بنویسید'); msgEl.focus(); return; }
      copyText(text).then(function () { toast('متن پیام کپی شد؛ در پیام‌رسان برای ما ارسال کنید'); })
        .catch(function () { toast('کپی نشد؛ متن را دستی کپی کنید'); });
    });
    build();
  }

  /* ---------------- Page transition (soft fade between pages) ---------------- */
  function initPageTransition() {
    const root = document.documentElement;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;

    /* When the browser restores the page from bfcache (back/forward), make sure it isn't left faded out */
    window.addEventListener('pageshow', function () {
      root.classList.remove('is-leaving');
    });

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!link) return;
      if (link.target && link.target !== '_self') return;
      if (link.hasAttribute('download')) return;

      const raw = link.getAttribute('href');
      if (!raw || raw.charAt(0) === '#') return;

      let url;
      try { url = new URL(link.href, location.href); } catch (err) { return; }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      if (url.origin !== location.origin) return;

      e.preventDefault();
      if (root.classList.contains('is-leaving')) return;

      root.classList.add('is-leaving');
      setTimeout(function () { location.href = url.href; }, 190);
    });
  }

  /* ---------------- Boot ---------------- */
  document.addEventListener('DOMContentLoaded', function () {
    var ready = (window.MH_PRICES_READY && typeof window.MH_PRICES_READY.then === 'function')
      ? window.MH_PRICES_READY : Promise.resolve();
    ready.catch(function () {}).then(function () {
      initChrome();
      initHome();
      initShop();
      initProduct();
      initContact();
      initPageTransition();
      window.addEventListener('mh:prices', updateCardPrices);
    });
  });
})();
