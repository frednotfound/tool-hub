// 設定面板：工具增刪改排序、外觀、備份。平常不會用到，所以首頁畫完後才載入。
import { svg, TOOL_ICONS } from './icons.js';
import { esc, icon } from './app.js';
import * as store from './store.js';
import * as cloud from './cloud.js';

const { state } = store;
const THEMES = [['auto', '跟隨系統'], ['warm', '暖灰白'], ['paper', '米白紙'], ['charcoal', '炭灰'], ['ink', '夜墨']];

const panel = document.createElement('dialog');
panel.className = 'panel';
panel.setAttribute('aria-labelledby', 'panelTitle');
document.body.append(panel);

let tab = 'tools', editing = null, dirty = false, uid = '', problem = '';
const $ = s => panel.querySelector(s);
const byOrder = () => [...state.items].sort((a, b) => a.order - b.order);

/* ───── 開關 ───── */
export function openPanel() {
  editing = null; dirty = false; problem = '';
  draw(); panel.showModal();
  if (!store.LOCAL_MODE) cloud.loadAuth().then(refreshUser, () => {}); // 先備好，按登入時才不會被擋彈窗
}
async function refreshUser() {
  const user = await cloud.currentUser().catch(() => null);
  const next = user?.uid || '';
  if (next !== uid) { uid = next; if (!editing) draw(); }
}
// 關閉鈕、Esc、點遮罩、返回鍵都走這裡；有沒存的內容會先問
function leave(close) {
  if (editing && dirty) return askDiscard(close);
  if (editing) { editing = null; draw(); if (!close) return; }
  if (close) panel.close();
}
panel.addEventListener('cancel', e => { e.preventDefault(); leave(!editing); });
// Chrome 連按 Esc 時會跳過 cancel 直接關閉，所以按鍵也要自己攔
panel.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); leave(!editing); } });
panel.addEventListener('pointerdown', e => { if (e.target === panel && e.clientX < panel.getBoundingClientRect().left) leave(true); });

function askDiscard(close) {
  const foot = $('.foot');
  foot.innerHTML = '<span class="say" role="alert">修改還沒儲存</span><button class="btn quiet" type="button">放棄</button><button class="btn main" type="button">繼續編輯</button>';
  const [drop, stay] = foot.querySelectorAll('button');
  drop.onclick = () => { dirty = false; leave(close); };
  stay.onclick = () => { foot.innerHTML = formFoot(); $('#f [name=name]').focus(); };
  stay.focus();
}

/* ───── 外框 ───── */
function draw() {
  const scroll = $('.body')?.scrollTop || 0;
  panel.innerHTML = `<header>
    ${editing ? `<button class="icon-btn back" type="button" data-act="back" aria-label="返回">${svg('arrow-left')}</button>` : ''}
    <h2 id="panelTitle">${editing ? (editing.isNew ? '新增工具' : '編輯工具') : '設定'}</h2>
    <button class="icon-btn" type="button" data-act="close" aria-label="關閉">${svg('x')}</button></header>
    ${editing ? formView() : `<div class="body">
      <div class="seg" role="tablist"><button type="button" role="tab" data-tab="tools" aria-selected="${tab === 'tools'}">工具</button><button type="button" role="tab" data-tab="look" aria-selected="${tab === 'look'}">外觀</button></div>
      ${tab === 'tools' ? toolsView() : lookView()}</div>`}`;
  if (editing) setupForm(); else { $('.body').scrollTop = scroll; if (tab === 'look') setupLook(); }
}

panel.addEventListener('click', e => {
  const b = e.target.closest('[data-act],[data-tab],[data-edit]');
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; draw(); $(`[data-tab=${tab}]`).focus(); }
  else if (b.dataset.edit) startEdit(state.items.find(t => t.id === b.dataset.edit));
  else actions[b.dataset.act]?.(b);
});

