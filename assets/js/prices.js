/* ==========================================================================
   MikroHub — بارگذاری قیمت‌های محصولات از API و اعمال روی window.PRODUCTS
   قیمت‌ها از پنل مدیریت (admin.html) در D1 ذخیره می‌شوند.
   نبودن قیمت برای هر محصول یعنی «استعلام قیمت» (price: null).
   ========================================================================== */
(function () {
  'use strict';

  var WORKER_ORIGIN = 'https://netgostar.alicluelessyt.workers.dev';
  var API_BASE = (location.hostname === 'alireza-abtahi.github.io') ? WORKER_ORIGIN : '';
  var WAIT_MS = 2500;

  function applyPrices(map) {
    var list = window.PRODUCTS || [];
    var changed = false;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || !p.id) continue;
      var has = !!(map && Object.prototype.hasOwnProperty.call(map, p.id));
      var n = has ? Number(map[p.id]) : 0;
      var next = (isFinite(n) && n > 0) ? Math.floor(n) : null;
      if (p.price !== next) { p.price = next; changed = true; }
    }
    if (changed) {
      try { window.dispatchEvent(new CustomEvent('mh:prices')); } catch (e) {}
    }
  }

  var settled = false;
  var finishReady = null;
  var ready = new Promise(function (resolve) { finishReady = resolve; });
  window.MH_PRICES_READY = ready;

  function releaseReady() {
    if (settled) return;
    settled = true;
    if (finishReady) finishReady(true);
  }

  /* اگر API کند بود، صفحه بعد از ۲.۵ ثانیه با «استعلام قیمت» رندر می‌شود
     و به‌محض رسیدن پاسخ، قیمت‌ها خودکار جایگزین می‌شوند. */
  var timer = setTimeout(releaseReady, WAIT_MS);

  try {
    fetch(API_BASE + '/api/prices', {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    }).then(function (res) {
      return res && res.ok ? res.json() : null;
    }).then(function (data) {
      applyPrices(data && data.prices ? data.prices : null);
    }).catch(function () {
      /* خطای شبکه: محصولات با «استعلام قیمت» نمایش داده می‌شوند */
    }).then(function () {
      clearTimeout(timer);
      releaseReady();
    });
  } catch (e) {
    clearTimeout(timer);
    releaseReady();
  }
})();
