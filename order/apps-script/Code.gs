/**
 * omnivore セルフ注文 受け口（Google Apps Script / スプレッドシートに紐づけて使う）
 *
 * 使い方
 *  1. 注文用スプレッドシートを開き「拡張機能 → Apps Script」にこのファイルを丸ごと貼る
 *  2. 関数 setup を一度だけ実行（シート「注文」と合言葉2つを作る。合言葉はシート「設定」に出る）
 *  3. 「デプロイ → 新しいデプロイ → ウェブアプリ」実行ユーザー=自分、アクセス=全員 でデプロイ
 *  4. 出てきた /exec のURLを order/config.js の ENDPOINT に入れる
 *
 * 合言葉
 *  ORDER_KEY … お客様用QRのURLに入れる（?k=…）。無いと注文を受け付けない
 *  ADMIN_KEY … 店主のタイムラインURLに入れる（?a=…）。注文一覧の閲覧・提供済み操作に必要
 *  ACCEPT    … 'on' / 'off'。off にするとセルフ注文を止められる
 */
var SHEET = '注文';
var HEAD = ['受付日時', '注文ID', '席', '品名', '単位', '飲み方', '単価', '数量', '小計', 'メモ', '状態', '提供日時', '添え物', 'お客様名', '入力'];

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  if (sh.getLastRow() === 0) { sh.appendRow(HEAD); sh.setFrozenRows(1); }
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('ORDER_KEY')) p.setProperty('ORDER_KEY', rand_(10));
  if (!p.getProperty('ADMIN_KEY')) p.setProperty('ADMIN_KEY', rand_(16));
  if (!p.getProperty('ACCEPT')) p.setProperty('ACCEPT', 'on');
  var st = ss.getSheetByName('設定') || ss.insertSheet('設定');
  st.clear();
  st.getRange(1, 1, 3, 2).setValues([
    ['ORDER_KEY（お客様QR用）', p.getProperty('ORDER_KEY')],
    ['ADMIN_KEY（店主タイムライン用）', p.getProperty('ADMIN_KEY')],
    ['ACCEPT', p.getProperty('ACCEPT')]
  ]);
}

function rand_(n) {
  var c = 'abcdefghijkmnpqrstuvwxyz23456789', s = '';
  for (var i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length));
  return s;
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

function doGet(e) {
  var q = e.parameter || {};
  if (q.action === 'list') {
    if (q.a !== prop_('ADMIN_KEY')) return out_({ ok: false, error: 'key' });
    return out_({ ok: true, orders: list_(), accept: prop_('ACCEPT') !== 'off' });
  }
  return out_({ ok: true, service: 'omnivore-order' });
}

function doPost(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'bad' }); }
  if (d.action === 'status') return out_(status_(d));
  if (d.action === 'staff') return out_(order_(d));
  if (d.action === 'garnish') return out_(garnish_(d));
  if (d.action === 'accept') return out_(accept_(d));
  return out_(order_(d));
}