const actions = {
  close: () => leave(true),
  back: () => leave(false),
  add: () => startEdit(null),
  async signin(b) {
    b.disabled = true; problem = '';
    try { await cloud.signIn(); }
    catch (e) {
      const c = e.code || e.kind;
      if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(c))
        problem = c === 'auth/popup-blocked' ? '登入視窗被瀏覽器擋下，請允許彈出視窗後再按一次。'
          : c === 'auth/unauthorized-domain' ? '這個網址還沒加入 Firebase 的「授權網域」。'
          : '連不上 Google 登入，請檢查網路後再試一次。';
    }
    uid = (await cloud.currentUser().catch(() => null))?.uid || '';
    draw();
  },
  async recheck(b) {
    b.disabled = true; problem = '';
    try { if (!await cloud.checkOwner()) problem = '還是沒有權限。規則發布後大約要等一分鐘才生效。'; }
    catch { problem = '連不上雲端，請檢查網路後再試一次。'; }
    draw();
  },
  async signout() { problem = ''; await cloud.signOut().catch(() => {}); uid = ''; draw(); },
  async copyuid() { try { await navigator.clipboard.writeText(uid); toast('已複製 UID'); } catch { toast('無法自動複製，請長按選取'); } },
  export: exportJson,
  import: () => $('#file').click(),
  clearcss() { $('#css').value = ''; $('#css').dispatchEvent(new Event('input')); },
};

/* ───── 工具清單 ───── */
function toolsView() {
  if (!store.canEdit()) return `<section class="box">${uid
    ? `<p>這個帳號還沒有編輯權限。</p><p class="note">把下面這串 UID 貼進 Firestore 規則的 <b>toolHubOwner</b>，發布後按「重新檢查」。</p>
       <code class="uid">${esc(uid)}</code><div class="row"><button class="btn main" type="button" data-act="recheck">重新檢查</button><button class="btn" type="button" data-act="copyuid">複製 UID</button><button class="btn quiet" type="button" data-act="signout">登出</button></div>`
    : `<p>登入後才能新增、修改或排序工具。</p><button class="btn main" type="button" data-act="signin">用 Google 登入</button>`}
    ${problem ? `<p class="note bad" role="alert" style="margin-top:12px">${problem}</p>` : ''}</section>`;

  const list = byOrder();
  return `<section><button class="btn main" type="button" data-act="add">${svg('plus')}新增工具</button>
    ${list.length ? `<ul class="list" id="list">${list.map(t => `<li data-id="${esc(t.id)}">
      <button class="grip" type="button" aria-label="拖曳或用上下鍵調整「${esc(t.name)}」的順序">${svg('grip-vertical')}</button>
      <button class="edit" type="button" data-edit="${esc(t.id)}"><span class="ico">${icon(t.icon)}</span><span class="name">${esc(t.name)}</span><span class="cat">${t.pinned ? svg('pin') : ''}${esc(t.category)}</span></button></li>`).join('')}</ul>` : ''}</section>
    <section><h3 class="legend">備份</h3><div class="row"><button class="btn" type="button" data-act="export">匯出 JSON</button><button class="btn" type="button" data-act="import">匯入 JSON</button></div>
      <input id="file" type="file" accept=".json,application/json" hidden></section>
    <section class="row"><span class="note" id="sync" style="flex:1">${syncText()}</span>${store.LOCAL_MODE ? '' : '<button class="btn quiet" type="button" data-act="signout">登出</button>'}</section>`;
}

function syncText() {
  if (store.LOCAL_MODE) return '本機模式：資料只存在這台裝置';
  const wait = store.hasPending();
  switch (cloud.status) {
    case 'busy': return '同步中…';
    case 'signin': return '登入已過期，請登出後重新登入，改動會保留';
    case 'denied': return '雲端拒絕寫入，請檢查 Firestore 規則';
    case 'offline': return wait ? '目前離線，改動已存在這台裝置，連線後自動上傳' : '目前離線';
    default: return wait ? '等待上傳…' : '已同步到雲端';
  }
}
cloud.onStatus(() => { const el = $('#sync'); if (el) el.textContent = syncText(); });

