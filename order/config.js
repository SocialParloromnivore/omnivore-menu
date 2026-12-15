// セルフ注文の設定（試作）
// ENDPOINT が空のあいだは「デモモード」：注文はこの端末の中だけに保存され、
// 同じ端末で timeline.html を開くと表示される（お店のスプレッドシートには飛ばない）。
window.OMNI_ORDER = {
  ENDPOINT: '',            // Google Apps Script の Web アプリURL（https://script.google.com/macros/s/.../exec）
  SEATS: 8,
  POLL_MS: 4000,           // タイムラインの更新間隔
  // 店主がタイムラインから入れるボタン（売価表 §9：蒸留酒キープボトルは ¥2,000/人）
  STAFF_ITEMS: [
    { name: 'ボトルチャージ', unit: '1人', price: 2000, perSeat: true, emoji: '🍾', desc: 'キープボトル（蒸留酒）を飲むお客様 1人につき ¥2,000。割り物は込み。席を選んだ人数分が入ります。' }
  ],
  // タコス4P以上（売価表：4枚¥1,300、5枚目から+¥300ずつ）
  TACO4: { base: 1300, step: 300, max: 8 },
  // ラーメンのトッピング（売価表 #154：1種¥100）
  TOPPINGS: ['たまご', 'きくらげ', 'バター', 'パクチー', 'きざみにんにく'],
  // 割り物の付く品（addon: true）で選べる飲み方。price は単価への加算額。
  STYLES: [
    { id: 'straight', ja: 'ストレート', price: 0 },
    { id: 'rock',     ja: 'ロック',     price: 0 },
    { id: 'water',    ja: '水割り',     price: 0 },
    { id: 'hot',      ja: 'お湯割り',   price: 0 },
    { id: 'soda',     ja: 'ソーダ割り（ハイボール）', price: 100 },
    { id: 'other',    ja: 'その他の割り物（メモに書いてね）', price: 100 }
  ]
};
