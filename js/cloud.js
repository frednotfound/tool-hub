// 雲端同步。讀取只用一個小小的 fetch，不載入 Firebase SDK；
// 只有「登入」和「上傳」時才會去下載 Firebase 的登入模組。
import { FIREBASE } from './config.js';
import * as store from './store.js';

const { state } = store;
const SDK = 'https://www.gstatic.com/firebasejs/11.6.0/';
const DOCS = `projects/${FIREBASE.projectId}/databases/(default)/documents`;
const API = `https://firestore.googleapis.com/v1/${DOCS}`;
const CONFIG = 'tool_hub_config/main', ITEMS = 'tool_hub_items';

/* ───── 狀態：給設定面板顯示用 ───── */
// idle 已同步｜busy 同步中｜offline 連不上｜denied 規則不允許｜signin 需要重新登入
export let status = 'idle';
let statusFn = () => {};
export const onStatus = fn => { statusFn = fn; };
const setStatus = s => { status = s; statusFn(s); };

/* ───── Firestore REST 格式轉換 ───── */
const enc = v => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v ?? '') };
const encode = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = v => 'integerValue' in v ? Number(v.integerValue) : v.stringValue ?? v.booleanValue ?? v.doubleValue ?? null;
const decode = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));

class CloudError extends Error { constructor(kind) { super(kind); this.kind = kind; } }

async function call(path, { token, body } = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}key=${FIREBASE.apiKey}`, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: body && JSON.stringify(body),
    });
  } catch { throw new CloudError('offline'); }
  if (res.ok) return res.json();
  if (res.status === 404 && !body) return null;
  throw new CloudError(res.status === 403 ? 'denied' : res.status === 401 ? 'signin' : 'offline');
}

const FIELDS = ['name', 'url', 'category', 'desc', 'icon', 'newTab', 'pinned', 'order'];
async function fetchItems() {
  const items = []; let page = '';
  do {
    const r = await call(`/${ITEMS}?pageSize=300${page && '&pageToken=' + encodeURIComponent(page)}`);
    for (const d of r?.documents || []) {
      const v = decode(d), t = { id: d.name.split('/').pop() };
      for (const k of FIELDS) t[k] = v[k] ?? (k === 'newTab' ? true : k === 'pinned' ? false : k === 'order' ? 0 : '');
      items.push(t);
    }
    page = r?.nextPageToken || '';
  } while (page);
  return items.sort((a, b) => a.order - b.order);
}

/* ───── 登入 ───── */
let authReady;
export function loadAuth() {
  return authReady ??= (async () => {
    const [app, A] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]);
    // 取一個獨立名字，在這裡登出不會連帶把 RSS 閱讀器登出
    const auth = A.getAuth(app.initializeApp(FIREBASE, 'tool-hub'));
    await auth.authStateReady();
    return { A, auth };
  })().catch(() => { authReady = null; throw new CloudError('offline'); });
}
export async function currentUser() { return (await loadAuth()).auth.currentUser; }

export async function signIn() {
  const { A, auth } = await loadAuth();
  await A.signInWithPopup(auth, new A.GoogleAuthProvider());
  return checkOwner();
}
export async function signOut() {
  const { A, auth } = await loadAuth();
  await A.signOut(auth);
  store.setOwner(false);
}
async function token() {
  const user = await currentUser();
  if (!user) throw new CloudError('signin');
  try { return await user.getIdToken(); } catch (e) { throw new CloudError(e.code === 'auth/network-request-failed' ? 'offline' : 'signin'); }
}

// 規則只讓擁有者讀 access 這份文件：讀得到（即使不存在）就代表有編輯權限。
export async function checkOwner() {
  try { await call('/tool_hub_config/access', { token: await token() }); }
  catch (e) { if (e.kind === 'denied') { store.setOwner(false); return false; } throw e; }
  store.setOwner(true);
  await sync();
  return true;
}

/* ───── 同步 ───── */
let running = null, again = false;
export function sync() {
  if (store.LOCAL_MODE) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do { again = false; await once(); } while (again);
  })().finally(() => { running = null; });
  return running;
}

async function once() {
  setStatus('busy');
  try {
    // 1. 先問雲端版本號（每次開啟只有這一個小請求）
    const doc = await call('/' + CONFIG);
    const cfg = doc && decode(doc);
    if (!cfg && state.owner && !store.hasPending()) store.queueEverything(); // 雲端還是空的：由擁有者上傳第一份
    if (cfg && !state.pending.look) store.applyRemoteLook(cfg);

    // 2. 版本不同才下載清單
    const remoteIsNewer = cfg && cfg.rev !== state.rev;
    if (!store.hasPending()) {
      if (remoteIsNewer) {
        const n = store.edits, items = await fetchItems();
        if (n === store.edits) store.applyRemote(items, cfg.rev); else again = true;
      }
      return setStatus('idle');
    }

    // 3. 有還沒上傳的改動：先疊在最新版本上（登入失效也看得到新資料），再一次整批寫入（全成功或全失敗）
    if (remoteIsNewer) {
      const n = store.edits, remote = await fetchItems();
      if (n !== store.edits) { again = true; return; }
      store.applyRemote(store.overlay(remote), cfg.rev);
    }
    const auth = await token();
    const n = store.edits, items = state.items;
    const { set, del, look } = state.pending;
    const rev = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const conf = look ? { rev, theme: state.look.theme, css: state.look.css } : { rev };
    const name = path => `${DOCS}/${path}`;
    await call(':commit', { token: auth, body: { writes: [
      ...items.filter(t => set.includes(t.id)).map(({ id, ...t }) => ({ update: { name: name(`${ITEMS}/${id}`), fields: encode(t) } })),
      ...del.map(id => ({ delete: name(`${ITEMS}/${id}`) })),
      { update: { name: name(CONFIG), fields: encode(conf) }, updateMask: { fieldPaths: Object.keys(conf) } },
    ] } });
    if (n === store.edits) { store.clearPending(); store.applyRemote(items, rev); }
    else { store.setRev(''); again = true; } // 上傳途中又改了：保留待上傳清單，馬上再跑一次
    setStatus('idle');
  } catch (e) {
    again = false;
    setStatus(e.kind || 'offline');
  }
}
