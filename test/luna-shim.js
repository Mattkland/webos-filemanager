/* ============================================
   Desktop test shim — fakes the webOS `luna` API
   so app.js runs in a normal browser.
   Service calls become fetch() to /service/<method>.
   Only loaded on the test page, never shipped to the TV.
   ============================================ */
(function () {
  'use strict';

  function b64enc(s) {
    return btoa(unescape(encodeURIComponent(s)));
  }
  function b64dec(s) {
    return decodeURIComponent(escape(atob(s)));
  }

  var fakeLuna = {
    getManager: function () {
      return {
        subscribe: function (opts) {
          // Simulate the service object with methods that call our fake server
          var svc = {};
          ['install', 'list', 'download'].forEach(function (m) {
            svc[m] = function (params, cb) {
              fetch('/service/' + m, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(params || {})
              })
                .then(function (r) { return r.json(); })
                .then(function (res) { cb(res); })
                .catch(function (e) { cb({ ok: false, error: String(e) }); });
            };
          });
          // small delay to mimic real subscribe
          setTimeout(function () {
            if (opts && opts.success) opts.success(svc);
          }, 200);
        }
      };
    },
    application: { exit: function () { /* no-op */ } },
    storage: null
  };

  window.luna = fakeLuna;
  window.__isTestShim = true;

  // Expose base64 helpers app.js might use
  if (!window.btoa) window.btoa = b64enc;
  if (!window.atob) window.atob = b64dec;
})();