// 存檔：先更新畫面和本機，再到背景上傳
function save(items) { store.changeItems(items); if (!editing) draw(); cloud.sync(); }
function saveWithUndo(items, text) {
  const before = byOrder();
  save(items);
  toast(text, () => save(before));
}

/* ───── 排序：拖曳（滑鼠、觸控共用）與鍵盤上下鍵 ───── */
// 以現有資料為準、畫面只提供順序：拖曳途中才同步進來的工具不在畫面上，不能當成被刪除
const readOrder = () => { const at = new Map([...$('#list').children].map((li, i) => [li.dataset.id, i])); return byOrder().sort((a, b) => (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9)); };
panel.addEventListener('pointerdown', e => {
  const grip = e.target.closest('.grip');
  if (!grip || e.button) return;
  const li = grip.closest('li'), body = $('.body');
  let y = e.clientY, moved = false, frame;
  const grab = y - li.getBoundingClientRect().top;
  grip.setPointerCapture(e.pointerId);
  li.classList.add('drag');
  const place = () => { // 只移動旁邊的項目，被拖的那個不能搬動，否則瀏覽器會中斷拖曳
    const box = body.getBoundingClientRect();
    if (moved && y < box.top + 64) body.scrollTop -= 8; else if (moved && y > box.bottom - 64) body.scrollTop += 8; // 拖到邊緣自動捲動
    li.style.transform = '';
    let top = li.getBoundingClientRect().top;
    const mid = y - grab + li.offsetHeight / 2;
    const prev = li.previousElementSibling, next = li.nextElementSibling;
    if (prev && mid < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { li.after(prev); top = li.getBoundingClientRect().top; }
    else if (next && mid > next.getBoundingClientRect().top + next.offsetHeight / 2) { li.before(next); top = li.getBoundingClientRect().top; }
    li.style.transform = `translateY(${y - grab - top}px)`;
    frame = requestAnimationFrame(place);
  };
  frame = requestAnimationFrame(place);
  const onMove = ev => { if (Math.abs(ev.clientY - e.clientY) > 4) moved = true; y = ev.clientY; };
  const end = () => {
    cancelAnimationFrame(frame);
    grip.removeEventListener('pointermove', onMove);
    li.classList.remove('drag'); li.style.transform = '';
    commitOrder(li.dataset.id);
  };
  grip.addEventListener('pointermove', onMove);
  grip.addEventListener('lostpointercapture', end, { once: true });
});
panel.addEventListener('keydown', e => {
  const grip = e.target.closest?.('.grip');
  if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const li = grip.closest('li');
  if (e.key === 'ArrowUp') li.previousElementSibling?.before(li); else li.nextElementSibling?.after(li);
  commitOrder(li.dataset.id);
});
function commitOrder(id) {
  const next = readOrder();
  if (next.some((t, i) => t.id !== byOrder()[i].id)) save(next); else draw();
  $(`#list [data-id="${CSS.escape(id)}"] .grip`)?.focus();
}

/* ───── 新增／編輯表單 ───── */
function startEdit(tool) {
  editing = tool ? { ...tool } : { id: crypto.randomUUID().slice(0, 8), name: '', url: '', category: '', desc: '', icon: 'globe', newTab: true, pinned: false, isNew: true };
  dirty = false; draw();
  if (editing.isNew) $('#f [name=name]').focus(); else $('.back').focus();
}
const formFoot = () => `${editing.isNew ? '' : '<button class="btn quiet danger" type="button" data-act="remove">刪除</button>'}<button class="btn main" type="submit" form="f">儲存</button>`;
function formView() {
  const t = editing, cats = [...new Set(byOrder().map(x => x.category).filter(Boolean))];
  const text = (label, name, max, extra = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(t[name])}" maxlength="${max}" autocomplete="off" ${extra}></label>`;
  return `<form class="body" id="f" novalidate>
    ${text('名稱', 'name', 40)}
    ${text('網址', 'url', 500, 'inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://"')}
    ${text('分類', 'category', 20, 'list="cats"')}<datalist id="cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    ${text('一行說明', 'desc', 60)}
    <div class="field"><label><span class="legend">圖示（選一個，或直接輸入 Emoji）</span><input name="icon" value="${esc(t.icon)}" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <div class="icons">${Object.keys(TOOL_ICONS).map(n => `<button type="button" data-icon="${n}" aria-label="${n}" title="${n}" aria-pressed="${n === t.icon}">${svg(n)}</button>`).join('')}</div></div>
    <div class="field"><span class="legend">開啟方式</span><div class="seg">
      <label><input type="radio" name="newTab" value="1" ${t.newTab ? 'checked' : ''}>新分頁</label><label><input type="radio" name="newTab" value="" ${t.newTab ? '' : 'checked'}>原頁跳轉</label></div></div>
    <label class="check"><span>置頂</span><input type="checkbox" role="switch" name="pinned" ${t.pinned ? 'checked' : ''}></label>
    <p class="note bad" id="err" role="alert"></p></form><div class="foot">${formFoot()}</div>`;
}
function setupForm() {
  const f = $('#f');
  const mark = () => { for (const b of f.querySelectorAll('[data-icon]')) b.setAttribute('aria-pressed', b.dataset.icon === f.icon.value.trim()); };
  f.addEventListener('input', () => { dirty = true; mark(); });
  f.addEventListener('click', e => { const b = e.target.closest('[data-icon]'); if (b) { f.icon.value = b.dataset.icon; dirty = true; mark(); } });
  f.addEventListener('submit', e => {
    e.preventDefault();
    const v = n => f[n].value.trim(), fail = (n, msg) => { $('#err').textContent = msg; f[n].focus(); };
    let url = v('url');
    if (!v('name')) return fail('name', '請填名稱');
    if (url && !/^[a-z][a-z\d+.-]*:/i.test(url)) url = 'https://' + url;
    try { const u = new URL(url); if (!/^https?:$/.test(u.protocol) || /\s/.test(url) || !/\.|^localhost$/.test(u.hostname)) throw 0; } catch { return fail('url', '網址看起來不完整，例如 https://example.com'); }
    const { isNew, ...old } = editing;
    const tool = { ...old, name: v('name'), url, category: v('category'), desc: v('desc'), icon: v('icon') || 'globe', newTab: f.newTab.value === '1', pinned: f.pinned.checked };
    const list = byOrder();
    editing = null; dirty = false;
    save(isNew ? [...list, tool] : list.map(t => t.id === tool.id ? tool : t));
    ($(`[data-edit="${CSS.escape(tool.id)}"]`) || $('[data-act=add]'))?.focus();
  });
}
actions.remove = () => {
  const { id, name } = editing;
  editing = null; dirty = false;
  saveWithUndo(byOrder().filter(t => t.id !== id), `已刪除「${name}」`);
  $('[data-act=add]')?.focus();
};

/* ───── 備份 ───── */
function exportJson() {
  const data = { app: 'tool-hub', version: 1, exportedAt: new Date().toISOString(), look: { theme: state.look.theme, css: state.look.css }, items: byOrder() };
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
    download: `tool-hub-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`,
  });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
