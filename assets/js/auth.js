/* ==========================================================================
   MikroHub — منطق ورود مشتری (پیامکی)، حساب کاربری، سبد خرید و پنل مدیریت
   ========================================================================== */
(function () {
  'use strict';

  var MH = window.MH;
  if (!MH) return;

  var api = MH.api;
  var esc = MH.esc;

  function $(s, r) { return (r || document).querySelector(s); }
  function fa(n) { return MH.fa(n); }
  function fmtDate(iso) { return MH.fmtDate(iso); }
  function showMsg(el, text, type) { MH.showMsg(el, text, type); }
  function setBusy(btn, text) { MH.setBusy(btn, text); }
  function roleLabel(role) { return role === 'admin' ? 'مدیر' : 'مشتری'; }

  function safeNext(raw, fallback) {
    if (!raw) return fallback;
    try {
      var u = new URL(raw, location.href);
      if (u.origin !== location.origin) return fallback;
      /* فقط مسیرهای دقیق و از پیش تعیین‌شده‌ی خود سایت؛ جلوگیری از open redirect با /// یا \\ */
      var m = /^\/(index|shop|product|about|contact|account|admin|cart)\.html$/.exec(u.pathname);
      if (!m) return fallback;
      return m[1] + '.html' + u.search;
    } catch (e) { return fallback; }
  }

  function detectSession() {
    var t = MH.getToken();
    if (!t) return Promise.resolve(null);
    var kind = MH.getKind();
    if (kind === 'customer') {
      return api('/api/customer/me').then(function (d) {
        return { kind: 'customer', user: d.customer };
      }).catch(function () { MH.setToken(''); return null; });
    }
    if (kind === 'admin') {
      return api('/api/auth/me').then(function (d) {
        return { kind: 'admin', user: d.user };
      }).catch(function () { MH.setToken(''); return null; });
    }
    return api('/api/customer/me').then(function (d) {
      MH.setToken(t, 'customer');
      return { kind: 'customer', user: d.customer };
    }).catch(function () {
      return api('/api/auth/me').then(function (d) {
        MH.setToken(t, 'admin');
        return { kind: 'admin', user: d.user };
      }).catch(function () { MH.setToken(''); return null; });
    });
  }

  /* ---------------- Login page ---------------- */

  function checkSetup() {
    api('/api/setup/status').then(function (s) {
      var needs = !!(s && s.needsSetup);
      var sb = $('#setupBox'); if (sb) sb.hidden = !needs;
      var lb = $('#adminLoginBox'); if (lb) lb.hidden = needs;
    }).catch(function () {});
  }

  function showLoggedIn(session) {
    var u = session.user;
    ['setupBox', 'customerBox', 'adminLoginBox', 'loginBox'].forEach(function (id) {
      var el = $('#' + id); if (el) el.hidden = true;
    });
    var box = $('#loggedBox'); if (!box) return;
    box.hidden = false;
    var lt = $('#loggedText');
    if (lt) {
      if (session.kind === 'customer') {
        lt.textContent = (u.name ? u.name + ' عزیز، ' : '') + 'با شماره ' + u.phone + ' وارد شده‌اید.';
      } else {
        lt.textContent = (u.name ? u.name + ' عزیز، ' : '') + 'با حساب ' + u.email + ' وارد شده‌اید.';
      }
    }
    var al = $('#loggedAdminLink'); if (al) al.hidden = !(session.kind === 'admin' && u.role === 'admin');
  }

  function initLogin() {
    var pendingPhone = '';
    var resendTimer = null;
    var resendLeft = 0;
    var phoneInput = $('#otpPhone');
    var codeInput = $('#otpCode');
    var codeBox = $('#otpCodeBox');
    var sendBtn = $('#otpSendBtn');
    var resendBtn = $('#otpResendBtn');
    var verifyBtn = $('#otpVerifyBtn');
    var phoneMsg = $('#otpPhoneMsg');
    var verifyMsg = $('#otpVerifyMsg');
    var devHint = $('#otpDevHint');

    function stopResendTimer() {
      if (resendTimer) { clearInterval(resendTimer); resendTimer = null; }
    }
    function startResendTimer(seconds) {
      stopResendTimer();
      resendLeft = Math.max(0, parseInt(seconds, 10) || 60);
      if (!resendBtn) return;
      function tick() {
        if (resendLeft > 0) {
          resendBtn.disabled = true;
          resendBtn.textContent = 'ارسال مجدد کد (' + fa(resendLeft) + ')';
          resendLeft -= 1;
        } else {
          stopResendTimer();
          resendBtn.disabled = false;
          resendBtn.textContent = 'ارسال مجدد کد';
        }
      }
      tick();
      resendTimer = setInterval(tick, 1000);
    }
    function resetOtpUI() {
      stopResendTimer();
      pendingPhone = '';
      if (codeBox) codeBox.hidden = true;
      if (codeInput) codeInput.value = '';
      if (devHint) { devHint.hidden = true; devHint.textContent = ''; }
      showMsg(verifyMsg, '', 'err');
      showMsg(phoneMsg, '', 'err');
      if (phoneInput) { phoneInput.disabled = false; phoneInput.focus(); }
      if (resendBtn) { resendBtn.disabled = false; resendBtn.textContent = 'ارسال مجدد کد'; }
    }
    function showOtpSent(res) {
      if (!codeBox) return;
      codeBox.hidden = false;
      if (phoneInput) phoneInput.disabled = true;
      if (res.devMode && res.devCode) {
        if (devHint) {
          devHint.textContent = 'حالت آزمایشی (فقط برای تست محلی): کد تأیید ' + res.devCode;
          devHint.hidden = false;
        }
        showMsg(phoneMsg, 'کد آزمایشی ساخته شد.', 'ok');
      } else {
        if (devHint) devHint.hidden = true;
        showMsg(phoneMsg, res.message || 'کد تأیید به شماره شما ارسال شد.', 'ok');
      }
      startResendTimer(res.resendIn || 60);
      if (codeInput) { codeInput.value = ''; codeInput.focus(); }
    }
    function requestOtp(phone, isResend) {
      var btn = isResend ? resendBtn : sendBtn;
      showMsg(isResend ? verifyMsg : phoneMsg, '', 'err');
      if (isResend && verifyMsg) verifyMsg.hidden = true;
      setBusy(btn, isResend ? 'در حال ارسال…' : 'در حال ارسال کد…');
      return api('/api/customer/otp/request', { method: 'POST', body: { phone: phone } }).then(function (res) {
        pendingPhone = phone;
        showOtpSent(res || {});
      }).catch(function (err) {
        if (isResend) showMsg(verifyMsg, err.message, 'err');
        else showMsg(phoneMsg, err.message, 'err');
      }).then(function () { setBusy(btn, ''); });
    }

    var phoneForm = $('#otpPhoneForm');
    if (phoneForm) phoneForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var raw = phoneInput ? phoneInput.value.trim() : '';
      var phone = MH.normalizePhone(raw);
      if (!phone) {
        showMsg(phoneMsg, 'شماره موبایل را درست وارد کنید؛ نمونه: ۰۹۱۲۱۲۳۴۵۶۷', 'err');
        if (phoneInput) phoneInput.focus();
        return;
      }
      pendingPhone = phone;
      requestOtp(phone, false);
    });

    var verifyForm = $('#otpVerifyForm');
    if (verifyForm) verifyForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = MH.normalizeDigits(codeInput ? codeInput.value : '').replace(/\D/g, '');
      if (!pendingPhone) { showMsg(verifyMsg, 'ابتدا شماره موبایل را وارد و کد را دریافت کنید.', 'err'); return; }
      if (!/^\d{6}$/.test(code)) { showMsg(verifyMsg, 'کد تأیید ۶ رقمی را وارد کنید.', 'err'); if (codeInput) codeInput.focus(); return; }
      setBusy(verifyBtn, 'در حال بررسی کد…');
      showMsg(verifyMsg, '', 'err');
      api('/api/customer/otp/verify', { method: 'POST', body: { phone: pendingPhone, code: code } }).then(function (d) {
        MH.setToken(d.token, 'customer');
        stopResendTimer();
        showMsg(verifyMsg, 'ورود موفق؛ در حال انتقال…', 'ok');
        MH.mergeGuestCart().then(function () {
          var fallback = 'account.html';
          var next = safeNext(new URLSearchParams(location.search).get('next'), fallback);
          location.href = next;
        });
      }).catch(function (err) {
        showMsg(verifyMsg, err.message, 'err');
        setBusy(verifyBtn, '');
      });
    });

    if (resendBtn) resendBtn.addEventListener('click', function () {
      if (!pendingPhone || resendBtn.disabled) return;
      requestOtp(pendingPhone, true);
    });
    var changePhone = $('#otpChangePhone');
    if (changePhone) changePhone.addEventListener('click', resetOtpUI);
    if (codeInput) codeInput.addEventListener('input', function () {
      var v = MH.normalizeDigits(codeInput.value).replace(/\D/g, '').slice(0, 6);
      if (codeInput.value !== v) codeInput.value = v;
    });

    var lo = $('#logoutBtn'); if (lo) lo.addEventListener('click', MH.logout);

    detectSession().then(function (session) {
      if (session) showLoggedIn(session);
    });
  }

  /* ---------------- Admin login page ---------------- */

  function initAdminLogin() {
    var sf = $('#setupForm');
    if (sf) sf.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type="submit"]', sf), msg = $('#setupMsg');
      var body = {
        token: $('#suToken').value.trim(),
        name: $('#suName').value.trim(),
        email: $('#suEmail').value.trim(),
        password: $('#suPass').value
      };
      if (!body.token || !body.email || body.password.length < 8) {
        showMsg(msg, 'کد راه‌اندازی، ایمیل و رمز عبور (حداقل ۸ کاراکتر) را کامل وارد کنید.', 'err');
        return;
      }
      setBusy(btn, 'در حال ساخت حساب…'); showMsg(msg, '', 'err');
      api('/api/setup', { method: 'POST', body: body }).then(function (d) {
        MH.setToken(d.token, 'admin');
        showMsg(msg, 'حساب مدیر ساخته شد؛ در حال انتقال به پنل مدیریت…', 'ok');
        location.href = 'admin.html';
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

    var form = $('#loginForm');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type="submit"]', form), msg = $('#loginMsg');
      var email = $('#liEmail').value.trim(), pass = $('#liPass').value;
      if (!email || !pass) { showMsg(msg, 'ایمیل و رمز عبور را وارد کنید.', 'err'); return; }
      setBusy(btn, 'در حال ورود…'); showMsg(msg, '', 'err');
      api('/api/auth/login', { method: 'POST', body: { email: email, password: pass } }).then(function (d) {
        MH.setToken(d.token, 'admin');
        var fallback = d.user.role === 'admin' ? 'admin.html' : 'account.html';
        var next = safeNext(new URLSearchParams(location.search).get('next'), fallback);
        location.href = next;
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

    var lo = $('#logoutBtn'); if (lo) lo.addEventListener('click', MH.logout);

    detectSession().then(function (session) {
      if (session) { showLoggedIn(session); return; }
      checkSetup();
    });
  }

  /* ---------------- Customer account page ---------------- */

  function initCustomerAccount(user) {
    var customerPanel = $('#customerPanel');
    var adminPanel = $('#adminPanel');
    if (customerPanel) customerPanel.hidden = false;
    if (adminPanel) adminPanel.hidden = true;

    var phoneEl = $('#custPhone'), nameEl = $('#custName'), emailEl = $('#custEmail');
    if (phoneEl) phoneEl.value = user.phone || '';
    if (nameEl) nameEl.value = user.name || '';
    if (emailEl) emailEl.value = user.email || '';

    var profileForm = $('#profileForm');
    if (profileForm) profileForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#profileMsg'), btn = $('button[type="submit"]', profileForm);
      var body = { name: nameEl ? nameEl.value.trim() : '', email: emailEl ? emailEl.value.trim() : '' };
      setBusy(btn, 'در حال ذخیره…'); showMsg(msg, '', 'err');
      api('/api/customer/me', { method: 'PATCH', body: body }).then(function (d) {
        var c = d.customer;
        if (nameEl) nameEl.value = c.name || '';
        if (emailEl) emailEl.value = c.email || '';
        showMsg(msg, 'اطلاعات حساب ذخیره شد.', 'ok');
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

    /* ---- Orders ---- */
    var ordersList = $('#ordersList');
    var ordersEmpty = $('#ordersEmpty');
    var ordersMsg = $('#ordersMsg');

    function renderOrderDetail(box, o) {
      var itemsRows = (o.items || []).map(function (i) {
        var meta = [i.brand, i.product_model].filter(Boolean).map(esc).join(' ');
        return '<tr><td>' + esc(i.product_name) + (meta ? '<div style="font-size:.74rem;color:var(--muted)">' + meta + '</div>' : '') + '</td><td>' + fa(i.qty) + '</td></tr>';
      }).join('');
      var hist = (o.history || []).map(function (h) {
        return '<div class="timeline-item"><strong>' + esc(h.status_label || MH.statusLabel(h.status)) + '</strong>' +
          '<span>' + esc(fmtDate(h.created_at)) + '</span>' +
          (h.note ? '<p>' + esc(h.note) + '</p>' : '') + '</div>';
      }).join('');
      box.innerHTML =
        '<h4>آدرس تحویل</h4>' +
        '<div>' + esc(o.contact_name) + ' — <span dir="ltr">' + esc(o.contact_phone) + '</span><br>' +
          esc(o.province) + '، ' + esc(o.city) + ' — ' + esc(o.address) +
          (o.postal_code ? '<br>کد پستی: ' + esc(o.postal_code) : '') +
          (o.note ? '<br>توضیحات: ' + esc(o.note) : '') +
        '</div>' +
        '<h4>اقلام سفارش</h4>' +
        '<table class="order-items-table"><thead><tr><th>محصول</th><th>تعداد</th></tr></thead><tbody>' + (itemsRows || '<tr><td colspan="2">—</td></tr>') + '</tbody></table>' +
        '<h4>مراحل پیگیری</h4>' +
        '<div class="timeline">' + (hist || '—') + '</div>';
    }

    function renderOrders(orders) {
      if (!ordersList) return;
      if (!orders.length) {
        ordersList.innerHTML = '';
        if (ordersEmpty) ordersEmpty.hidden = false;
        return;
      }
      if (ordersEmpty) ordersEmpty.hidden = true;
      ordersList.innerHTML = orders.map(function (o) {
        var brief = (o.items || []).map(function (i) { return esc(i.product_name) + ' × ' + fa(i.qty); }).join('، ');
        var cls = 'tag status-' + esc(o.status);
        return '<article class="order-card" data-order-id="' + esc(o.id) + '">' +
          '<div class="order-card-head">' +
            '<div><span class="order-no" dir="ltr">' + esc(o.order_no) + '</span>' +
            '<span class="order-date">ثبت: ' + esc(fmtDate(o.created_at)) + '</span></div>' +
            '<span class="' + cls + '">' + esc(MH.statusLabel(o.status)) + '</span>' +
          '</div>' +
          '<div class="order-items-brief">' + (brief || '—') + '</div>' +
          '<div class="order-card-actions">' +
            '<button type="button" class="mini-btn" data-order-toggle="' + esc(o.id) + '">جزئیات و پیگیری</button>' +
            (o.status === 'pending' ? '<button type="button" class="mini-btn danger" data-order-cancel="' + esc(o.id) + '">لغو سفارش</button>' : '') +
          '</div>' +
          '<div class="order-detail" data-order-detail="' + esc(o.id) + '" hidden></div>' +
        '</article>';
      }).join('');
    }

    function loadOrders() {
      showMsg(ordersMsg, '', 'err');
      return api('/api/customer/orders').then(function (d) {
        renderOrders(d.orders || []);
      }).catch(function (err) {
        if (err.status === 401) { MH.setToken(''); location.replace('login.html?next=account.html'); return; }
        showMsg(ordersMsg, err.message, 'err');
      });
    }

    if (ordersList) ordersList.addEventListener('click', function (e) {
      var toggle = e.target.closest ? e.target.closest('[data-order-toggle]') : null;
      if (toggle) {
        var id = toggle.getAttribute('data-order-toggle');
        var card = toggle.closest('.order-card');
        var box = card ? card.querySelector('[data-order-detail]') : null;
        if (!box) return;
        if (!box.hidden) { box.hidden = true; toggle.textContent = 'جزئیات و پیگیری'; return; }
        setBusy(toggle, 'در حال دریافت…');
        api('/api/customer/orders/' + encodeURIComponent(id)).then(function (d) {
          renderOrderDetail(box, d.order || {});
          box.hidden = false;
          toggle.textContent = 'بستن جزئیات';
        }).catch(function (err) { showMsg(ordersMsg, err.message, 'err'); })
          .then(function () { setBusy(toggle, ''); if (!box.hidden) toggle.textContent = 'بستن جزئیات'; });
        return;
      }
      var cancel = e.target.closest ? e.target.closest('[data-order-cancel]') : null;
      if (cancel) {
        var oid = cancel.getAttribute('data-order-cancel');
        if (!window.confirm('سفارش لغو شود؟')) return;
        setBusy(cancel, 'در حال لغو…');
        api('/api/customer/orders/' + encodeURIComponent(oid) + '/cancel', { method: 'POST' }).then(function () {
          showMsg(ordersMsg, 'سفارش لغو شد.', 'ok');
          loadOrders();
        }).catch(function (err) { showMsg(ordersMsg, err.message, 'err'); setBusy(cancel, ''); });
      }
    });

    /* ---- Addresses ---- */
    var addrList = $('#addrList');
    var addrEmpty = $('#addrEmpty');
    var addrMsg = $('#addrMsg');
    var addressForm = $('#addressForm');

    function renderAddresses(addresses) {
      if (!addrList) return;
      if (!addresses.length) {
        addrList.innerHTML = '';
        if (addrEmpty) addrEmpty.hidden = false;
        return;
      }
      if (addrEmpty) addrEmpty.hidden = true;
      addrList.innerHTML = addresses.map(function (a) {
        return '<div class="addr-item" data-addr-id="' + esc(a.id) + '">' +
          '<div class="addr-head"><strong>' + esc(a.label || a.receiver_name) + '</strong>' +
            (a.is_default ? '<span class="addr-default-badge">پیش‌فرض</span>' : '') + '</div>' +
          '<div class="addr-text">' + esc(a.receiver_name) + ' — <span dir="ltr">' + esc(a.phone) + '</span><br>' +
            esc(a.province) + '، ' + esc(a.city) + ' — ' + esc(a.address) +
            (a.postal_code ? '<br>کد پستی: ' + esc(a.postal_code) : '') + '</div>' +
          '<div class="addr-actions">' +
            (!a.is_default ? '<button type="button" class="mini-btn" data-addr-default="' + esc(a.id) + '">آدرس پیش‌فرض</button>' : '') +
            '<button type="button" class="mini-btn danger" data-addr-delete="' + esc(a.id) + '">حذف</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    function loadAddresses() {
      return api('/api/customer/addresses').then(function (d) {
        renderAddresses(d.addresses || []);
      }).catch(function (err) {
        if (err.status === 401) return;
        showMsg(addrMsg, err.message, 'err');
      });
    }

    if (addressForm) addressForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#addressMsg'), btn = $('button[type="submit"]', addressForm);
      var body = {
        label: ($('#adLabel') && $('#adLabel').value.trim()) || '',
        receiver_name: ($('#adName') && $('#adName').value.trim()) || '',
        phone: ($('#adPhone') && $('#adPhone').value.trim()) || '',
        province: ($('#adProvince') && $('#adProvince').value.trim()) || '',
        city: ($('#adCity') && $('#adCity').value.trim()) || '',
        address: ($('#adAddress') && $('#adAddress').value.trim()) || '',
        postal_code: ($('#adPostal') && $('#adPostal').value.trim()) || '',
        is_default: !!($('#adDefault') && $('#adDefault').checked)
      };
      if (!MH.normalizePhone(body.phone)) { showMsg(msg, 'شماره موبایل گیرنده را درست وارد کنید.', 'err'); return; }
      if (!body.receiver_name || !body.province || !body.city || body.address.length < 10) {
        showMsg(msg, 'نام گیرنده، استان، شهر و نشانی کامل (حداقل ۱۰ کاراکتر) را وارد کنید.', 'err');
        return;
      }
      setBusy(btn, 'در حال ذخیره…'); showMsg(msg, '', 'err');
      api('/api/customer/addresses', { method: 'POST', body: body }).then(function () {
        addressForm.reset();
        showMsg(msg, 'آدرس ذخیره شد.', 'ok');
        loadAddresses();
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

    if (addrList) addrList.addEventListener('click', function (e) {
      var def = e.target.closest ? e.target.closest('[data-addr-default]') : null;
      if (def) {
        var did = def.getAttribute('data-addr-default');
        setBusy(def, '…');
        api('/api/customer/addresses/' + encodeURIComponent(did), { method: 'PATCH', body: { is_default: true } }).then(function () {
          showMsg(addrMsg, 'آدرس پیش‌فرض تغییر کرد.', 'ok');
          loadAddresses();
        }).catch(function (err) { showMsg(addrMsg, err.message, 'err'); setBusy(def, ''); });
        return;
      }
      var del = e.target.closest ? e.target.closest('[data-addr-delete]') : null;
      if (del) {
        var id = del.getAttribute('data-addr-delete');
        if (!window.confirm('این آدرس حذف شود؟')) return;
        setBusy(del, '…');
        api('/api/customer/addresses/' + encodeURIComponent(id), { method: 'DELETE' }).then(function () {
          showMsg(addrMsg, 'آدرس حذف شد.', 'ok');
          loadAddresses();
        }).catch(function (err) { showMsg(addrMsg, err.message, 'err'); setBusy(del, ''); });
      }
    });

    loadOrders();
    loadAddresses();
  }

  /* ---------------- Account page (customer or admin) ---------------- */

  function bindAdminPasswordForm() {
    var cp = $('#changePassForm');
    if (!cp) return;
    cp.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#cpMsg'), btn = $('button[type="submit"]', cp);
      var cur = $('#cpCurrent').value, nw = $('#cpNew').value, cf = $('#cpConfirm').value;
      if (!cur) { showMsg(msg, 'رمز عبور فعلی را وارد کنید.', 'err'); return; }
      if (nw.length < 8) { showMsg(msg, 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.', 'err'); return; }
      if (nw !== cf) { showMsg(msg, 'تکرار رمز عبور جدید مطابقت ندارد.', 'err'); return; }
      setBusy(btn, 'در حال ذخیره…'); showMsg(msg, '', 'err');
      api('/api/auth/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } })
        .then(function () {
          showMsg(msg, 'رمز عبور با موفقیت تغییر کرد. نشست‌های دیگر بسته شد.', 'ok');
          cp.reset();
        })
        .catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });
  }

  function initAccount() {
    if (!MH.getToken()) { location.replace('login.html?next=account.html'); return; }
    var prevKind = MH.getKind();
    ['logoutBtn', 'adminLogoutBtn'].forEach(function (id) {
      var el = $('#' + id); if (el) el.addEventListener('click', MH.logout);
    });
    bindAdminPasswordForm();

    detectSession().then(function (session) {
      if (!session) {
        location.replace(prevKind === 'admin' ? 'admin-login.html?next=account.html' : 'login.html?next=account.html');
        return;
      }
      if (session.kind === 'customer') {
        initCustomerAccount(session.user);
        return;
      }
      var panel = $('#adminPanel');
      if (panel) panel.hidden = false;
      var cpanel = $('#customerPanel'); if (cpanel) cpanel.hidden = true;
      var u = session.user;
      var box = $('#accountInfo'); if (box) box.hidden = false;
      if ($('#acName')) $('#acName').textContent = u.name || '—';
      if ($('#acEmail')) $('#acEmail').textContent = u.email;
      if ($('#acRole')) { $('#acRole').textContent = roleLabel(u.role); $('#acRole').className = 'tag ' + u.role; }
      if ($('#adminLink')) $('#adminLink').hidden = u.role !== 'admin';
    });
  }

  /* ---------------- Admin page ---------------- */

  var adminMe = null;

  function loadUsers() {
    var tbody = $('#usersBody'); if (!tbody) return;
    api('/api/admin/users').then(function (d) {
      var me = adminMe ? adminMe.id : 0;
      var html = (d.users || []).map(function (u) {
        var self = u.id === me;
        var actions = self
          ? '<span style="color:var(--muted);font-size:.78rem">حساب شما</span>'
          : '<div class="row-actions">' +
              '<button type="button" class="mini-btn" data-act="toggle" data-id="' + esc(u.id) + '" data-active="' + (u.active ? '1' : '0') + '">' + (u.active ? 'غیرفعال' : 'فعال') + '</button>' +
              '<button type="button" class="mini-btn" data-act="reset" data-id="' + esc(u.id) + '">تعیین رمز</button>' +
              '<button type="button" class="mini-btn danger" data-act="delete" data-id="' + esc(u.id) + '">حذف</button>' +
            '</div>';
        return '<tr>' +
          '<td>' + esc(u.id) + '</td>' +
          '<td dir="ltr" style="text-align:right">' + esc(u.email) + '</td>' +
          '<td>' + (u.name ? esc(u.name) : '—') + '</td>' +
          '<td dir="ltr" style="text-align:right">' + (u.phone ? esc(u.phone) : '—') + '</td>' +
          '<td><span class="tag ' + (u.role === 'admin' ? 'admin' : 'customer') + '">' + roleLabel(u.role) + '</span></td>' +
          '<td><span class="tag ' + (u.active ? 'on' : 'off') + '">' + (u.active ? 'فعال' : 'غیرفعال') + '</span></td>' +
          '<td style="font-size:.78rem;color:var(--muted)">' + esc(fmtDate(u.last_login_at)) + '</td>' +
          '<td>' + actions + '</td>' +
        '</tr>';
      }).join('');
      tbody.innerHTML = html || '<tr><td colspan="8" style="color:var(--muted)">هنوز کاربری ساخته نشده است.</td></tr>';
      var usersSummary = $('#usersSummary');
      if (usersSummary) usersSummary.textContent = fa((d.users || []).length) + ' کاربر';
    }).catch(function (err) {
      if (err.status === 401) { MH.setToken(''); location.replace('admin-login.html?next=admin.html'); return; }
      showMsg($('#usersMsg'), err.message, 'err');
    });
  }

  /* ---- Admin orders ---- */
  function renderAdminOrders(orders) {
    var tbody = $('#ordersBody'); if (!tbody) return;
    if (!orders.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="color:var(--muted)">هنوز سفارشی ثبت نشده است.</td></tr>';
      return;
    }
    tbody.innerHTML = orders.map(function (o) {
      var items = (o.items || []).map(function (i) { return esc(i.product_name) + ' × ' + fa(i.qty); }).join('، ');
      var cls = 'tag status-' + esc(o.status);
      return '<tr data-order-row="' + esc(o.id) + '">' +
        '<td>' + esc(o.id) + '</td>' +
        '<td dir="ltr" style="text-align:right;font-weight:700">' + esc(o.order_no) + '</td>' +
        '<td>' + (o.contact_name ? esc(o.contact_name) : '—') + (o.account_name && o.account_name !== o.contact_name ? '<div style="font-size:.74rem;color:var(--muted)">' + esc(o.account_name) + '</div>' : '') + '</td>' +
        '<td dir="ltr" style="text-align:right">' + esc(o.contact_phone) + '</td>' +
        '<td class="order-items-cell">' + (items || '—') + '</td>' +
        '<td><span class="' + cls + '">' + esc(MH.statusLabel(o.status)) + '</span></td>' +
        '<td style="font-size:.78rem;color:var(--muted)">' + esc(fmtDate(o.created_at)) + '</td>' +
        '<td><div class="row-actions"><button type="button" class="mini-btn" data-order-detail="' + esc(o.id) + '">جزئیات و مدیریت</button></div></td>' +
      '</tr>';
    }).join('');
  }

  function renderAdminOrderDetail(o) {
    var itemsRows = (o.items || []).map(function (i) {
      return '<tr><td>' + esc(i.product_name) + '</td><td dir="ltr" style="text-align:right">' + esc(i.product_model || i.product_id) + '</td><td>' + fa(i.qty) + '</td></tr>';
    }).join('');
    var hist = (o.history || []).map(function (h) {
      return '<div class="timeline-item"><strong>' + esc(MH.statusLabel(h.status)) + '</strong>' +
        '<span>' + esc(fmtDate(h.created_at)) + '</span>' + (h.note ? '<p>' + esc(h.note) + '</p>' : '') + '</div>';
    }).join('');
    var statusOptions = Object.keys(MH.STATUS).map(function (k) {
      return '<option value="' + esc(k) + '"' + (k === o.status ? ' selected' : '') + '>' + esc(MH.STATUS[k]) + '</option>';
    }).join('');
    return '<div class="order-detail-box" data-order-box="' + esc(o.id) + '">' +
      '<div class="order-detail-grid">' +
        '<div><h4>اطلاعات گیرنده</h4>' +
          'نام: ' + esc(o.contact_name) + '<br>' +
          'موبایل: <span dir="ltr">' + esc(o.contact_phone) + '</span>' +
          (o.account_phone ? '<br>حساب کاربری: <span dir="ltr">' + esc(o.account_phone) + '</span>' : '') +
          '<br>تاریخ ثبت: ' + esc(fmtDate(o.created_at)) +
        '</div>' +
        '<div><h4>آدرس تحویل</h4>' +
          esc(o.province) + '، ' + esc(o.city) + ' — ' + esc(o.address) +
          (o.postal_code ? '<br>کد پستی: ' + esc(o.postal_code) : '') +
          (o.note ? '<br>توضیحات مشتری: ' + esc(o.note) : '') +
        '</div>' +
      '</div>' +
      '<div><h4>اقلام سفارش</h4><table class="order-items-table"><thead><tr><th>محصول</th><th>مدل</th><th>تعداد</th></tr></thead><tbody>' + (itemsRows || '<tr><td colspan="3">—</td></tr>') + '</tbody></table></div>' +
      '<div><h4>تاریخچه پیگیری</h4><div class="timeline">' + (hist || '—') + '</div></div>' +
      '<div><h4>به‌روزرسانی وضعیت</h4>' +
        '<form class="order-admin-form" data-order-form="' + esc(o.id) + '">' +
          '<div class="field"><label>وضعیت جدید</label><select data-order-status>' + statusOptions + '</select></div>' +
          '<div class="field"><label>یادداشت برای مشتری (اختیاری)</label><input type="text" data-order-note maxlength="500" placeholder="مثلاً: قیمت اعلام شد / ارسال شد..."></div>' +
          '<button class="btn btn-primary btn-sm" type="submit">ذخیره</button>' +
        '</form>' +
      '</div>' +
    '</div>';
  }

  function loadAdminOrders() {
    var tbody = $('#ordersBody'); if (!tbody) return;
    api('/api/admin/orders').then(function (d) {
      var orders = d.orders || [];
      var ordersSummary = $('#ordersSummary');
      if (ordersSummary) ordersSummary.textContent = fa(orders.length) + ' سفارش';
      renderAdminOrders(orders);
    }).catch(function (err) {
      if (err.status === 401) { MH.setToken(''); location.replace('admin-login.html?next=admin.html'); return; }
      showMsg($('#ordersMsg'), err.message, 'err');
    });
  }

  /* ---- Admin customers / carts / phone orders ---- */
  var adminProducts = [];
  var adminCustomer = null;
  var adminCustomerResults = [];
  var adminLinkUser = null;
  var adminCustomerSearchToken = 0;
  var adminSearchTimer = null;
  var adminPriceMap = {};
  var adminPriceDrafts = {};

  function getAdminProducts() {
    if (!adminProducts.length) adminProducts = (window.PRODUCTS || []).slice();
    return adminProducts;
  }
  function findAdminProduct(id) {
    var list = getAdminProducts();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function adminApiError(err) {
    if (err && err.status === 401) {
      MH.setToken('');
      location.replace('admin-login.html?next=admin.html');
      return true;
    }
    return false;
  }

  function customerResultKey(c) {
    return c && c.source === 'user' ? 'u:' + c.user_id : 'c:' + (c ? c.id : '');
  }

  function customerResultName(c) {
    return c.display_name || c.name || (c.source === 'user' ? 'کاربر بدون نام' : 'بدون نام');
  }

  function renderCustomerResults(results, activeKey) {
    var list = $('#custResults');
    if (!list) return;
    if (!results.length) { list.hidden = true; list.innerHTML = ''; return; }
    list.innerHTML = results.map(function (c) {
      var key = customerResultKey(c);
      var isUser = c.source === 'user';
      var meta = [];
      if (c.phone) meta.push('<span dir="ltr">' + esc(c.phone) + '</span>');
      if (c.email) meta.push('<span dir="ltr">' + esc(c.email) + '</span>');
      if (isUser) meta.push('کاربر پنل — بدون حساب مشتری');
      else {
        meta.push(fa(c.cart_qty_total || 0) + ' عدد در سبد');
        if (c.orders_count) meta.push(fa(c.orders_count) + ' سفارش');
      }
      if (!c.active) meta.push('غیرفعال');
      var tag = isUser
        ? '<span class="tag img-fallback">کاربر پنل</span>'
        : '<span class="tag ' + (c.active ? 'on' : 'off') + '">مشتری</span>';
      return '<button type="button" class="admin-cust-result' + (key === activeKey ? ' is-active' : '') + '" data-result-key="' + esc(key) + '">' +
        '<span class="admin-cust-result-main"><strong>' + esc(customerResultName(c)) + '</strong>' +
          (meta.length ? '<span>' + meta.join(' · ') + '</span>' : '') + '</span>' +
        tag + '</button>';
    }).join('');
    list.hidden = false;
  }

  function setActiveCustomerResult(key) {
    var list = $('#custResults');
    if (!list) return;
    var buttons = list.querySelectorAll('.admin-cust-result');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-active', buttons[i].getAttribute('data-result-key') === key);
    }
  }

  function hideCustomerLink() {
    adminLinkUser = null;
    var box = $('#custLinkBox'); if (box) box.hidden = true;
    showMsg($('#clMsg'), '', 'err');
  }

  function showCustomerLink(user) {
    adminLinkUser = user;
    adminCustomer = null;
    var detail = $('#custDetail'); if (detail) detail.hidden = true;
    var box = $('#custLinkBox'); if (box) box.hidden = false;
    var nameEl = $('#clUserName'); if (nameEl) nameEl.textContent = user.name || 'بدون نام';
    var metaEl = $('#clUserMeta');
    if (metaEl) {
      var parts = [];
      if (user.email) parts.push(user.email);
      if (user.phone) parts.push(user.phone);
      metaEl.textContent = parts.join(' · ') || 'کاربر پنل بدون حساب مشتری';
    }
    var phoneEl = $('#clPhone'); if (phoneEl) phoneEl.value = user.phone || '';
    showMsg($('#clMsg'), '', 'err');
    setActiveCustomerResult(customerResultKey(user));
  }

  function selectAdminCustomerResult(result, opts) {
    if (!result) return;
    opts = opts || {};
    showMsg($('#custMsg'), '', 'err');
    if (result.source === 'user') {
      showCustomerLink(result);
      if (opts.message) showMsg($('#custMsg'), opts.message, 'ok');
      return;
    }
    hideCustomerLink();
    setActiveCustomerResult(customerResultKey(result));
    loadAdminCustomerDetail(result.id, opts);
  }

  function renderAdminCart(items) {
    var list = $('#acCartList'); if (!list) return;
    var countEl = $('#acCartCount');
    var totalQty = items.reduce(function (n, it) { return n + (Number(it.qty) || 0); }, 0);
    if (countEl) countEl.textContent = items.length ? '(' + fa(items.length) + ' قلم، ' + fa(totalQty) + ' عدد)' : '';
    var clearBtn = $('#acClearCartBtn'); if (clearBtn) clearBtn.hidden = !items.length;
    var orderBtn = $('#acOrderBtn');
    if (orderBtn) { orderBtn.disabled = !items.length; orderBtn.title = items.length ? '' : 'ابتدا کالا به سبد مشتری اضافه کنید'; }
    if (!items.length) {
      list.innerHTML = '<div class="admin-cart-empty">سبد خرید این مشتری خالی است؛ از فرم پایین کالا اضافه کنید.</div>';
      return;
    }
    list.innerHTML = items.map(function (it) {
      var meta = [it.brand, it.model, it.product_id].filter(Boolean).map(esc).join(' · ');
      var p = findAdminProduct(it.product_id);
      var priceText = p && p.price ? 'قیمت: ' + fa(p.price) + ' تومان' : 'قیمت: استعلام';
      return '<div class="admin-cart-row" data-pid="' + esc(it.product_id) + '">' +
        '<div class="admin-cart-info"><strong>' + esc(it.name || 'محصول') + '</strong>' +
          '<span>' + (meta ? meta + ' · ' : '') + priceText + '</span></div>' +
        '<div class="admin-cart-ops">' +
          '<div class="qty">' +
            '<button type="button" data-ac-act="inc" aria-label="افزایش تعداد">+</button>' +
            '<input type="number" min="1" max="999" value="' + esc(it.qty) + '" data-ac-qty inputmode="numeric" aria-label="تعداد">' +
            '<button type="button" data-ac-act="dec" aria-label="کاهش تعداد">−</button>' +
          '</div>' +
          '<button type="button" class="mini-btn danger" data-ac-act="remove">حذف</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function toggleAdminNewAddrFields() {
    var saved = $('#acSavedAddrField'), sel = $('#acAddressSelect'), nw = $('#acNewAddrFields');
    var usingSaved = !!(saved && !saved.hidden && sel && sel.value && sel.value !== 'new');
    if (nw) nw.hidden = usingSaved;
  }

  function renderAdminAddresses(addresses, customer, prevAddr) {
    var saved = $('#acSavedAddrField'), sel = $('#acAddressSelect'), nw = $('#acNewAddrFields');
    if (sel) {
      if (addresses.length) {
        var chosen = prevAddr || '';
        if (chosen !== 'new') {
          var found = addresses.some(function (a) { return String(a.id) === String(chosen); });
          if (!found) {
            var def = addresses.filter(function (a) { return a.is_default; })[0] || addresses[0];
            chosen = String(def.id);
          }
        }
        sel.innerHTML = addresses.map(function (a) {
          var label = (a.label ? a.label + ' — ' : '') + a.receiver_name + ' — ' + a.city + ' — ' + a.address;
          return '<option value="' + esc(a.id) + '"' + (String(a.id) === String(chosen) ? ' selected' : '') + '>' + esc(label) + '</option>';
        }).join('') + '<option value="new"' + (chosen === 'new' ? ' selected' : '') + '>+ آدرس جدید</option>';
        if (saved) saved.hidden = false;
        toggleAdminNewAddrFields();
      } else {
        sel.innerHTML = '';
        if (saved) saved.hidden = true;
        if (nw) nw.hidden = false;
      }
    }
    var rec = $('#acReceiver'), ph = $('#acPhone');
    if (rec && !rec.value) rec.value = customer.name || '';
    if (ph && !ph.value) ph.value = customer.phone || '';
  }

  function renderAdminCustomerDetail(data, prevAddr) {
    adminCustomer = data;
    var c = data.customer || {};
    var detail = $('#custDetail'); if (detail) detail.hidden = false;
    var nameEl = $('#acCustName'); if (nameEl) nameEl.textContent = customerResultName(c);
    var metaEl = $('#acCustMeta');
    if (metaEl) {
      var parts = [c.phone, c.email].filter(Boolean);
      metaEl.textContent = parts.join(' · ') + (c.orders_count ? ' · ' + fa(c.orders_count) + ' سفارش' : '');
    }
    var statusEl = $('#acCustStatus');
    if (statusEl) {
      statusEl.textContent = c.active ? 'فعال' : 'غیرفعال';
      statusEl.className = 'tag ' + (c.active ? 'on' : 'off');
    }
    renderAdminCart(data.items || []);
    renderAdminAddresses(data.addresses || [], c, prevAddr);
  }

  function loadAdminCustomerDetail(id, opts) {
    opts = opts || {};
    var msg = $('#custMsg');
    var same = !!(adminCustomer && adminCustomer.customer && String(adminCustomer.customer.id) === String(id));
    var prevAddr = same && $('#acAddressSelect') ? $('#acAddressSelect').value : '';
    return api('/api/admin/customers/' + encodeURIComponent(id)).then(function (d) {
      if (!same) {
        var form = $('#acOrderForm'); if (form) form.reset();
        var orderMsg = $('#acOrderMsg'); showMsg(orderMsg, '', 'err');
      }
      hideCustomerLink();
      setActiveCustomerResult('c:' + id);
      renderAdminCustomerDetail(d, prevAddr);
      if (opts.message) showMsg(msg, opts.message, 'ok');
    }).catch(function (err) {
      if (adminApiError(err)) return;
      showMsg(msg, err.message, 'err');
    });
  }

  function searchAdminCustomers(opts) {
    opts = opts || {};
    clearTimeout(adminSearchTimer);
    var input = $('#custSearchInput');
    var q = input ? input.value.trim() : '';
    var msg = $('#custMsg');
    var btn = $('#custSearchBtn');
    var token = ++adminCustomerSearchToken;
    setBusy(btn, 'در حال جستجو…');
    showMsg(msg, '', 'err');
    return api('/api/admin/customers' + (q ? '?q=' + encodeURIComponent(q) : '')).then(function (d) {
      if (token !== adminCustomerSearchToken) return;
      var results = d.customers || [];
      adminCustomerResults = results;
      var activeKey = '';
      if (opts.selectCustomerId) {
        var wanted = results.filter(function (c) {
          return c.source !== 'user' && String(c.id) === String(opts.selectCustomerId);
        })[0];
        if (wanted) activeKey = customerResultKey(wanted);
      }
      if (!activeKey && results.length === 1) activeKey = customerResultKey(results[0]);
      if (!activeKey && !q && results.length) activeKey = customerResultKey(results[0]);
      renderCustomerResults(results, activeKey);
      if (!results.length) {
        adminCustomer = null;
        var detail = $('#custDetail'); if (detail) detail.hidden = true;
        hideCustomerLink();
        showMsg(msg, q ? 'مشتری یا کاربری با این مشخصات پیدا نشد.' : 'هنوز مشتری ثبت‌نام‌شده‌ای وجود ندارد؛ مشتری با ورود پیامکی در سایت ساخته می‌شود یا از بخش «کاربر جدید» با نقش مشتری و شماره موبایل.', q ? 'err' : 'info');
        return;
      }
      if (activeKey) {
        var active = results.filter(function (c) { return customerResultKey(c) === activeKey; })[0];
        if (active) selectAdminCustomerResult(active, { message: opts.message || '' });
      } else {
        adminCustomer = null;
        var dEl = $('#custDetail'); if (dEl) dEl.hidden = true;
        hideCustomerLink();
        showMsg(msg, opts.message || (fa(results.length) + ' مورد پیدا شد؛ مشتری مورد نظر را از فهرست انتخاب کنید.'), opts.message ? 'ok' : 'info');
      }
    }).catch(function (err) {
      if (token !== adminCustomerSearchToken) return;
      if (adminApiError(err)) return;
      showMsg(msg, err.message, 'err');
    }).then(function () { setBusy(btn, ''); });
  }

  function fillAdminProductOptions() {
    var sel = $('#acProduct'); if (!sel) return;
    var search = $('#acProductSearch');
    var q = search ? search.value.trim().toLowerCase() : '';
    var qNorm = MH.normalizeDigits(q);
    var list = getAdminProducts().filter(function (p) {
      if (!q) return true;
      var hay = [p.name, p.model, p.brand, p.id, p.cat || ''].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1 || MH.normalizeDigits(hay).indexOf(qNorm) !== -1;
    });
    var prev = sel.value;
    var addBtn = $('#acAddBtn');
    if (!list.length) {
      sel.innerHTML = '<option value="">کالایی پیدا نشد</option>';
      if (addBtn) addBtn.disabled = true;
      return;
    }
    sel.innerHTML = list.map(function (p) {
      var label = p.name + (p.model ? ' — ' + p.model : '') + (p.brand ? ' — ' + p.brand : '');
      return '<option value="' + esc(p.id) + '">' + esc(label) + '</option>';
    }).join('');
    if (list.some(function (p) { return p.id === prev; })) sel.value = prev;
    if (addBtn) addBtn.disabled = false;
  }

  function updateAdminCartQty(productId, qty, btn) {
    if (!adminCustomer) return;
    var cid = adminCustomer.customer.id;
    var msg = $('#custMsg');
    showMsg(msg, '', 'err');
    if (btn) setBusy(btn, '…');
    var req = qty <= 0
      ? api('/api/admin/customers/' + encodeURIComponent(cid) + '/cart/' + encodeURIComponent(productId), { method: 'DELETE' })
      : api('/api/admin/customers/' + encodeURIComponent(cid) + '/cart/' + encodeURIComponent(productId), { method: 'PATCH', body: { qty: qty } });
    return req.then(function (d) {
      if (adminCustomer && String(adminCustomer.customer.id) === String(cid)) {
        adminCustomer.items = d.items || [];
        renderAdminCart(adminCustomer.items);
      }
      showMsg(msg, qty <= 0 ? 'کالا از سبد خرید مشتری حذف شد.' : 'تعداد کالا به‌روزرسانی شد.', 'ok');
    }).catch(function (err) {
      if (adminApiError(err)) return;
      showMsg(msg, err.message, 'err');
      if (btn) setBusy(btn, '');
      loadAdminCustomerDetail(cid);
    });
  }

  function productImageStatus(p) {
    if (!p.img) return { key: 'none', label: 'بدون عکس' };
    if (String(p.img).indexOf('assets/img/ill/') === 0) return { key: 'fallback', label: 'تصویر پیش‌فرض' };
    return { key: 'real', label: 'عکس واقعی' };
  }

  function renderProductCodes() {
    var listEl = $('#pcList'); if (!listEl) return;
    var searchEl = $('#pcSearch');
    var missEl = $('#pcMissingOnly');
    var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    var qNorm = MH.normalizeDigits(q);
    var all = getAdminProducts();
    var counts = { real: 0, fallback: 0, none: 0 };
    all.forEach(function (p) { counts[productImageStatus(p).key]++; });
    var summary = $('#pcSummary');
    if (summary) summary.textContent = fa(counts.real) + ' عکس واقعی · ' + fa(counts.fallback + counts.none) + ' بدون عکس';
    var list = all.filter(function (p) {
      var st = productImageStatus(p);
      if (missEl && missEl.checked && st.key === 'real') return false;
      if (!q) return true;
      var hay = [p.id, p.name, p.model, p.brand].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1 || MH.normalizeDigits(hay).indexOf(qNorm) !== -1;
    });
    if (!list.length) {
      listEl.innerHTML = '<div class="admin-cart-empty">کالایی با این مشخصات پیدا نشد.</div>';
      return;
    }
    listEl.innerHTML = list.map(function (p) {
      var st = productImageStatus(p);
      return '<div class="admin-codes-row">' +
        '<div class="admin-codes-name">' + esc(p.name) + (p.model ? ' <span style="color:var(--muted)">— ' + esc(p.model) + '</span>' : '') + '</div>' +
        '<div class="admin-codes-side">' +
          '<button type="button" class="admin-code" data-copy-code="' + esc(p.id) + '" title="کپی کد کالا">' + esc(p.id) + '</button>' +
          '<span class="tag img-' + st.key + '">' + st.label + '</span>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function copyAdminCode(code) {
    function fallback() { window.prompt('کد کالا را کپی کنید:', code); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () { MH.toast('کد کالا کپی شد: ' + code); }, fallback);
    } else {
      fallback();
    }
  }

  /* ---- Admin product prices ---- */
  function applyAdminPriceToProducts(id, price) {
    var list = getAdminProducts();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { list[i].price = price || null; break; }
    }
  }

  function adminPriceValue(id) {
    if (Object.prototype.hasOwnProperty.call(adminPriceDrafts, id)) return adminPriceDrafts[id];
    return adminPriceMap[id] ? String(adminPriceMap[id]) : '';
  }

  function parseAdminPriceInput(raw) {
    var s = MH.normalizeDigits(raw == null ? '' : raw).trim().replace(/[,\s٬،]/g, '');
    if (!s) return { empty: true, value: null };
    if (!/^\d{1,12}$/.test(s)) return { error: 'قیمت باید عدد صحیح به تومان باشد.' };
    var n = Number(s);
    if (!isFinite(n) || n < 1 || n > 999999999999) {
      return { error: 'قیمت باید بین ۱ تا ۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹ تومان باشد.' };
    }
    return { value: n };
  }

  function adminCategoryIcon(cat) {
    var cats = window.CATEGORIES || [];
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].id === cat && cats[i].icon) return cats[i].icon;
    }
    return 'assets/img/ill/adapter.svg';
  }

  function adminProductImage(p) {
    if (p && p.img) return p.img;
    return adminCategoryIcon(p ? p.cat : '');
  }

  function renderAdminPrices() {
    var listEl = $('#priceList'); if (!listEl) return;
    var searchEl = $('#priceSearch');
    var filterEl = $('#priceFilter');
    var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    var qNorm = MH.normalizeDigits(q);
    var filter = filterEl ? filterEl.value : 'all';
    var all = getAdminProducts();
    var pricedCount = 0;
    all.forEach(function (p) { if (adminPriceMap[p.id]) pricedCount++; });
    var summary = $('#priceSummary');
    if (summary) summary.textContent = fa(pricedCount) + ' قیمت‌دار · ' + fa(all.length - pricedCount) + ' استعلامی';
    var list = all.filter(function (p) {
      var hasPrice = !!adminPriceMap[p.id];
      if (filter === 'priced' && !hasPrice) return false;
      if (filter === 'inquiry' && hasPrice) return false;
      if (!q) return true;
      var hay = [p.id, p.name, p.model, p.brand, p.cat || ''].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1 || MH.normalizeDigits(hay).indexOf(qNorm) !== -1;
    });
    if (!list.length) {
      listEl.innerHTML = '<div class="admin-cart-empty">محصولی با این مشخصات پیدا نشد.</div>';
      return;
    }
    listEl.innerHTML = list.map(function (p) {
      var val = adminPriceValue(p.id);
      var saved = adminPriceMap[p.id] || 0;
      var dirty = Object.prototype.hasOwnProperty.call(adminPriceDrafts, p.id) &&
        String(adminPriceDrafts[p.id]).trim() !== (saved ? String(saved) : '');
      var meta = [p.model, p.brand, p.id].filter(Boolean).map(esc).join(' · ');
      var img = adminProductImage(p);
      var imgFallback = adminCategoryIcon(p.cat);
      return '<div class="admin-price-row' + (dirty ? ' is-dirty' : '') + '" data-price-row="' + esc(p.id) + '">' +
        '<div class="admin-price-main">' +
          '<a class="admin-price-thumb" href="product.html?id=' + encodeURIComponent(p.id) + '" target="_blank" rel="noopener" title="مشاهده صفحه محصول">' +
            '<img src="' + esc(img) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + imgFallback + '\'">' +
          '</a>' +
          '<div class="admin-price-info">' +
            '<strong>' + esc(p.name) + '</strong>' +
            (meta ? '<span>' + meta + '</span>' : '') +
            '<span class="admin-price-state">' + (saved ? 'قیمت فعلی: ' + fa(saved) + ' تومان' : 'وضعیت فعلی: استعلام قیمت') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="admin-price-edit">' +
          '<div class="admin-price-field">' +
            '<input type="text" inputmode="numeric" dir="ltr" autocomplete="off" data-price-input="' + esc(p.id) + '" value="' + esc(val) + '" placeholder="خالی = استعلام" aria-label="قیمت ' + esc(p.name) + '">' +
            '<span class="admin-price-unit">تومان</span>' +
          '</div>' +
          '<button type="button" class="btn btn-primary btn-sm" data-price-save="' + esc(p.id) + '">ذخیره</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function loadAdminPrices(opts) {
    opts = opts || {};
    var msg = $('#priceMsg');
    var btn = $('#priceRefreshBtn');
    if (btn) setBusy(btn, 'در حال دریافت…');
    return api('/api/admin/prices').then(function (d) {
      adminPriceMap = {};
      var map = (d && d.prices) || {};
      Object.keys(map).forEach(function (id) {
        var n = Number(map[id]);
        if (isFinite(n) && n > 0) adminPriceMap[id] = n;
      });
      adminPriceDrafts = {};
      getAdminProducts().forEach(function (p) { p.price = adminPriceMap[p.id] || null; });
      renderAdminPrices();
      if (adminCustomer) renderAdminCart(adminCustomer.items || []);
      if (opts.message) showMsg(msg, opts.message, 'ok');
    }).catch(function (err) {
      if (adminApiError(err)) return;
      showMsg(msg, err.message, 'err');
    }).then(function () { if (btn) setBusy(btn, ''); });
  }

  function saveAdminPrice(id, btn) {
    var row = document.querySelector('[data-price-row="' + id + '"]');
    var input = row ? row.querySelector('[data-price-input]') : null;
    var raw = input ? input.value : (adminPriceDrafts[id] || '');
    var parsed = parseAdminPriceInput(raw);
    var msg = $('#priceMsg');
    if (parsed.error) {
      showMsg(msg, parsed.error, 'err');
      if (input) input.focus();
      return;
    }
    var saved = adminPriceMap[id] || 0;
    if (parsed.empty && !saved) {
      delete adminPriceDrafts[id];
      renderAdminPrices();
      showMsg(msg, 'این محصول از قبل استعلامی است.', 'info');
      return;
    }
    if (!parsed.empty && parsed.value === saved) {
      delete adminPriceDrafts[id];
      renderAdminPrices();
      showMsg(msg, 'قیمتی برای این محصول تغییر نکرد.', 'info');
      return;
    }
    var req = parsed.empty
      ? api('/api/admin/prices/' + encodeURIComponent(id), { method: 'DELETE' })
      : api('/api/admin/prices/' + encodeURIComponent(id), { method: 'PATCH', body: { price: parsed.value } });
    setBusy(btn, 'در حال ذخیره…');
    showMsg(msg, '', 'err');
    req.then(function (d) {
      var nextPrice = d && d.price ? Number(d.price) : null;
      if (nextPrice) adminPriceMap[id] = nextPrice; else delete adminPriceMap[id];
      delete adminPriceDrafts[id];
      applyAdminPriceToProducts(id, nextPrice);
      renderAdminPrices();
      if (adminCustomer) renderAdminCart(adminCustomer.items || []);
      var p = findAdminProduct(id);
      var label = p ? p.name : id;
      showMsg(msg, nextPrice
        ? 'قیمت «' + label + '» به ' + fa(nextPrice) + ' تومان ذخیره شد.'
        : 'قیمت «' + label + '» حذف شد و به «استعلام قیمت» برگشت.', 'ok');
      MH.toast(nextPrice ? 'قیمت ذخیره شد' : 'به استعلام قیمت برگشت');
    }).catch(function (err) {
      if (adminApiError(err)) return;
      showMsg(msg, err.message, 'err');
    }).then(function () { setBusy(btn, ''); });
  }

  function initAdminPrices() {
    var search = $('#priceSearch');
    if (search) search.addEventListener('input', renderAdminPrices);
    var filter = $('#priceFilter');
    if (filter) filter.addEventListener('change', renderAdminPrices);
    var list = $('#priceList');
    if (list) {
      list.addEventListener('input', function (e) {
        var input = e.target.closest ? e.target.closest('[data-price-input]') : null;
        if (!input) return;
        var row = input.closest('.admin-price-row');
        var id = row ? row.getAttribute('data-price-row') : '';
        if (!id) return;
        adminPriceDrafts[id] = input.value;
        var saved = adminPriceMap[id] || 0;
        var dirty = String(input.value).trim() !== (saved ? String(saved) : '');
        if (row) row.classList.toggle('is-dirty', dirty);
      });
      list.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-price-save]') : null;
        if (!btn) return;
        saveAdminPrice(btn.getAttribute('data-price-save'), btn);
      });
      list.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        var input = e.target.closest ? e.target.closest('[data-price-input]') : null;
        if (!input) return;
        e.preventDefault();
        var row = input.closest('.admin-price-row');
        var id = row ? row.getAttribute('data-price-row') : '';
        var btn = row ? row.querySelector('[data-price-save]') : null;
        if (id && btn) saveAdminPrice(id, btn);
      });
    }
    var refresh = $('#priceRefreshBtn');
    if (refresh) refresh.addEventListener('click', function () {
      loadAdminPrices({ message: 'فهرست قیمت‌ها به‌روزرسانی شد.' });
    });
  }

  function initAdminCustomers() {
    var searchForm = $('#custSearchForm');
    if (searchForm) searchForm.addEventListener('submit', function (e) {
      e.preventDefault();
      searchAdminCustomers();
    });
    var searchInput = $('#custSearchInput');
    if (searchInput) searchInput.addEventListener('input', function () {
      clearTimeout(adminSearchTimer);
      var raw = searchInput.value.trim();
      if (!raw) {
        adminSearchTimer = setTimeout(function () { searchAdminCustomers(); }, 250);
        return;
      }
      var digits = MH.normalizeDigits(raw).replace(/\D/g, '');
      var letters = MH.normalizeDigits(raw).replace(/[\d\s\-().]/g, '');
      if (digits.length >= 4 || letters.length >= 2) {
        adminSearchTimer = setTimeout(function () { searchAdminCustomers(); }, 350);
      }
    });
    var resultsEl = $('#custResults');
    if (resultsEl) resultsEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-result-key]') : null;
      if (!btn) return;
      var key = btn.getAttribute('data-result-key');
      var found = null;
      for (var i = 0; i < adminCustomerResults.length; i++) {
        if (customerResultKey(adminCustomerResults[i]) === key) { found = adminCustomerResults[i]; break; }
      }
      if (found) selectAdminCustomerResult(found);
    });
    var refresh = $('#custRefreshBtn');
    if (refresh) refresh.addEventListener('click', function () {
      if (adminCustomer && adminCustomer.customer) loadAdminCustomerDetail(adminCustomer.customer.id, { message: 'اطلاعات مشتری به‌روزرسانی شد.' });
      else searchAdminCustomers();
    });

    var linkForm = $('#custLinkForm');
    if (linkForm) linkForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!adminLinkUser) return;
      var phoneEl = $('#clPhone');
      var phone = phoneEl ? phoneEl.value.trim() : '';
      var msg = $('#clMsg'), btn = $('#clSubmitBtn');
      if (!MH.normalizePhone(phone)) {
        showMsg(msg, 'شماره موبایل معتبر وارد کنید؛ نمونه: ۰۹۱۲۱۲۳۴۵۶۷', 'err');
        return;
      }
      var uid = adminLinkUser.user_id;
      setBusy(btn, 'در حال اتصال…');
      showMsg(msg, '', 'err');
      api('/api/admin/users/' + encodeURIComponent(uid) + '/customer', { method: 'POST', body: { phone: phone } }).then(function (d) {
        var cid = d.customer && d.customer.id;
        hideCustomerLink();
        loadUsers();
        return searchAdminCustomers({ selectCustomerId: cid, message: 'حساب مشتری ساخته و متصل شد.' });
      }).catch(function (err) {
        if (adminApiError(err)) return;
        showMsg(msg, err.message, 'err');
      }).then(function () { setBusy(btn, ''); });
    });

    var cartList = $('#acCartList');
    if (cartList) {
      cartList.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-ac-act]') : null;
        if (!btn || !adminCustomer) return;
        var row = btn.closest('.admin-cart-row');
        if (!row) return;
        var pid = row.getAttribute('data-pid');
        var cur = 0;
        (adminCustomer.items || []).forEach(function (x) { if (x.product_id === pid) cur = Number(x.qty) || 0; });
        var act = btn.getAttribute('data-ac-act');
        var next = cur;
        if (act === 'inc') next = Math.min(999, cur + 1);
        else if (act === 'dec') next = Math.max(1, cur - 1);
        else if (act === 'remove') {
          if (!window.confirm('این کالا از سبد خرید مشتری حذف شود؟')) return;
          next = 0;
        }
        if (next === cur) return;
        updateAdminCartQty(pid, next, btn);
      });
      cartList.addEventListener('change', function (e) {
        var input = e.target.closest ? e.target.closest('[data-ac-qty]') : null;
        if (!input || !adminCustomer) return;
        var row = input.closest('.admin-cart-row');
        if (!row) return;
        var pid = row.getAttribute('data-pid');
        var qty = parseInt(MH.normalizeDigits(input.value), 10) || 0;
        if (qty < 1 || qty > 999) {
          showMsg($('#custMsg'), 'تعداد باید بین ۱ تا ۹۹۹ باشد.', 'err');
          renderAdminCart(adminCustomer.items || []);
          return;
        }
        updateAdminCartQty(pid, qty, null);
      });
    }

    var clearBtn = $('#acClearCartBtn');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      if (!adminCustomer) return;
      if (!window.confirm('سبد خرید این مشتری خالی شود؟')) return;
      var cid = adminCustomer.customer.id;
      var msg = $('#custMsg');
      setBusy(clearBtn, 'در حال خالی‌کردن…');
      api('/api/admin/customers/' + encodeURIComponent(cid) + '/cart', { method: 'DELETE' }).then(function () {
        if (adminCustomer && String(adminCustomer.customer.id) === String(cid)) {
          adminCustomer.items = [];
          renderAdminCart([]);
        }
        showMsg(msg, 'سبد خرید مشتری خالی شد.', 'ok');
      }).catch(function (err) {
        if (adminApiError(err)) return;
        showMsg(msg, err.message, 'err');
      }).then(function () { setBusy(clearBtn, ''); });
    });

    var productSearch = $('#acProductSearch');
    if (productSearch) productSearch.addEventListener('input', fillAdminProductOptions);

    var addForm = $('#acAddForm');
    if (addForm) addForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!adminCustomer) return;
      var sel = $('#acProduct');
      var p = sel ? findAdminProduct(sel.value) : null;
      var qtyEl = $('#acQty');
      var qty = parseInt(MH.normalizeDigits(qtyEl ? qtyEl.value : ''), 10) || 0;
      var msg = $('#custMsg');
      var btn = $('#acAddBtn');
      if (!p) { showMsg(msg, 'کالای مورد نظر را از فهرست انتخاب کنید.', 'err'); return; }
      if (qty < 1 || qty > 999) { showMsg(msg, 'تعداد باید بین ۱ تا ۹۹۹ باشد.', 'err'); return; }
      setBusy(btn, 'در حال افزودن…');
      showMsg(msg, '', 'err');
      var cid = adminCustomer.customer.id;
      api('/api/admin/customers/' + encodeURIComponent(cid) + '/cart', {
        method: 'POST',
        body: { product_id: p.id, qty: qty, name: p.name || '', model: p.model || '', brand: p.brand || '' }
      }).then(function () {
        if (qtyEl) qtyEl.value = '1';
        return loadAdminCustomerDetail(cid, { message: '«' + p.name + '» به سبد خرید مشتری اضافه شد.' });
      }).catch(function (err) {
        if (adminApiError(err)) return;
        showMsg(msg, err.message, 'err');
      }).then(function () { setBusy(btn, ''); });
    });

    var addrSel = $('#acAddressSelect');
    if (addrSel) addrSel.addEventListener('change', toggleAdminNewAddrFields);

    var orderForm = $('#acOrderForm');
    if (orderForm) orderForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!adminCustomer) return;
      var msg = $('#acOrderMsg');
      var btn = $('#acOrderBtn');
      if (!adminCustomer.items || !adminCustomer.items.length) {
        showMsg(msg, 'سبد خرید این مشتری خالی است؛ ابتدا کالا اضافه کنید.', 'err');
        return;
      }
      var savedField = $('#acSavedAddrField');
      var useSaved = !!(savedField && !savedField.hidden && addrSel && addrSel.value && addrSel.value !== 'new');
      var body = { note: ($('#acNote') && $('#acNote').value.trim()) || '' };
      if (useSaved) {
        body.address_id = Number(addrSel.value);
      } else {
        body.receiver_name = ($('#acReceiver') && $('#acReceiver').value.trim()) || '';
        body.phone = ($('#acPhone') && $('#acPhone').value.trim()) || '';
        body.province = ($('#acProvince') && $('#acProvince').value.trim()) || '';
        body.city = ($('#acCity') && $('#acCity').value.trim()) || '';
        body.address = ($('#acAddress') && $('#acAddress').value.trim()) || '';
        body.postal_code = ($('#acPostal') && $('#acPostal').value.trim()) || '';
        body.label = ($('#acLabel') && $('#acLabel').value.trim()) || '';
        body.save_address = !!($('#acSaveAddr') && $('#acSaveAddr').checked);
        if (!MH.normalizePhone(body.phone)) { showMsg(msg, 'شماره موبایل گیرنده را درست وارد کنید.', 'err'); return; }
        if (!body.receiver_name || !body.province || !body.city || body.address.length < 10) {
          showMsg(msg, 'نام گیرنده، استان، شهر و نشانی کامل (حداقل ۱۰ کاراکتر) را وارد کنید.', 'err');
          return;
        }
      }
      setBusy(btn, 'در حال ثبت سفارش…');
      showMsg(msg, '', 'err');
      var cid = adminCustomer.customer.id;
      api('/api/admin/customers/' + encodeURIComponent(cid) + '/orders', { method: 'POST', body: body }).then(function (d) {
        var orderNo = (d.order && d.order.order_no) || '';
        var form = $('#acOrderForm'); if (form) form.reset();
        showMsg(msg, 'سفارش تلفنی با شماره ' + orderNo + ' ثبت شد و سبد خرید مشتری خالی شد.', 'ok');
        loadAdminOrders();
        return loadAdminCustomerDetail(cid);
      }).catch(function (err) {
        if (adminApiError(err)) return;
        showMsg(msg, err.message, 'err');
      }).then(function () { setBusy(btn, ''); });
    });

    var pcSearch = $('#pcSearch');
    if (pcSearch) pcSearch.addEventListener('input', renderProductCodes);
    var pcMissing = $('#pcMissingOnly');
    if (pcMissing) pcMissing.addEventListener('change', renderProductCodes);
    var pcList = $('#pcList');
    if (pcList) pcList.addEventListener('click', function (e) {
      var codeBtn = e.target.closest ? e.target.closest('[data-copy-code]') : null;
      if (codeBtn) copyAdminCode(codeBtn.getAttribute('data-copy-code'));
    });
  }

  function initAdminPanels() {
    var panels = Array.prototype.slice.call(document.querySelectorAll('.admin-panel'));
    if (!panels.length) return;
    var STORAGE_KEY = 'mh_admin_panel';

    function setOpen(target) {
      var targetName = target ? (target.getAttribute('data-admin-panel') || '') : '';
      panels.forEach(function (p) {
        var on = p === target;
        var btn = p.querySelector('.admin-panel-toggle');
        var body = p.querySelector('.admin-panel-body');
        if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (body) body.hidden = !on;
        p.classList.toggle('is-open', on);
      });
      try {
        if (targetName) sessionStorage.setItem(STORAGE_KEY, targetName);
        else sessionStorage.removeItem(STORAGE_KEY);
      } catch (e) {}
    }

    panels.forEach(function (p) {
      var btn = p.querySelector('.admin-panel-toggle');
      if (!btn) return;
      btn.addEventListener('click', function () {
        setOpen(p.classList.contains('is-open') ? null : p);
      });
    });

    var initial = '';
    try { initial = sessionStorage.getItem(STORAGE_KEY) || ''; } catch (e) {}
    var hash = (location.hash || '').replace(/^#/, '');
    if (hash) {
      for (var i = 0; i < panels.length; i++) {
        if (panels[i].getAttribute('data-admin-panel') === hash) { initial = hash; break; }
      }
    }
    if (initial) {
      for (var j = 0; j < panels.length; j++) {
        if (panels[j].getAttribute('data-admin-panel') === initial) { setOpen(panels[j]); break; }
      }
    }
  }

  function initAdmin() {
    if (!MH.getToken()) { location.replace('admin-login.html?next=admin.html'); return; }
    if (MH.isCustomer()) {
      showMsg($('#adminMsg'), 'این صفحه فقط برای مدیر سیستم است.', 'err');
      return;
    }
    var adminMsg = $('#adminMsg');
    var lo = $('#logoutBtn'); if (lo) lo.addEventListener('click', MH.logout);

    api('/api/auth/me').then(function (d) {
      if (d.user.role !== 'admin') {
        showMsg(adminMsg, 'این صفحه فقط برای مدیر سیستم است.', 'err');
        return;
      }
      adminMe = d.user;
      if ($('#adminName')) $('#adminName').textContent = (d.user.name ? d.user.name + ' — ' : '') + d.user.email;
      if ($('#adminBody')) $('#adminBody').hidden = false;
      initAdminPanels();
      initAdminPrices();
      initAdminCustomers();
      fillAdminProductOptions();
      renderProductCodes();
      loadAdminPrices();
      loadUsers();
      loadAdminOrders();
      searchAdminCustomers();
    }).catch(function (err) {
      if (err.status === 401) { MH.setToken(''); location.replace('admin-login.html?next=admin.html'); return; }
      if (err.status === 403) MH.setToken('');
      showMsg(adminMsg, err.message, 'err');
    });

    var refreshOrders = $('#refreshOrdersBtn');
    if (refreshOrders) refreshOrders.addEventListener('click', function () {
      showMsg($('#ordersMsg'), '', 'err');
      loadAdminOrders();
    });

    var ordersBody = $('#ordersBody');
    if (ordersBody) {
      ordersBody.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-order-detail]') : null;
        if (!btn) return;
        var id = btn.getAttribute('data-order-detail');
        var existing = ordersBody.querySelector('.order-detail-row');
        var wasOpen = existing && existing.getAttribute('data-detail-for') === String(id);
        if (existing) existing.parentNode.removeChild(existing);
        if (wasOpen) return;
        setBusy(btn, 'در حال دریافت…');
        api('/api/admin/orders/' + encodeURIComponent(id)).then(function (d) {
          var o = d.order || {};
          var row = btn.closest('tr');
          var detailRow = document.createElement('tr');
          detailRow.className = 'order-detail-row';
          detailRow.setAttribute('data-detail-for', String(id));
          var td = document.createElement('td');
          td.colSpan = 8;
          td.innerHTML = renderAdminOrderDetail(o);
          detailRow.appendChild(td);
          if (row && row.parentNode) row.parentNode.insertBefore(detailRow, row.nextSibling);
        }).catch(function (err) {
          showMsg($('#ordersMsg'), err.message, 'err');
        }).then(function () { setBusy(btn, ''); });
      });

      ordersBody.addEventListener('submit', function (e) {
        var form = e.target.closest ? e.target.closest('form[data-order-form]') : null;
        if (!form) return;
        e.preventDefault();
        var id = form.getAttribute('data-order-form');
        var statusEl = form.querySelector('[data-order-status]');
        var noteEl = form.querySelector('[data-order-note]');
        var btn = form.querySelector('button[type="submit"]');
        var body = { status: statusEl ? statusEl.value : undefined, note: noteEl ? noteEl.value.trim() : '' };
        setBusy(btn, 'در حال ذخیره…');
        showMsg($('#ordersMsg'), '', 'err');
        api('/api/admin/orders/' + encodeURIComponent(id), { method: 'PATCH', body: body }).then(function () {
          showMsg($('#ordersMsg'), 'سفارش به‌روزرسانی شد.', 'ok');
          loadAdminOrders();
        }).catch(function (err) {
          showMsg($('#ordersMsg'), err.message, 'err');
          setBusy(btn, '');
        });
      });
    }

    var af = $('#addUserForm');
    if (af) af.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#addMsg'), btn = $('button[type="submit"]', af);
      var body = {
        name: $('#auName').value.trim(),
        email: $('#auEmail').value.trim(),
        phone: $('#auPhone').value.trim(),
        password: $('#auPass').value,
        role: $('#auRole').value
      };
      if (!body.email || body.password.length < 8) {
        showMsg(msg, 'ایمیل و رمز عبور (حداقل ۸ کاراکتر) را کامل وارد کنید.', 'err');
        return;
      }
      setBusy(btn, 'در حال ساخت…'); showMsg(msg, '', 'err');
      api('/api/admin/users', { method: 'POST', body: body }).then(function () {
        af.reset();
        showMsg(msg, 'کاربر ساخته شد.', 'ok');
        loadUsers();
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

    var tbody = $('#usersBody');
    if (tbody) tbody.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!btn) return;
      var id = Number(btn.getAttribute('data-id'));
      var act = btn.getAttribute('data-act');
      var msg = $('#usersMsg');
      if (act === 'toggle') {
        var activeNow = btn.getAttribute('data-active') === '1';
        api('/api/admin/users/' + id, { method: 'PATCH', body: { active: !activeNow } })
          .then(function () { showMsg(msg, activeNow ? 'کاربر غیرفعال شد.' : 'کاربر فعال شد.', 'ok'); loadUsers(); })
          .catch(function (err) { showMsg(msg, err.message, 'err'); });
      } else if (act === 'reset') {
        var pw = window.prompt('رمز عبور جدید را برای این کاربر وارد کنید (حداقل ۸ کاراکتر):');
        if (pw === null) return;
        if (pw.length < 8) { showMsg(msg, 'رمز عبور باید حداقل ۸ کاراکتر باشد.', 'err'); return; }
        api('/api/admin/users/' + id + '/password', { method: 'POST', body: { password: pw } })
          .then(function () { showMsg(msg, 'رمز عبور کاربر تغییر کرد.', 'ok'); })
          .catch(function (err) { showMsg(msg, err.message, 'err'); });
      } else if (act === 'delete') {
        if (!window.confirm('این کاربر و همه‌ی نشست‌های او حذف شود؟')) return;
        api('/api/admin/users/' + id, { method: 'DELETE' })
          .then(function () { showMsg(msg, 'کاربر حذف شد.', 'ok'); loadUsers(); })
          .catch(function (err) { showMsg(msg, err.message, 'err'); });
      }
    });
  }

  /* ---------------- Boot ---------------- */
  function boot() {
    MH.updateNavAuth();
    var mode = document.body.getAttribute('data-auth');
    if (mode === 'login') initLogin();
    else if (mode === 'admin-login') initAdminLogin();
    else if (mode === 'account') initAccount();
    else if (mode === 'admin') initAdmin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
