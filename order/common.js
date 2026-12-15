// セルフ注文 共通処理（メニュー読込・送信・デモ保存）
(function () {
  var C = window.OMNI_ORDER;

  // 本番メニュー（../index.html）から IMAGES と MENU をそのまま読む。
  // メニューを更新すれば注文画面も自動で追従する。
  function grab(src, start, endRe) {
    var i = src.indexOf(start);
    if (i < 0) throw new Error('menu not found: ' + start);
    var rest = src.slice(i + start.length - 1);
    var m = rest.search(endRe);
    return rest.slice(0, m + 2);
  }
  C.loadMenu = function () {
    return fetch('../index.html', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (src) {
      var images = Function('return ' + grab(src, 'const IMAGES = {', /\n\};/))();
      var menu = Function('return ' + grab(src, 'const MENU = [', /\n\];/))();
      return { images: images, menu: menu };
    });
  };
  C.plain = function (html) { var d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.trim(); };
  C.isSold = function (name) { return (name || '').indexOf('【欠品中】') !== -1; };
  C.cleanName = function (name) { return C.plain((name || '').replace(/<span style='color:red'>【欠品中】<\/span>\s*/, '')); };

  // ---- デモ保存（ENDPOINT 未設定時） ----
  var DKEY = 'omni_demo_orders_v1';
  function dload() { try { return JSON.parse(localStorage.getItem(DKEY) || '[]'); } catch (e) { return []; } }
  function dsave(a) { localStorage.setItem(DKEY, JSON.stringify(a)); }
  C.demo = !C.ENDPOINT;

  C.sendOrder = function (payload) {
    if (C.demo) {
      var a = dload();
      var id = 'D' + Date.now().toString(36).toUpperCase();
      a.push({ id: id, ts: new Date().toISOString(), seat: payload.seat, items: payload.items, memo: payload.memo || '', status: 'open' });
      dsave(a);
      return Promise.resolve({ ok: true, id: id, demo: true });
    }
    return fetch(C.ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action: 'order' }, payload))
    }).then(function (r) { return r.json(); });
  };
  C.listOrders = function (adminKey) {
    if (C.demo) return Promise.resolve({ ok: true, orders: dload() });
    return fetch(C.ENDPOINT + '?action=list&a=' + encodeURIComponent(adminKey) + '&t=' + Date.now()).then(function (r) { return r.json(); });
  };
  C.setStatus = function (adminKey, id, status) {
    if (C.demo) {
      var a = dload(); a.forEach(function (o) { if (o.id === id) { o.status = status; o.servedTs = new Date().toISOString(); } }); dsave(a);
      return Promise.resolve({ ok: true });
    }
    return fetch(C.ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'status', a: adminKey, id: id, status: status })
    }).then(function (r) { return r.json(); });
  };
  C.clearDemo = function () { dsave([]); };
})();
