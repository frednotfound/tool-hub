// Firebase 專案設定（沿用你 RSS 閱讀器與分帳小幫手的同一個專案）。
// 這組 apiKey 本來就是公開的識別碼，不是密碼；真正的把關在 firestore.rules。
// 把 projectId 留空 → 「本機模式」：不登入、不同步，資料只存在這台裝置。
export const FIREBASE = {
  apiKey: 'AIzaSyAPTQvLda3gvcqpdSekR3AVytly9ew8Aak',
  authDomain: 'splitit-59961.firebaseapp.com',
  projectId: 'splitit-59961',
  appId: '1:264638858696:web:0f577cc4356c493852ecfd',
};

// 第一次開啟（還沒有快取、雲端也還沒有資料）時顯示的工具。
// 之後都在網頁右上角的設定裡增刪改，不用再動這個檔案。
const site = 'https://frednotfound.github.io/';
export const DEFAULT_TOOLS = [
  ['pdf',      'PDF 工作台',   'PDF-editor/',        '檔案處理', '合併、拆分、簽名、壓縮', 'files'],
  ['md2pdf',   'md2pdf',       'md_to_pdf/',         '檔案處理', 'Markdown 轉 PDF',        'file-type'],
  ['photo',    '照片轉檔',     'Photo-converter/',   '檔案處理', 'HEIC 轉檔與壓縮',        'image'],
  ['fx',       '匯率換算',     'Exchange-rate/',     '生活工具', '即時多幣別',             'arrow-left-right'],
  ['split',    '分帳小幫手',   'Split-the-check/',   '生活工具', '旅遊與聚餐分帳',         'receipt-text'],
  ['rss',      'RSS 閱讀器',   'rss-reader/',        '生活工具', '訂閱文章集中看',         'rss'],
  ['prompter', '錄音室提詞器', 'song_teleprompter/', '影音創作', '錄唱時看歌詞',           'captions'],
  ['room',     '駐波測量',     'room-modes/',        '影音創作', '找出房間的低頻問題',     'audio-waveform'],
  ['palette',  '色票提取器',   'palette_extractor/', '影音創作', '照片轉成 CSS 配色',      'palette'],
  ['wall',     '大字桌布',     'Wallpaper-Gen/',     '影音創作', '文字桌布產生器',         'type'],
  ['refdesk',  'Ref-Desk',     'Ref-hub/',           '學習研究', '文獻與書目管理',         'library'],
  ['tcm',      '中藥藥物學',   'tcm-herbs/',         '學習研究', '中藥查詢與複習',         'leaf'],
  ['cabinet',  '桌遊典藏室',   'game_cabinet/',      '桌遊',     '從櫃子挑一盒來玩',       'dices'],
  ['avalon',   '阿瓦隆',       'avalon_cardless/',   '桌遊',     '5–10 人面對面',          'crown'],
  ['wire',     '最後一線',     'TimeBomb_cardless/', '桌遊',     '4–8 人剪線推理',         'bomb'],
].map(([id, name, path, category, desc, icon], order) =>
  ({ id, name, url: site + path, category, desc, icon, newTab: true, pinned: false, order }));
