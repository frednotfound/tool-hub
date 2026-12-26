// 資料與外觀的唯一來源：先讀 localStorage，改動後通知畫面更新。
import { FIREBASE, DEFAULT_TOOLS } from './config.js';

// 所有 github.io 底下的工具共用同一個 localStorage，所以一律加前綴避免撞名。
const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem('toolhub:' + k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem('toolhub:' + k, JSON.stringify(v)); } catch { /* 無痕模式或空間已滿：這次只留在記憶體 */ } };

const emptyPending = () => ({ set: [], del: [], look: false });

function load() {
  const data = read('data', null);
  return {
    items: Array.isArray(data?.items) ? data.items : DEFAULT_TOOLS,
    rev: data?.rev || '',                       // 雲端資料的版本號，用來判斷要不要重新下載
    pending: read('pending', emptyPending()),   // 還沒上傳成功的改動
    look: { theme: 'auto', css: '', sync: true, ...read('look', {}) },
    owner: read('owner', false),                // 這台裝置上次是否確認過有編輯權限
  };
}

export const LOCAL_MODE = !FIREBASE.projectId;
export const state = load();
export let edits = 0; // 每次本機改動 +1，讓同步程式知道上傳途中有沒有新改動

const listeners = new Set();
export const onChange = fn => listeners.add(fn);
const emit = what => listeners.forEach(fn => fn(what));

const saveData = () => write('data', { items: state.items, rev: state.rev });
const savePending = () => write('pending', state.pending);
const saveLook = () => write('look', { ...state.look, ...compileLook(state.look) });

export const canEdit = () => LOCAL_MODE || state.owner;
export const hasPending = () => !LOCAL_MODE && (state.pending.set.length > 0 || state.pending.del.length > 0 || state.pending.look);
export const sorted = items => [...items].sort((a, b) => (b.pinned - a.pinned) || (a.order - b.order));
export const setOwner = v => { state.owner = v; write('owner', v); };

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ───── 工具清單 ───── */

// 所有新增、修改、刪除、排序、復原都走這裡：陣列順序就是顯示順序，並自動算出要上傳哪幾筆。
export function changeItems(next) {
  const before = new Map(state.items.map(t => [t.id, t]));
  const items = next.map((t, order) => ({ ...t, order }));
  const set = new Set(state.pending.set), del = new Set(state.pending.del);
  for (const t of items) {
    if (!same(before.get(t.id), t)) { set.add(t.id); del.delete(t.id); }
    before.delete(t.id);
  }
  for (const id of before.keys()) { del.add(id); set.delete(id); }
  state.items = items;
  if (!LOCAL_MODE) state.pending = { ...state.pending, set: [...set], del: [...del] };
  edits++;
  saveData(); savePending(); emit('items');
}

// 雲端第一次使用時，把目前整份清單列為待上傳。
export function queueEverything() {
  state.pending = { set: state.items.map(t => t.id), del: [], look: state.look.sync };
  edits++; savePending();
}

// 把還沒上傳的本機改動疊在雲端版本上面，兩邊的改動都留得住。
export function overlay(remote) {
  const map = new Map(remote.map(t => [t.id, t]));
  for (const id of state.pending.del) map.delete(id);
  for (const id of state.pending.set) { const t = state.items.find(x => x.id === id); if (t) map.set(id, t); }
  return [...map.values()].sort((a, b) => a.order - b.order);
}

export function applyRemote(items, rev) {
  const changed = !same(items, state.items);
  state.items = items; state.rev = rev;
  saveData();
  if (changed) emit('items');
}
export function setRev(rev) { state.rev = rev; saveData(); }
export function clearPending() { state.pending = emptyPending(); savePending(); }

/* ───── 外觀 ───── */

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const ALIAS = { '--muted': '--text-muted' }; // 色票提取器輸出的名稱

// 解析貼上的 CSS 變數。可以只貼幾行，也可以貼整段 :root { … }，含深色模式那段也認得。
export function parseCss(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = { light: {}, dark: {}, bad: [] };
  const take = (text, into) => {
    for (const line of text.split(/[;\n]/)) {
      const s = line.trim();
      if (!s) continue;
      const m = s.match(/^(--[\w-]+)\s*:\s*(.+)$/);
      if (!m) { out.bad.push(s); continue; }
      const name = ALIAS[m[1]] || m[1], value = m[2].trim();
      const known = COLOR_VARS.includes(name);
      if (/url\(|[<>{}]/i.test(value) || (known && !CSS.supports('color', value))) out.bad.push(s);
      else into[name] = value;
    }
  };
  if (!src.includes('{')) { take(src, out.light); return out; }
  const isDark = s => /prefers-color-scheme:\s*dark|theme=["']?dark|\.dark\b/.test(s);
  let media = '', used = false;
  for (const m of src.matchAll(/([^{}]*)\{|([^{}]*)\}/g)) {
    if (m[1] !== undefined) { media = m[1].includes('@') ? m[1] : media + ' ' + m[1]; continue; }
    if (m[2].trim()) { const dark = isDark(media); if (dark || !used) take(m[2], dark ? out.dark : out.light); if (!dark) used = true; media = media.includes('@') ? media : ''; }
    else media = '';
  }
  return out;
}
const COLOR_VARS = ['--bg', '--surface', '--surface-hover', '--border', '--text', '--text-muted', '--accent', '--accent-subtle', '--on-accent'];

// 任何 CSS 顏色 → [r, g, b]
const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
function rgb(name) {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  document.documentElement.append(probe);
  ctx.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}
const lum = c => c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + .05) / (y + .05); };

function compileLook(look) { const { light, dark } = parseCss(look.css); return { light, dark }; }

let applied = [];
export function applyLook() {
  const root = document.documentElement, { light, dark } = compileLook(state.look);
  const theme = state.look.theme === 'auto' ? (darkQuery.matches ? 'charcoal' : 'warm') : state.look.theme;
  const useDark = state.look.theme === 'auto' ? darkQuery.matches : ['charcoal', 'ink'].includes(theme);
  root.dataset.theme = theme;
  applied.forEach(n => root.style.removeProperty(n));
  const vars = { ...light, ...(useDark ? dark : {}) };
  applied = Object.keys(vars);
  for (const n of applied) root.style.setProperty(n, vars[n]);
  const bg = rgb('--bg');
  root.style.colorScheme = lum(bg) < .2 ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = `rgb(${bg})`;
}
darkQuery.addEventListener('change', applyLook);

export function changeLook(patch) {
  Object.assign(state.look, patch);
  if (!canEdit()) state.look.sync = false; // 訪客改的外觀只留在自己的裝置
  saveLook(); applyLook();
  if (!LOCAL_MODE) { state.pending.look = state.look.sync; edits++; savePending(); }
  emit('look');
}
export function applyRemoteLook({ theme, css }) {
  if (!state.look.sync || !theme || (theme === state.look.theme && css === state.look.css)) return;
  Object.assign(state.look, { theme, css });
  saveLook(); applyLook(); emit('look');
}

// 同一台電腦開了兩個分頁時，另一頁的改動直接跟上。
addEventListener('storage', e => {
  if (e.key && !e.key.startsWith('toolhub:')) return;
  Object.assign(state, load()); edits++; // 讓這一頁正在跑的同步重來，才不會用舊資料蓋掉另一頁的改動
  applyLook(); emit('items'); emit('look');
});
