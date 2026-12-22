/* ============================================
   Matts Files — App Logic
   File manager + IPK installer for webOS TVs.
   No frameworks, keyboard-first for the remote.
   webOS 4.x compatible (Chromium 53, ES5-safe).
   ============================================ */

(function () {
  'use strict';

  var SERVICE_ID = 'org.mattkland.webosfilemgr.service';
  var RECENT_KEY = 'mattsfiles.recent';

  // ============ STATE ============
  var state = {
    service: null,
    connected: false,
    view: 'install',
    usbPath: '/media/',
    usbStack: [],        // breadcrumb stack of paths
    recent: []
  };

  // ============ HELPERS ============
  var $ = function (id) { return document.getElementById(id); };

  function loadRecent() {
    try {
      var raw = luna && luna.storage ? null : null;
    } catch (e) {}
    try {
      var r = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(r)) state.recent = r;
    } catch (e) { state.recent = []; }
  }

  function saveRecent() {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(state.recent.slice(0, 30))); } catch (e) {}
  }

  function addRecent(name, size, url, ok) {
    // remove duplicate by name
    state.recent = state.recent.filter(function (r) { return r.name !== name; });
    state.recent.unshift({
      name: name, size: size || 0, url: url || '', ok: !!ok,
      date: new Date().toISOString()
    });
    saveRecent();
    if (state.view === 'recent') renderRecent();
  }

  function fmtSize(n) {
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  // ============ SERVICE ============
  function connectService() {
    var el = $('svc-status');
    el.textContent = 'service: connecting…';
    if (!luna || !luna.getManager) {
      el.textContent = 'service: unavailable (luna missing)';
      el.className = 'err';
      return;
    }
    luna.getManager().subscribe({
      service: SERVICE_ID,
      success: function (obj) {
        state.service = obj;
        state.connected = true;
        el.textContent = 'service: connected ✓';
        el.className = 'ok';
      },
      failure: function (err) {
        el.textContent = 'service: not found';
        el.className = 'err';
        // Re-try a few times (service may still be starting)
        setTimeout(connectService, 1500);
      }
    });
  }

  function svcCall(method, params, cb) {
    if (!state.service) {
      cb({ error: 'service not connected' });
      return;
    }
    state.service[method](params, cb);
  }

  // ============ LOG ============
  function logLine(text, cls) {
    var log = $('log');
    log.classList.add('show');
    var span = document.createElement('span');
    if (cls) span.className = cls;
    span.textContent = text + '\n';
    log.appendChild(span);
    log.scrollTop = log.scrollHeight;
  }

  function clearLog() {
    var log = $('log');
    log.innerHTML = '';
    log.classList.remove('show');
  }

  // ============ INSTALL ============
  function installFromUrl(downloadOnly) {
    var url = $('url-input').value.trim();
    if (!url) {
      logLine('Enter an IPK URL first.', 'err');
      $('url-input').focus();
      return;
    }
    if (!state.connected) {
      logLine('Service not connected yet — try again in a moment.', 'err');
      return;
    }

    var name = url.split('/').filter(Boolean).pop() || 'download.ipk';
    logLine('▶ ' + (downloadOnly ? 'Downloading…' : 'Downloading + Installing…'));
    logLine('  ' + url);

    var btn = $('btn-install');
    btn.disabled = true;
    btn.textContent = 'Working…';

    // Step 1: download
    svcCall('download', { url: url, name: name }, function (res) {
      if (!res || !res.ok) {
        logLine('✖ Download failed.', 'err');
        if (res && res.output) logLine(String(res.output), 'err');
        if (res && res.error) logLine(res.error, 'err');
        addRecent(name, 0, url, false);
        resetBtn();
        return;
      }
      logLine('✓ Downloaded ' + name + ' (' + fmtSize(res.size) + ')', 'ok');

      if (downloadOnly) {
        addRecent(name, res.size, url, true);
        logLine('Done. (download only)', 'ok');
        resetBtn();
        return;
      }

      // Step 2: install
      logLine('▶ Installing…');
      svcCall('install', { path: res.path }, function (res2) {
        if (res2 && res2.ok) {
          logLine('✔ INSTALLED: ' + name, 'ok');
          addRecent(name, res.size, url, true);
        } else {
          logLine('✖ Install failed (exit ' + (res2 && res2.code) + ').', 'err');
          if (res2 && res2.output) logLine(String(res2.output), 'err');
          addRecent(name, res.size, url, false);
        }
        resetBtn();
      });
    });
  }

  function resetBtn() {
    var btn = $('btn-install');
    btn.disabled = false;
    btn.textContent = 'Download + Install';
  }

  // ============ USB / LOCAL BROWSING ============
  function browse(dir) {
    if (!dir) dir = state.usbPath;
    state.usbPath = dir;
    renderUsbCrumbs();
    var list = $('usb-list');
    list.innerHTML = '<div class="empty">Loading…</div>';

    if (!state.connected) {
      list.innerHTML = '<div class="empty">Service not connected. Can’t list files yet.</div>';
      return;
    }

    svcCall('list', { path: dir }, function (res) {
      if (!res || !res.ok || !res.entries) {
        list.innerHTML = '<div class="empty">Could not open this folder.</div>';
        return;
      }
      var entries = res.entries || [];
      // sort: dirs first, then alpha
      entries.sort(function (a, b) {
        if (a.dir && !b.dir) return -1;
        if (!a.dir && b.dir) return 1;
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      });

      if (!entries.length) {
        list.innerHTML = '<div class="empty">Empty folder.</div>';
        return;
      }

      list.innerHTML = '';
      entries.forEach(function (e, i) {
        var item = document.createElement('div');
        item.className = 'fitem' + (e.name.indexOf('.ipk') !== -1 ? ' ipk' : '');
        item.setAttribute('data-path', e.path);
        item.setAttribute('data-dir', e.dir ? '1' : '0');

        var ico = document.createElement('span');
        ico.className = 'fico';
        ico.textContent = e.dir ? '📁' : (e.name.indexOf('.ipk') !== -1 ? '📦' : '📄');

        var name = document.createElement('span');
        name.className = 'fname';
        name.textContent = e.name;

        item.appendChild(ico);
        item.appendChild(name);

        item.addEventListener('click', function () {
          if (e.dir) {
            browse(e.path);
          } else if (e.name.indexOf('.ipk') !== -1) {
            installLocalIpk(e.path, e.name);
          } else {
            logLine('Only .ipk files can be installed. ' + e.name, 'err');
          }
        });

        list.appendChild(item);
      });
    });
  }

  function installLocalIpk(ipkPath, name) {
    var url = '(local) ' + ipkPath;
    logLine('▶ Installing ' + name + '…');
    var btn = $('btn-install');
    btn.disabled = true;
    btn.textContent = 'Installing…';

    svcCall('install', { path: ipkPath }, function (res) {
      if (res && res.ok) {
        logLine('✔ INSTALLED: ' + name, 'ok');
        addRecent(name, 0, url, true);
      } else {
        logLine('✖ Install failed (exit ' + (res && res.code) + ').', 'err');
        if (res && res.output) logLine(String(res.output), 'err');
        addRecent(name, 0, url, false);
      }
      resetBtn();
    });
  }

  function renderUsbCrumbs() {
    var crumbs = $('usb-crumbs');
    crumbs.innerHTML = '';
    // Build crumbs from path segments relative to /media
    var parts = state.usbPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    var acc = '';
    // root crumb
    var root = document.createElement('span');
    root.className = 'crumb' + (parts.length === 0 ? ' here' : '');
    root.textContent = '/media';
    root.addEventListener('click', function () { browse('/media/'); });
    crumbs.appendChild(root);

    for (var i = 0; i < parts.length; i++) {
      acc += '/' + parts[i];
      var sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = '›';
      crumbs.appendChild(sep);

      var c = document.createElement('span');
      c.className = 'crumb' + (i === parts.length - 1 ? ' here' : '');
      c.textContent = parts[i];
      c.addEventListener('click', (function (p) { return function () { browse(p + '/'); }; })(acc));
      crumbs.appendChild(c);
    }
  }

  // ============ RECENT ============
  function renderRecent() {
    var list = $('recent-list');
    list.innerHTML = '';
    if (!state.recent.length) {
      list.innerHTML = '<div class="empty">Nothing installed yet. Go grab an IPK!</div>';
      return;
    }
    state.recent.forEach(function (r) {
      var item = document.createElement('div');
      item.className = 'recent-item';

      var name = document.createElement('span');
      name.className = 'rname';
      name.textContent = r.name;

      var badge = document.createElement('span');
      badge.className = 'badge ' + (r.ok ? 'ok' : 'err');
      badge.textContent = r.ok ? 'installed' : 'failed';

      var size = document.createElement('span');
      size.className = 'rsize';
      size.textContent = fmtSize(r.size);

      var date = document.createElement('span');
      date.className = 'rdate';
      date.textContent = fmtDate(r.date);

      item.appendChild(name);
      item.appendChild(badge);
      item.appendChild(size);
      item.appendChild(date);

      item.addEventListener('click', function () {
        // Re-run install if it has a URL
        if (r.url && r.url.indexOf('http') === 0) {
          switchView('install');
          $('url-input').value = r.url;
          installFromUrl(false);
        } else {
          logLine('Re-install: ' + r.name + ' (local file may no longer exist)', 'err');
        }
      });

      list.appendChild(item);
    });
  }

  // ============ VIEW SWITCHING ============
  function switchView(name) {
    state.view = name;
    // tabs
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-view') === name);
    }
    // views
    var views = document.querySelectorAll('.view');
    for (var j = 0; j < views.length; j++) {
      views[j].classList.toggle('active', views[j].id === 'view-' + name);
    }
    // title
    var titles = {
      install: ['Install IPK', 'download a file from a URL, then install it'],
      usb: ['USB / Local', 'browse shared folders & install .ipk files'],
      recent: ['Recent', 'apps you installed or downloaded']
    };
    $('vt-text').textContent = titles[name][0];
    $('vt-sub').textContent = titles[name][1];

    // lazy-load data for each view
    if (name === 'usb') {
      if (!state.usbStack.length) state.usbStack = ['/media/'];
      browse(state.usbPath);
    } else if (name === 'recent') {
      renderRecent();
    }
  }

  // ============ KEYBOARD (TV remote) ============
  function onKeyDown(e) {
    // Don't hijack when typing in the URL field
    var typing = document.activeElement && document.activeElement.id === 'url-input';

    if (state.view === 'install') {
      if (e.key === 'Enter' && !typing) {
        e.preventDefault();
        installFromUrl(false);
      }
      return;
    }

    // Arrow navigation in list views
    var items;
    if (state.view === 'usb') {
      items = document.querySelectorAll('#usb-list .fitem');
    } else if (state.view === 'recent') {
      items = document.querySelectorAll('#recent-list .recent-item');
    } else {
      return;
    }
    if (!items.length) return;

    var idx = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].classList.contains('selected')) { idx = i; break; }
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      for (var k = 0; k < items.length; k++) items[k].classList.remove('selected');
      if (e.key === 'ArrowDown') idx = (idx + 1) % items.length;
      else idx = (idx - 1 + items.length) % items.length;
      items[idx].classList.add('selected');
      items[idx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (idx >= 0 && items[idx]) items[idx].click();
    } else if (e.key === 'Backspace' && state.view === 'usb') {
      e.preventDefault();
      // go up a level
      var cur = state.usbPath;
      if (cur.indexOf('/media/') === 0) {
        var up = cur.replace(/\/[^\/]+\/?$/, '/');
        if (up !== cur) browse(up);
      }
    }
  }

  // ============ INIT ============
  function init() {
    loadRecent();

    // tabs
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        switchView(this.getAttribute('data-view'));
      });
    }

    // install buttons
    $('btn-install').addEventListener('click', function () { installFromUrl(false); });
    $('btn-download-only').addEventListener('click', function () { installFromUrl(true); });
    $('btn-clear-log').addEventListener('click', clearLog);

    // keyboard
    document.addEventListener('keydown', onKeyDown);

    // connect service
    connectService();

    // start on install view
    switchView('install');
    $('url-input').focus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
