// 首頁：先用本機快取畫出來，再到背景問雲端有沒有新版。
import { svg, TOOL_ICONS } from './icons.js';
import { state, sorted, onChange, applyLook, LOCAL_MODE } from './store.js';

const $ = id => document.getElementById(id);
const q = $('q'), grid = $('grid'), pills = $('pills'), empty = $('empty');
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const icon = v => TOOL_ICONS[v] || !v ? svg(v) : esc(v);
const safeUrl = u => /^https?:\/\//i.test(u) ? u : '#';
const norm = s => s.toLowerCase().normalize('NFKC');

let cat = '';

/* ───── 畫面 ───── */
function render() {
  const keep = document.activeElement?.closest?.('.card')?.dataset.id;
  const items = sorted(state.items);
  const cats = [...new Set([...state.items].sort((a, b) => a.order - b.order).map(t => t.category).filter(Boolean))];
  if (!cats.includes(cat)) cat = '';
  pills.innerHTML = ['', ...cats].map(c => `<button class="pill" type="button" data-cat="${esc(c)}">${esc(c || '全部')}</button>`).join('');
  grid.innerHTML = items.map(t => `<a class="card" href="${esc(safeUrl(t.url))}" data-id="${esc(t.id)}" data-cat="${esc(t.category)}" data-text="${esc(norm(`${t.name} ${t.desc} ${t.category}`))}"${t.newTab ? ' target="_blank" rel="noopener"' : ''}>
<span class="ico">${icon(t.icon)}</span><span class="name">${esc(t.name)}</span><span class="desc">${esc(t.desc)}</span>${t.pinned ? `<span class="pin" role="img" aria-label="已置頂">${svg('pin')}</span>` : ''}</a>`).join('');
  filter();
  if (keep) grid.querySelector(`[data-id="${CSS.escape(keep)}"]`)?.focus();
}

const cards = () => [...grid.children].filter(c => !c.hidden);

function filter() {
  const words = norm(q.value).split(/\s+/).filter(Boolean);
  if (words.length) cat = ''; // 搜尋一律找全部工具
  for (const c of grid.children) {
    c.hidden = (cat && c.dataset.cat !== cat) || !words.every(w => c.dataset.text.includes(w));
    c.classList.remove('first');
  }
  for (const p of pills.children) p.setAttribute('aria-pressed', p.dataset.cat === cat);
  const list = cards();
  if (words.length) list[0]?.classList.add('first'); // 按 Enter 會開這一個
  empty.hidden = list.length > 0;
  if (!list.length) empty.innerHTML = words.length
    ? `<p>找不到「${esc(q.value.trim())}」</p><button class="btn" type="button" data-clear>清除搜尋</button>`
    : '<p>還沒有工具，從右上角的設定新增第一個。</p>';
}

/* ───── 滑鼠與觸控 ───── */
q.addEventListener('input', filter);
pills.addEventListener('click', e => {
  const p = e.target.closest('.pill');
  if (!p) return;
  cat = p.dataset.cat; q.value = ''; filter();
});
empty.addEventListener('click', e => { if (e.target.closest('[data-clear]')) { q.value = ''; filter(); q.focus(); } });

/* ───── 鍵盤 ───── */
function move(from, key) {
  const list = cards(), i = list.indexOf(from);
  if (key === 'ArrowRight') return list[i + 1];
  if (key === 'ArrowLeft') return list[i - 1];
  // 上下：找最近的一列裡，水平位置最接近的那張
  const down = key === 'ArrowDown';
  const rows = list.filter(c => down ? c.offsetTop > from.offsetTop : c.offsetTop < from.offsetTop);
  if (!rows.length) return down ? null : q;
  const top = rows.at(down ? 0 : -1).offsetTop;
  return rows.filter(c => c.offsetTop === top).reduce((a, b) => Math.abs(b.offsetLeft - from.offsetLeft) < Math.abs(a.offsetLeft - from.offsetLeft) ? b : a);
}

addEventListener('keydown', e => {
  // 注音選字中的 Enter、方向鍵屬於輸入法，不能攔
  if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
  const el = document.activeElement, arrow = e.key.startsWith('Arrow');
  if (el === q) {
    if (e.key === 'Enter') {
      const first = cards()[0];
      if (!first || !q.value.trim()) return;
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) open(first.href, '_blank', 'noopener'); else first.click();
    } else if (e.key === 'ArrowDown') { e.preventDefault(); cards()[0]?.focus(); }
    else if (e.key === 'Escape') { if (q.value) { q.value = ''; filter(); } else q.blur(); }
    return;
  }
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === '/' || (e.code === 'Slash' && !e.shiftKey)) { e.preventDefault(); q.focus(); q.select(); }
  else if (arrow && el.classList.contains('card')) {
    e.preventDefault();
    const next = move(el, e.key);
    next?.focus(); next?.scrollIntoView({ block: 'nearest' });
  }
  else if (arrow && (el === document.body || (el.classList.contains('pill') && e.key === 'ArrowDown'))) { e.preventDefault(); cards()[0]?.focus(); }
  else if (e.key === 'Escape' && el.classList.contains('card')) el.blur(); // Enter 交給 <a> 自己處理
});

/* ───── 啟動 ───── */
$('searchIcon').outerHTML = svg('search');
$('open').innerHTML = svg('settings');
applyLook();
render(); // ← 到這裡都不碰網路
onChange(what => { if (what === 'items') render(); });

const manage = () => import('./manage.js');
const cloud = () => import('./cloud.js');
$('open').addEventListener('click', async () => (await manage()).openPanel());

let last = 0;
async function backgroundSync() {
  if (LOCAL_MODE || Date.now() - last < 60_000) return;
  last = Date.now();
  (await cloud()).sync();
}
const idle = window.requestIdleCallback || (fn => setTimeout(fn, 200));
idle(() => { backgroundSync(); manage(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) backgroundSync(); });
addEventListener('online', () => { last = 0; backgroundSync(); });

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
