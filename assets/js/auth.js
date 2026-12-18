/* ==========================================================================
   MikroHub — منطق ورود، حساب کاربری و پنل مدیریت (اتصال به Worker API)
   ========================================================================== */
(function () {
  'use strict';

  var WORKER_ORIGIN = 'https://netgostar.alicluelessyt.workers.dev';
  var API_BASE = (location.hostname === 'alireza-abtahi.github.io' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') ? WORKER_ORIGIN : '';
  var TOKEN_KEY = 'ng_auth_token';

  function $(s, r) { return (r || document).querySelector(s); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) {
    try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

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
    if (!btn) return null;
    var orig = btn.getAttribute('data-orig-text');
    if (orig == null) { orig = btn.textContent; btn.setAttribute('data-orig-text', orig); }
    btn.disabled = !!busyText;
    btn.textContent = busyText || orig;
    return orig;
  }

  function roleLabel(role) { return role === 'admin' ? 'مدیر' : 'مشتری'; }

  function fmtDate(iso) {
    if (!iso) return '—';
    try { return new Date(iso).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }); }
    catch (e) { return iso; }
  }

  function updateNavAuth() {
    var link = document.querySelector('.nav a[data-nav="login"]');
    if (!link) return;
    if (getToken()) {
      link.textContent = 'حساب من';
      link.setAttribute('href', 'account.html');
    } else {
      link.textContent = 'ورود';
      link.setAttribute('href', 'login.html');
    }
  }

  function safeNext(raw, fallback) {
    if (!raw) return fallback;
    try {
      var u = new URL(raw, location.href);
      if (u.origin !== location.origin) return fallback;
      /* فقط مسیرهای دقیق و از پیش تعیین‌شده‌ی خود سایت؛ جلوگیری از open redirect با /// یا \\ */
      var m = /^\/(index|shop|product|about|contact|account|admin)\.html$/.exec(u.pathname);
      if (!m) return fallback;
      return m[1] + '.html' + u.search;
    } catch (e) { return fallback; }
  }

  function logout() {
    /* خروج را فوری انجام می‌دهیم تا حتی اگر سرور کند بود، کاربر معطل نماند */
    var t = getToken();
    setToken('');
    try {
      if (t) {
        fetch(API_BASE + '/api/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + t },
          keepalive: true
        }).catch(function () {});
      }
    } catch (e) {}
    location.href = 'index.html';
  }

  /* ---------------- Login page ---------------- */

  function checkSetup() {
    api('/api/setup/status').then(function (s) {
      if (s && s.needsSetup) {
        var sb = $('#setupBox'); if (sb) sb.hidden = false;
        var lb = $('#loginBox'); if (lb) lb.hidden = true;
      }
    }).catch(function () {});
  }

  function showLoggedIn(user) {
    var lb = $('#loginBox'); if (lb) lb.hidden = true;
    var sb = $('#setupBox'); if (sb) sb.hidden = true;
    var box = $('#loggedBox'); if (!box) return;
    box.hidden = false;
    var lt = $('#loggedText');
    if (lt) lt.textContent = (user.name ? user.name + ' عزیز، ' : '') + 'با حساب ' + user.email + ' وارد شده‌اید.';
    var al = $('#loggedAdminLink'); if (al) al.hidden = user.role !== 'admin';
  }

  function initLogin() {
    var form = $('#loginForm');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type="submit"]', form), msg = $('#loginMsg');
      var email = $('#liEmail').value.trim(), pass = $('#liPass').value;
      if (!email || !pass) { showMsg(msg, 'ایمیل و رمز عبور را وارد کنید.', 'err'); return; }
      setBusy(btn, 'در حال ورود…'); showMsg(msg, '', 'err');
      api('/api/auth/login', { method: 'POST', body: { email: email, password: pass } }).then(function (d) {
        setToken(d.token);
        var fallback = d.user.role === 'admin' ? 'admin.html' : 'account.html';
        var next = safeNext(new URLSearchParams(location.search).get('next'), fallback);
        location.href = next;
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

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
        setToken(d.token);
        showMsg(msg, 'حساب مدیر ساخته شد؛ در حال انتقال به پنل مدیریت…', 'ok');
        location.href = 'admin.html';
      }).catch(function (err) { showMsg(msg, err.message, 'err'); })
        .then(function () { setBusy(btn, ''); });
    });

    var lo = $('#logoutBtn'); if (lo) lo.addEventListener('click', logout);

    if (getToken()) {
      api('/api/auth/me').then(function (d) { showLoggedIn(d.user); })
        .catch(function () { setToken(''); updateNavAuth(); checkSetup(); });
    } else {
      checkSetup();
    }
  }

  /* ---------------- Account page ---------------- */

  function initAccount() {
    if (!getToken()) { location.replace('login.html?next=account.html'); return; }
    var lo = $('#logoutBtn'); if (lo) lo.addEventListener('click', logout);

    api('/api/auth/me').then(function (d) {
      var u = d.user;
      var box = $('#accountInfo'); if (box) box.hidden = false;
      if ($('#acName')) $('#acName').textContent = u.name || '—';
      if ($('#acEmail')) $('#acEmail').textContent = u.email;
      if ($('#acRole')) { $('#acRole').textContent = roleLabel(u.role); $('#acRole').className = 'tag ' + u.role; }
      if ($('#adminLink')) $('#adminLink').hidden = u.role !== 'admin';
    }).catch(function (err) {
      if (err.status === 401 || err.status === 403) {
        setToken('');
        location.replace('login.html?next=account.html');
        return;
      }
      showMsg($('#accountMsg'), err.message, 'err');
    });

    var cp = $('#changePassForm');
    if (cp) cp.addEventListener('submit', function (e) {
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
    }).catch(function (err) {
      if (err.status === 401) { setToken(''); location.replace('login.html?next=admin.html'); return; }
      showMsg($('#usersMsg'), err.message, 'err');
    });
  }

  function initAdmin() {
    if (!getToken()) { location.replace('login.html?next=admin.html'); return; }
    var adminMsg = $('#adminMsg');
    var lo = $('#logoutBtn'); if (lo) lo.addEventListener('click', logout);

    api('/api/auth/me').then(function (d) {
      if (d.user.role !== 'admin') {
        showMsg(adminMsg, 'این صفحه فقط برای مدیر سیستم است.', 'err');
        return;
      }
      adminMe = d.user;
      if ($('#adminName')) $('#adminName').textContent = (d.user.name ? d.user.name + ' — ' : '') + d.user.email;
      if ($('#adminBody')) $('#adminBody').hidden = false;
      loadUsers();
    }).catch(function (err) {
      if (err.status === 401) { setToken(''); location.replace('login.html?next=admin.html'); return; }
      if (err.status === 403) setToken('');
      showMsg(adminMsg, err.message, 'err');
    });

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
    updateNavAuth();
    var mode = document.body.getAttribute('data-auth');
    if (mode === 'login') initLogin();
    else if (mode === 'account') initAccount();
    else if (mode === 'admin') initAdmin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