panel.addEventListener('change', async e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try {
    const data = JSON.parse(await e.target.files[0].text()), seen = new Set();
    const s = (v, max) => String(v ?? '').trim().slice(0, max);
    const items = data.items.filter(t => s(t.name, 40) && /^https?:\/\//i.test(t.url)).map(t => {
      let id = /^[\w-]{1,40}$/.test(t.id) && !seen.has(t.id) ? t.id : crypto.randomUUID().slice(0, 8);
      seen.add(id);
      return { id, name: s(t.name, 40), url: s(t.url, 500), category: s(t.category, 20), desc: s(t.desc, 60), icon: s(t.icon, 30) || 'globe', newTab: t.newTab !== false, pinned: !!t.pinned };
    });
    if (!items.length) throw 0;
    saveWithUndo(items, `已換成備份的 ${items.length} 個工具`);
  } catch { toast('讀不懂這個檔案，請選從這裡匯出的 JSON'); }
  e.target.value = '';
});

/* ───── 外觀 ───── */
function lookView() {
  const { theme, css, sync } = state.look;
  return `<section><div class="themes" role="radiogroup" aria-label="主題">${THEMES.map(([id, name]) =>
      `<label><input type="radio" name="theme" value="${id}" ${id === theme ? 'checked' : ''}><i ${id === 'auto' ? 'class="auto"' : `data-theme="${id}"`}></i>${name}</label>`).join('')}</div></section>
    <section><label class="field" style="margin-bottom:8px"><span>自訂 CSS 變數</span><textarea id="css" maxlength="4000" spellcheck="false" autocapitalize="off" placeholder="--bg: #f3f1ea;&#10;--accent: #7a5c3e;">${esc(css)}</textarea></label>
      <div class="row"><p class="note" id="cssNote" style="flex:1"></p><button class="btn quiet" type="button" data-act="clearcss" id="cssClear">清除</button></div>
      <p class="note bad" id="cssBad" role="status"></p></section>
    ${store.canEdit() && !store.LOCAL_MODE ? `<section><label class="check"><span>外觀同步到所有裝置</span><input type="checkbox" role="switch" id="lookSync" ${sync ? 'checked' : ''}></label></section>` : ''}`;
}
function setupLook() {
  const box = $('#css');
  const report = () => {
    const { light, dark, bad } = store.parseCss(box.value), n = new Set([...Object.keys(light), ...Object.keys(dark)]).size;
    $('#cssNote').textContent = n ? `已套用 ${n} 個變數${Object.keys(dark).length ? '，含深色模式' : ''}` : '貼上後立即套用，也可以直接貼色票提取器的輸出';
    $('#cssClear').hidden = !box.value;
    $('#cssBad').textContent = bad.length ? `已略過看不懂的部分：${bad.slice(0, 2).join('、')}${bad.length > 2 ? ` 等 ${bad.length} 處` : ''}`
      : Math.min(store.contrast('--text', '--bg'), store.contrast('--text', '--surface')) < 4.5 ? '文字和背景太接近，可能不好讀' : '';
  };
  let timer;
  const push = () => { clearTimeout(timer); timer = setTimeout(() => cloud.sync(), 800); }; // 停手後才上傳
  box.addEventListener('input', () => { store.changeLook({ css: box.value }); report(); push(); });
  $('.themes').addEventListener('change', e => { store.changeLook({ theme: e.target.value }); report(); push(); });
  $('#lookSync')?.addEventListener('change', e => { store.changeLook({ sync: e.target.checked }); push(); });
  report();
}

/* ───── 提示條 ───── */
let toastEl, toastTimer;
function toast(text, undo) {
  toastEl?.remove(); clearTimeout(toastTimer);
  toastEl = document.createElement('div');
  toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); toastEl.textContent = text;
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = '復原';
    b.onclick = () => { toastEl.remove(); undo(); };
    toastEl.append(b);
  }
  (panel.open ? panel : document.body).append(toastEl); // 面板開著時，外面的東西按不到
  toastTimer = setTimeout(() => toastEl.remove(), undo ? 7000 : 2500);
}

// 雲端或其他分頁帶來新資料時，面板跟著更新（正在填表單或貼 CSS 時不打擾）
store.onChange(what => {
  if (!panel.open || editing || panel.querySelector('.drag')) return;
  if (what === 'items' && tab === 'tools') draw();
  if (what === 'look' && tab === 'look' && document.activeElement?.id !== 'css' && $('#css').value !== state.look.css) draw();
});
