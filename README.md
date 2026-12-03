# 匠人潔淨社 AI 開單（WhatsApp Web）

Tampermonkey 腳本：喺 WhatsApp Web 對話加「🤖 AI 開單」掣，讀晒對話，連同自己填嘅姐姐支出／組別／監工送去 n8n「🧹匠人 AI 開單」，經 Telegram 批核之後喺 CRM 開客、開單、開預約。

- `whatsapp-ai-order.user.js`：腳本本身。改完記得升 `@version` 同埋程式入面嘅 `VERSION`，Tampermonkey 先會當係新版。

## 安裝（新電腦）

用 Chrome 打開：
https://raw.githubusercontent.com/Pest-Killer-HK/Monkey-whatsapp-ai-order/main/whatsapp-ai-order.user.js

Tampermonkey 會彈出安裝頁，撳「安裝」。之後喺 Tampermonkey 選單做：
1. 「設定 n8n webhook 網址」
2. 「設定驗證 key」
3. 「切換 預覽模式／正式送出」，轉做正式送出（可以用「睇而家嘅設定狀態」確認）

網址同 key 只會儲喺嗰部電腦嘅 Tampermonkey，**唔會**亦**唔可以**寫入呢個 repo（呢個 repo 係公開嘅）。

## 已經裝咗舊版（v0.1.14 或之前）

喺 Tampermonkey 打開現有「匠人潔淨社 AI 開單」，全選，貼上 v0.1.15 或之後嘅版本，儲存。只需要做一次，之後就會自動更新；設定會保留。

## 更新

- Tampermonkey 會自己定時檢查（預設約一日一次）。想快啲：Tampermonkey 設定 →「腳本更新」→ 檢查間隔改做 6 小時。
- 想即刻更新：Tampermonkey 管理頁 → 剔個腳本 →「檢查更新」。
- 更新後面板標題會顯示新版本號。

## 規則

- 唔好將任何 key、token、webhook 路徑寫入程式碼。
- 一次只改一樣嘢，每次升版本號。