function order_(d) {
  // 店主がタイムラインから入れる注文（ボトルチャージなど）は ADMIN_KEY で受ける
  var staff = d.action === 'staff';
  if (staff) { if (d.a !== prop_('ADMIN_KEY')) return { ok: false, error: 'key' }; }
  else {
  if (d.k !== prop_('ORDER_KEY')) return { ok: false, error: 'key' };
  if (prop_('ACCEPT') === 'off') return { ok: false, error: 'closed' };
  }
  // 席は「5」や「5・6」（複数席まとめて注文）
  var seat = String(d.seat || '');
  if (!/^[1-8](・[1-8]){0,7}$/.test(seat)) return { ok: false, error: 'seat' };
  var items = (d.items || []).slice(0, 30).filter(function (i) { return i && i.name; });
  if (!items.length) return { ok: false, error: 'empty' };
  // 同じ席からの連打を防ぐ（10秒に1回まで）
  var cache = CacheService.getScriptCache(), ck = 'seat' + seat;
  if (!staff) { if (cache.get(ck)) return { ok: false, error: 'busy' }; cache.put(ck, '1', 10); }
  var name = String(d.name || '').slice(0, 40);
  var done = staff && !!d.served; // 店主入力で「もう出した」にチェックしたとき

  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET);
    var now = new Date();
    var id = (staff ? 'S' : 'O') + Utilities.formatDate(now, 'Asia/Tokyo', 'MMdd-HHmmss') + '-' + seat;
    var memo = String(d.memo || '').slice(0, 200);
    var rows = items.map(function (i, n) {
      var qty = Math.max(1, Math.min(10, parseInt(i.qty, 10) || 1));
      var price = Math.max(0, parseInt(i.price, 10) || 0);
      return [now, id, seat, String(i.name).slice(0, 80), String(i.unit || '').slice(0, 20), String(i.style || '').slice(0, 40),
        price, qty, price * qty, n === 0 ? memo : '', done ? '提供済' : '未提供', done ? now : '', '', name, staff ? '店主' : 'お客様'];
    });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEAD.length).setValues(rows);
    return { ok: true, id: id };
  } finally { lock.releaseLock(); }
}

function list_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET);
  var n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  var start = Math.max(2, sh.getLastRow() - 399); // 直近400行だけ見る
  var v = sh.getRange(start, 1, sh.getLastRow() - start + 1, HEAD.length).getValues();
  var since = Date.now() - 14 * 3600 * 1000; // 直近14時間
  var map = {}, order = [];
  v.forEach(function (r) {
    var t = r[0] instanceof Date ? r[0] : new Date(r[0]);
    if (t.getTime() < since) return;
    var id = r[1];
    if (!map[id]) { map[id] = { id: id, ts: t.toISOString(), seat: String(r[2]), items: [], memo: '', status: 'served', name: r[13] || '', staff: r[14] === '店主' }; order.push(id); }
    var o = map[id];
    o.items.push({ name: r[3], unit: r[4], style: r[5], price: r[6], qty: r[7], garnish: r[12] || '' });
    if (r[9]) o.memo = r[9];
    if (r[10] === '未提供') o.status = 'open';
  });
  return order.map(function (id) { return map[id]; });
}

function status_(d) {
  if (d.a !== prop_('ADMIN_KEY')) return { ok: false, error: 'key' };
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET);
    var last = sh.getLastRow(); if (last < 2) return { ok: true };
    var start = Math.max(2, last - 399);
    var ids = sh.getRange(start, 2, last - start + 1, 1).getValues();
    var served = d.status === 'served', now = new Date();
    ids.forEach(function (r, i) {
      if (r[0] === d.id) sh.getRange(start + i, 11, 1, 2).setValues([[served ? '提供済' : '未提供', served ? now : '']]);
    });
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// 店主がタイムラインで付ける添え物（ライム・レモン・オレンジ）。注文内の何品目か(idx)で行を特定
function garnish_(d) {
  if (d.a !== prop_('ADMIN_KEY')) return { ok: false, error: 'key' };
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET);
    var last = sh.getLastRow(); if (last < 2) return { ok: true };
    var start = Math.max(2, last - 399);
    var ids = sh.getRange(start, 2, last - start + 1, 1).getValues(), n = 0;
    for (var i = 0; i < ids.length; i++) {
      if (ids[i][0] !== d.id) continue;
      if (n === d.idx) { sh.getRange(start + i, 13).setValue(String(d.garnish || '').slice(0, 40)); break; }
      n++;
    }
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// タイムラインからセルフ注文の受付を止める／再開する
function accept_(d) {
  if (d.a !== prop_('ADMIN_KEY')) return { ok: false, error: 'key' };
  PropertiesService.getScriptProperties().setProperty('ACCEPT', d.on ? 'on' : 'off');
  return { ok: true, accept: !!d.on };
}
