/* ==========================================================================
   MikroHub — حساب مشتری، سبد خرید و سفارش‌ها (اتصال به Worker API)
   این فایل در همه‌ی صفحات بارگذاری می‌شود و سبد خرید مهمان را هم مدیریت می‌کند.
   ========================================================================== */
(function () {
  'use strict';

  var WORKER_ORIGIN = 'https://netgostar.alicluelessyt.workers.dev';
  var API_BASE = (location.hostname === 'alireza-abtahi.github.io') ? WORKER_ORIGIN : '';
  var TOKEN_KEY = 'ng_auth_token';
  var KIND_KEY = 'ng_auth_kind';
  var GUEST_CART_KEY = 'mh_cart_v1';
  var ILL = {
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

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fa(n) {
    try { return Number(n).toLocaleString('fa-IR'); } catch (e) { return String(n); }
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    try { return new Date(iso).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }); }
    catch (e) { return iso; }
  }
  function normalizeDigits(v) {
    return String(v == null ? '' : v)
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function normalizePhone(raw) {
    var s = normalizeDigits(raw).trim().replace(/[\s\-().]/g, '');
    if (s.indexOf('+98') === 0) s = '0' + s.slice(3);
    else if (s.indexOf('0098') === 0) s = '0' + s.slice(4);
    else if (s.indexOf('98') === 0 && s.length === 12) s = '0' + s.slice(2);
    else if (s.charAt(0) === '9' && s.length === 10) s = '0' + s;
    return /^09\d{9}$/.test(s) ? s : '';
  }

  var STATUS = {
    pending: 'در انتظار بررسی',
    confirmed: 'تأیید شده',
    processing: 'در حال آماده‌سازی',
    shipped: 'ارسال شده',
    delivered: 'تحویل شده',
    canceled: 'لغو شده'
  };
  function statusLabel(s) { return STATUS[s] || s || '—'; }

  /* ---------------- Token / API ---------------- */
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function getKind() { try { return localStorage.getItem(KIND_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t, kind) {
    try {
      if (t) {
        localStorage.setItem(TOKEN_KEY, t);
        if (kind) localStorage.setItem(KIND_KEY, kind);
      } else {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(KIND_KEY);
      }
    } catch (e) {}
  }
  function isCustomer() { return !!getToken() && getKind() === 'customer'; }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    var t = getToken();
    if (t) headers['Authorization'] = 'Bearer ' + t;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 45000) : null;
    function done() { if (timer) clearTimeout(timer); }
    return fetch(API_BASE + path, {
      method: opts.method || 'GET',
      headers: headers,
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        done();
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = {}; }
        if (!res.ok) {
          var err = new Error((data && data.error) || ('خطا در ارتباط با سرور (کد ' + res.status + ')'));
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }, function () {
      done();
      throw new Error('امکان ارتباط با سرور نیست؛ اتصال اینترنت را بررسی کنید.');
    });
  }

  function showMsg(el, text, type) {
    if (!el) return;
    el.textContent = text || '';
    el.className = 'form-msg ' + (type || 'err');
    el.hidden = !text;
  }

  function setBusy(btn, busyText) {
    if (!btn) return;
    var orig = btn.getAttribute('data-orig-text');
    if (orig == null) { orig = btn.textContent; btn.setAttribute('data-orig-text', orig); }
    btn.disabled = !!busyText;
    btn.textContent = busyText || orig;
  }

  /* ---------------- Toast ---------------- */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!toastEl) toastEl = $('.toast');
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  }

  /* ---------------- Guest cart ---------------- */
  function readGuestCart() {
    try {
      var a = JSON.parse(localStorage.getItem(GUEST_CART_KEY) || '[]');
      return Array.isArray(a) ? a.filter(function (x) { return x && x.product_id; }) : [];
    } catch (e) { return []; }
  }
  function writeGuestCart(items) {
    try { localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items || [])); } catch (e) {}
    updateBadge((items || []).reduce(function (n, x) { return n + (Number(x.qty) || 0); }, 0));
  }
  function findProduct(id) {
    var list = window.PRODUCTS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function productPrice(id) {
    var p = findProduct(id);
    var n = p ? Number(p.price) : 0;
    return isFinite(n) && n > 0 ? n : 0;
  }
  function itemImg(it) {
    var p = findProduct(it.product_id);
    if (p) {
      if (p.img) return p.img;
      if (ILL[p.cat]) return ILL[p.cat];
    }
    return 'assets/img/ill/adapter.svg';
  }
  function itemFallback(it) {
    var p = findProduct(it.product_id);
    return (p && ILL[p.cat]) || 'assets/img/ill/adapter.svg';
  }

  /* ---------------- Cart API ---------------- */
  function getCartItems() {
    if (isCustomer()) {
      return api('/api/customer/cart').then(function (d) { return d.items || []; });
    }
    return Promise.resolve(readGuestCart());
  }

  function addToCart(product, qty) {
    qty = Math.max(1, Math.min(999, parseInt(qty, 10) || 1));
    if (!product || !product.id) return Promise.reject(new Error('محصول نامعتبر است.'));
    if (isCustomer()) {
      return api('/api/customer/cart', {
        method: 'POST',
        body: { product_id: product.id, qty: qty, name: product.name || '', model: product.model || '', brand: product.brand || '' }
      }).then(function () { return refreshCartBadge(); })
        .catch(function (err) {
          if (err && err.status === 401) { setToken(''); updateNavAuth(); }
          throw err;
        });
    }
    var items = readGuestCart();
    var found = null;
    for (var i = 0; i < items.length; i++) if (items[i].product_id === product.id) { found = items[i]; break; }
    if (found) found.qty = Math.min(999, (Number(found.qty) || 0) + qty);
    else {
      if (items.length >= 50) return Promise.reject(new Error('حداکثر ۵۰ قلم کالا در سبد خرید مجاز است.'));
      items.push({ product_id: product.id, name: product.name || '', model: product.model || '', brand: product.brand || '', qty: qty });
    }
    writeGuestCart(items);
    return Promise.resolve();
  }

  function setCartQty(productId, qty) {
    qty = parseInt(qty, 10) || 0;
    if (qty < 0) qty = 0;
    if (qty > 999) qty = 999;
    if (isCustomer()) {
      var p = qty <= 0
        ? api('/api/customer/cart/' + encodeURIComponent(productId), { method: 'DELETE' })
        : api('/api/customer/cart/' + encodeURIComponent(productId), { method: 'PATCH', body: { qty: qty } });
      return p.then(function () { return refreshCartBadge(); });
    }
    var items = readGuestCart();
    if (qty <= 0) items = items.filter(function (x) { return x.product_id !== productId; });
    else {
      var found = false;
      items.forEach(function (x) { if (x.product_id === productId) { x.qty = qty; found = true; } });
      if (!found) return Promise.resolve();
    }
    writeGuestCart(items);
    return Promise.resolve();
  }

  function removeCartItem(productId) { return setCartQty(productId, 0); }

  function clearCart() {
    if (isCustomer()) {
      return api('/api/customer/cart', { method: 'DELETE' }).then(function () { return refreshCartBadge(); });
    }
    writeGuestCart([]);
    return Promise.resolve();
  }

  function removeGuestItem(productId) {
    var current = readGuestCart().filter(function (x) { return x.product_id !== productId; });
    try { localStorage.setItem(GUEST_CART_KEY, JSON.stringify(current)); } catch (e) {}
  }

  function mergeGuestCart() {
    if (!isCustomer()) return Promise.resolve();
    var guest = readGuestCart();
    if (!guest.length) return Promise.resolve();
    var chain = Promise.resolve();
    guest.forEach(function (it) {
      chain = chain.then(function () {
        if (!isCustomer()) return;
        var p = findProduct(it.product_id);
        return api('/api/customer/cart', {
          method: 'POST',
          body: {
            product_id: it.product_id,
            qty: Math.max(1, Math.min(999, parseInt(it.qty, 10) || 1)),
            name: it.name || (p && p.name) || '',
            model: it.model || (p && p.model) || '',
            brand: it.brand || (p && p.brand) || ''
          }
        }).then(function () {
          removeGuestItem(it.product_id);
        }).catch(function (err) {
          if (err && err.status === 401) setToken('');
        });
      });
    });
    return chain.then(function () {
      if (!readGuestCart().length) { try { localStorage.removeItem(GUEST_CART_KEY); } catch (e) {} }
      return refreshCartBadge();
    });
  }

  /* ---------------- Header / badge ---------------- */
  function updateBadge(count) {
    count = Number(count) || 0;
    $$('.cart-count').forEach(function (el) {
      el.textContent = count > 0 ? fa(count) : '';
      el.hidden = !(count > 0);
    });
  }

  function refreshCartBadge() {
    if (!getToken()) { updateBadge(readGuestCart().reduce(function (n, x) { return n + (Number(x.qty) || 0); }, 0)); return Promise.resolve(); }
    if (!isCustomer()) { updateBadge(0); return Promise.resolve(); }
    return getCartItems().then(function (items) {
      updateBadge(items.reduce(function (n, x) { return n + (Number(x.qty) || 0); }, 0));
    }).catch(function () { updateBadge(0); });
  }

  function updateNavAuth() {
    var link = document.querySelector('.nav a[data-nav="login"]');
    if (!link) return;
    if (getToken()) {
      if (getKind() === 'admin') {
        link.textContent = 'پنل مدیریت';
        link.setAttribute('href', 'admin.html');
      } else {
        link.textContent = 'حساب من';
        link.setAttribute('href', 'account.html');
      }
    } else {
      link.textContent = 'ورود';
      link.setAttribute('href', 'login.html');
    }
  }

  function initNav() {
    var nav = $('#mainNav');
    if (nav && !nav.querySelector('a[href="cart.html"]')) {
      var a = document.createElement('a');
      a.href = 'cart.html';
      a.setAttribute('data-nav', 'cart');
      a.id = 'navCart';
      a.appendChild(document.createTextNode('سبد خرید '));
      var span = document.createElement('span');
      span.className = 'cart-count';
      span.hidden = true;
      a.appendChild(span);
      var loginLink = nav.querySelector('a[data-nav="login"]');
      if (loginLink) nav.insertBefore(a, loginLink);
      else nav.appendChild(a);
      if (document.body.getAttribute('data-page') === 'cart') a.classList.add('active');
    }
    updateNavAuth();
  }

  function logout() {
    var t = getToken(), kind = getKind();
    setToken('');
    try {
      if (t) {
        var endpoint = kind === 'customer' ? '/api/customer/logout' : '/api/auth/logout';
        fetch(API_BASE + endpoint, {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + t },
          keepalive: true
        }).catch(function () {});
      }
    } catch (e) {}
    location.href = 'index.html';
  }

  /* ---------------- Product page add to cart ---------------- */
  function initProductAdd() {
    var root = $('#pdRoot');
    if (!root) return;
    var buyBox = $('.buy-box', root);
    if (!buyBox) return;
    var actions = document.createElement('div');
    actions.className = 'buy-actions';
    actions.innerHTML =
      '<button class="btn btn-primary" type="button" id="addToCartBtn">افزودن به سبد خرید</button>' +
      '<a class="btn btn-outline" href="cart.html">مشاهده سبد خرید</a>';
    var orderBlock = $('.order-block', buyBox);
    if (orderBlock && orderBlock.parentNode === buyBox) buyBox.insertBefore(actions, orderBlock);
    else buyBox.appendChild(actions);

    var btn = $('#addToCartBtn', actions);
    if (btn) btn.addEventListener('click', function () {
      var id = new URLSearchParams(location.search).get('id');
      var p = findProduct(id);
      if (!p) { toast('محصول پیدا نشد'); return; }
      var qtyInput = $('#qtyInput');
      var qty = qtyInput ? (parseInt(qtyInput.value, 10) || 1) : 1;
      setBusy(btn, 'در حال افزودن…');
      addToCart(p, qty).then(function () {
        toast('به سبد خرید اضافه شد');
      }).catch(function (err) {
        toast(err && err.message ? err.message : 'افزودن به سبد ناموفق بود');
      }).then(function () { setBusy(btn, ''); });
    });
  }

  /* ---------------- Cart page ---------------- */
  function initCartPage() {
    var root = $('#cartRoot');
    if (!root) return;
    var state = { items: [], addresses: [], me: null };
    var cartMsg = $('#cartMsg');
    var cartItemsEl = $('#cartItems');
    var cartEmpty = $('#cartEmpty');
    var clearBtn = $('#clearCartBtn');
    var countText = $('#cartCountText');
    var checkoutCard = $('#checkoutCard');
    var loginBox = $('#cartLoginBox');
    var checkoutForm = $('#checkoutForm');
    var checkoutMsg = $('#checkoutMsg');
    var checkoutBtn = $('#checkoutBtn');
    var savedAddrField = $('#savedAddrField');
    var newAddrFields = $('#newAddrFields');
    var addrSelect = $('#coAddressSelect');
    var cartMain = $('#cartMain');
    var cartTotalEl = $('#cartTotal');
    var successBox = $('#cartSuccess');
    var successOrderNo = $('#successOrderNo');

    function renderAuthState() {
      var loggedCustomer = isCustomer();
      if (loginBox) loginBox.hidden = loggedCustomer || !state.items.length;
      if (checkoutCard) checkoutCard.hidden = !(loggedCustomer && state.items.length);
      if (loggedCustomer && state.items.length) loadCheckoutData();
    }

    function renderCart() {
      var totalQty = state.items.reduce(function (n, x) { return n + (Number(x.qty) || 0); }, 0);
      if (countText) countText.textContent = totalQty ? '(' + fa(totalQty) + ' قلم)' : '';
      if (clearBtn) clearBtn.hidden = !state.items.length;
      if (!state.items.length) {
        cartItemsEl.innerHTML = '';
        if (cartTotalEl) { cartTotalEl.hidden = true; cartTotalEl.innerHTML = ''; }
        if (cartEmpty) cartEmpty.hidden = false;
        if (checkoutCard) checkoutCard.hidden = true;
        if (loginBox) loginBox.hidden = true;
        return;
      }
      if (cartEmpty) cartEmpty.hidden = true;
      var pricedTotal = 0;
      var unpricedCount = 0;
      state.items.forEach(function (it) {
        var price = productPrice(it.product_id);
        if (price > 0) pricedTotal += price * (Number(it.qty) || 0);
        else unpricedCount += 1;
      });
      cartItemsEl.innerHTML = state.items.map(function (it) {
        var href = 'product.html?id=' + encodeURIComponent(it.product_id);
        var img = itemImg(it);
        var fb = itemFallback(it);
        var price = productPrice(it.product_id);
        var qty = Number(it.qty) || 0;
        var priceNote = price > 0
          ? '<div class="cart-price-note">قیمت واحد: ' + fa(price) + ' تومان' + (qty > 1 ? ' · جمع: ' + fa(price * qty) + ' تومان' : '') + '</div>'
          : '<div class="cart-price-note inquiry">قیمت: استعلام</div>';
        return '<div class="cart-item" data-id="' + esc(it.product_id) + '">' +
          '<a class="cart-thumb" href="' + href + '"><img src="' + esc(img) + '" alt="' + esc(it.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + fb + '\'"></a>' +
          '<div class="cart-info">' +
            '<a class="cart-name" href="' + href + '">' + esc(it.name) + '</a>' +
            '<div class="cart-meta">' + esc(it.brand || '') + (it.model ? ' · <span class="ltr">' + esc(it.model) + '</span>' : '') + '</div>' +
            priceNote +
          '</div>' +
          '<div class="cart-ops">' +
            '<div class="qty">' +
              '<button type="button" data-cart-act="inc" aria-label="افزایش تعداد">+</button>' +
              '<input type="number" min="1" max="999" value="' + esc(it.qty) + '" data-cart-qty inputmode="numeric" aria-label="تعداد">' +
              '<button type="button" data-cart-act="dec" aria-label="کاهش تعداد">−</button>' +
            '</div>' +
            '<button type="button" class="mini-btn danger" data-cart-act="remove">حذف</button>' +
          '</div>' +
        '</div>';
      }).join('');
      if (cartTotalEl) {
        var totalParts = [];
        if (pricedTotal > 0) totalParts.push('جمع اقلام قیمت‌دار: <strong>' + fa(pricedTotal) + ' تومان</strong>');
        if (unpricedCount > 0) totalParts.push(fa(unpricedCount) + ' قلم استعلامی — قیمت پس از بررسی اعلام می‌شود.');
        cartTotalEl.innerHTML = totalParts.join(' · ');
        cartTotalEl.hidden = !totalParts.length;
      }
      renderAuthState();
    }

    function loadCart() {
      showMsg(cartMsg, '', 'err');
      return getCartItems().then(function (items) {
        state.items = (items || []).map(function (it) {
          var p = findProduct(it.product_id);
          return {
            product_id: it.product_id,
            qty: Number(it.qty) || 0,
            name: it.name || (p && p.name) || 'محصول',
            model: it.model || (p && p.model) || '',
            brand: it.brand || (p && p.brand) || ''
          };
        });
        renderCart();
        refreshCartBadge();
      }).catch(function (err) {
        if (err && err.status === 401) {
          setToken('');
          updateNavAuth();
          refreshCartBadge();
          state.items = [];
          if (cartItemsEl) cartItemsEl.innerHTML = '';
          if (cartEmpty) cartEmpty.hidden = true;
          if (clearBtn) clearBtn.hidden = true;
          if (checkoutCard) checkoutCard.hidden = true;
          if (loginBox) loginBox.hidden = false;
          showMsg(cartMsg, 'نشست شما منقضی شده است؛ دوباره وارد شوید.', 'err');
          return;
        }
        showMsg(cartMsg, err.message || 'خطا در دریافت سبد خرید.', 'err');
      });
    }

    function toggleAddrFields() {
      var usingSaved = savedAddrField && !savedAddrField.hidden && addrSelect && addrSelect.value !== 'new';
      if (newAddrFields) newAddrFields.hidden = !!usingSaved;
    }

    function loadCheckoutData() {
      api('/api/customer/addresses').then(function (d) {
        state.addresses = d.addresses || [];
        if (!addrSelect) return;
        if (state.addresses.length) {
          addrSelect.innerHTML = state.addresses.map(function (a) {
            var label = (a.label ? a.label + ' — ' : '') + a.receiver_name + ' — ' + a.city + ' — ' + a.address;
            return '<option value="' + esc(a.id) + '"' + (a.is_default ? ' selected' : '') + '>' + esc(label) + '</option>';
          }).join('') + '<option value="new">+ آدرس جدید</option>';
          if (savedAddrField) savedAddrField.hidden = false;
          toggleAddrFields();
        } else {
          if (savedAddrField) savedAddrField.hidden = true;
          if (newAddrFields) newAddrFields.hidden = false;
        }
      }).catch(function () {
        if (savedAddrField) savedAddrField.hidden = true;
        if (newAddrFields) newAddrFields.hidden = false;
      });

      api('/api/customer/me').then(function (d) {
        state.me = d.customer;
        var nameEl = $('#coName'), phoneEl = $('#coPhone');
        if (nameEl && !nameEl.value) nameEl.value = d.customer.name || '';
        if (phoneEl && !phoneEl.value) phoneEl.value = d.customer.phone || '';
      }).catch(function () {});
    }

    if (cartItemsEl) {
      cartItemsEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-cart-act]') : null;
        if (!b) return;
        var row = b.closest('.cart-item');
        if (!row) return;
        var id = row.getAttribute('data-id');
        var cur = 0;
        state.items.forEach(function (x) { if (x.product_id === id) cur = Number(x.qty) || 0; });
        var act = b.getAttribute('data-cart-act');
        var next = cur;
        if (act === 'inc') next = cur + 1;
        else if (act === 'dec') next = cur - 1;
        else if (act === 'remove') next = 0;
        setCartQty(id, next).then(loadCart).catch(function (err) { showMsg(cartMsg, err.message, 'err'); });
      });
      cartItemsEl.addEventListener('change', function (e) {
        var input = e.target.closest ? e.target.closest('[data-cart-qty]') : null;
        if (!input) return;
        var row = input.closest('.cart-item');
        if (!row) return;
        var id = row.getAttribute('data-id');
        var val = parseInt(normalizeDigits(input.value), 10) || 0;
        setCartQty(id, val).then(loadCart).catch(function (err) { showMsg(cartMsg, err.message, 'err'); });
      });
    }

    if (clearBtn) clearBtn.addEventListener('click', function () {
      if (!window.confirm('سبد خرید شما خالی شود؟')) return;
      clearCart().then(loadCart).catch(function (err) { showMsg(cartMsg, err.message, 'err'); });
    });

    window.addEventListener('mh:prices', function () {
      if (state.items.length) renderCart();
    });

    if (addrSelect) addrSelect.addEventListener('change', toggleAddrFields);

    if (checkoutForm) checkoutForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var useSaved = savedAddrField && !savedAddrField.hidden && addrSelect && addrSelect.value !== 'new';
      var body = { note: ($('#coNote') && $('#coNote').value.trim()) || '' };
      if (useSaved) {
        body.address_id = Number(addrSelect.value);
      } else {
        body.receiver_name = ($('#coName') && $('#coName').value.trim()) || '';
        body.phone = ($('#coPhone') && $('#coPhone').value.trim()) || '';
        body.province = ($('#coProvince') && $('#coProvince').value.trim()) || '';
        body.city = ($('#coCity') && $('#coCity').value.trim()) || '';
        body.address = ($('#coAddress') && $('#coAddress').value.trim()) || '';
        body.postal_code = ($('#coPostal') && $('#coPostal').value.trim()) || '';
        body.label = ($('#coLabel') && $('#coLabel').value.trim()) || '';
        body.save_address = !!($('#coSave') && $('#coSave').checked);
        if (!normalizePhone(body.phone)) { showMsg(checkoutMsg, 'شماره موبایل گیرنده را درست وارد کنید.', 'err'); return; }
        if (!body.receiver_name || !body.province || !body.city || body.address.length < 10) {
          showMsg(checkoutMsg, 'نام گیرنده، استان، شهر و نشانی کامل (حداقل ۱۰ کاراکتر) را وارد کنید.', 'err');
          return;
        }
      }
      setBusy(checkoutBtn, 'در حال ثبت سفارش…');
      showMsg(checkoutMsg, '', 'err');
      api('/api/customer/orders', { method: 'POST', body: body }).then(function (d) {
        var order = d.order || {};
        if (successOrderNo) successOrderNo.textContent = order.order_no || '';
        if (cartMain) cartMain.hidden = true;
        if (successBox) { successBox.hidden = false; successBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        state.items = [];
        refreshCartBadge();
      }).catch(function (err) {
        if (err.status === 401) {
          setToken('');
          updateNavAuth();
          renderAuthState();
          showMsg(cartMsg, 'نشست شما منقضی شده است؛ دوباره وارد شوید.', 'err');
          return;
        }
        showMsg(checkoutMsg, err.message, 'err');
      }).then(function () { setBusy(checkoutBtn, ''); });
    });

    loadCart();
  }

  /* ---------------- Boot ---------------- */
  function boot() {
    initNav();
    var ready = (window.MH_PRICES_READY && typeof window.MH_PRICES_READY.then === 'function')
      ? window.MH_PRICES_READY : Promise.resolve();
    ready.catch(function () {}).then(function () {
      initProductAdd();
      if (isCustomer()) {
        mergeGuestCart().then(function () {
          initCartPage();
          refreshCartBadge();
        });
      } else {
        initCartPage();
        refreshCartBadge();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.MH = {
    api: api,
    getToken: getToken,
    getKind: getKind,
    setToken: setToken,
    isCustomer: isCustomer,
    logout: logout,
    esc: esc,
    fa: fa,
    fmtDate: fmtDate,
    normalizeDigits: normalizeDigits,
    normalizePhone: normalizePhone,
    statusLabel: statusLabel,
    STATUS: STATUS,
    getCartItems: getCartItems,
    addToCart: addToCart,
    setCartQty: setCartQty,
    removeCartItem: removeCartItem,
    clearCart: clearCart,
    mergeGuestCart: mergeGuestCart,
    refreshCartBadge: refreshCartBadge,
    updateNavAuth: updateNavAuth,
    toast: toast,
    showMsg: showMsg,
    setBusy: setBusy,
    updateBadge: updateBadge
  };
})();
