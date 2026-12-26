# 工具箱（Tool Hub）

自製網頁工具的啟動台。純靜態、無框架、免打包。

## 檔案

```
index.html          頁面骨架
style.css           所有樣式；顏色集中在最上方
manifest.json       加到主畫面的設定
sw.js               離線與秒開
js/config.js        Firebase 設定、第一次開啟時的預設工具
js/app.js           首頁：卡片、搜尋、快捷鍵
js/store.js         資料與外觀（localStorage）
js/cloud.js         雲端同步與 Google 登入
js/manage.js        設定面板（首頁畫完才載入）
js/icons.js         圖示
icons/              App 圖示
firestore.rules     要「加進」Firebase 的規則片段
```

## 部署

1. 建立 repo `tool-hub`，把這個資料夾的內容全部放進去。
2. Settings → Pages → Deploy from a branch → `main` / `(root)`。
3. 打開 `https://frednotfound.github.io/tool-hub/`。這時已經可以用，只是還不能編輯。

## 開啟編輯與同步（只做一次）

1. 網頁右上角齒輪 → 用 Google 登入 → 複製畫面上的 UID。
2. Firebase Console → 專案 `splitit-59961` → Firestore →「規則」。
3. 把 `firestore.rules` 裡「工具啟動台 開始」到「結束」那一段**加進**原本的規則，貼上 UID，發布。
4. 等約一分鐘，回網頁按「重新檢查」。現有工具會自動上傳成第一份雲端資料。

> ⚠️ **不要整份覆蓋規則**，同一個專案裡還有 RSS 閱讀器和分帳小幫手。
> 放在公開 repo 的 `firestore.rules` 保留佔位文字即可，不用填真的 UID。

想先不接雲端試用：把 `js/config.js` 的 `projectId` 改成 `''`，就會變成本機模式。

## Firestore 資料

```
tool_hub_items/{id}     一個工具一份
  name: "PDF 工作台"    url: "https://…"     category: "檔案處理"
  desc: "合併、拆分"    icon: "files" 或 "📄"
  newTab: true          pinned: false        order: 0

tool_hub_config/main
  rev:   "mj3k…"        版本號，每次存檔都會換
  theme: "auto"         auto / warm / paper / charcoal / ink
  css:   "--bg: …"      自訂 CSS 變數
```

工具清單任何人都看得到，不要放私密網址。

## 同步怎麼運作

1. **開啟**：直接用 localStorage 畫出畫面，不等網路。
2. **背景**：只問雲端「版本號是多少」。一樣就結束；不一樣才下載清單並更新畫面。
3. **存檔**：先更新畫面和本機，再把有改的那幾筆連同新版本號一次寫入。
4. **離線修改**：先記在本機，連線後自動補傳。兩台裝置改了不同工具會合併；改到同一個工具時，以後上傳的為準。

直接在 Firebase Console 改資料時，要順手把 `rev` 改成別的字，各裝置才會更新。

## 快捷鍵

`/` 搜尋　`方向鍵` 移動　`Enter` 開啟　`Cmd/Ctrl + Enter` 新分頁開啟　`Esc` 清除搜尋

## 維護

- 改完程式直接 push，不用改版本號；使用者第二次開啟時生效。
- 新增檔案時，加進 `sw.js` 的 `SHELL`。
- 本機測試：`python3 -m http.server 8000`，開 `http://localhost:8000`（直接雙擊 index.html 不會動）。
