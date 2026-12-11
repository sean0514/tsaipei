import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

// 有些頁面的功能（例如入境通知單下載用的 exceljs）是點了才動態載入的
// chunk，檔名帶 build hash，每次部署都會換一個新檔名。使用者的分頁如果
// 是在上一次部署「之前」就開著沒重新整理，瀏覽器手上拿到的還是舊的
// chunk 檔名，部署後舊檔案已經不在了，點下載會跳出
// "Failed to fetch dynamically imported module" 失敗訊息，使用者會以為
// 功能壞掉，但其實重新整理分頁拿到最新版本就能正常下載。Vite 在這種
// 情況會在 window 觸發 vite:preloadError 事件，接住後自動重新整理一次
// 分頁，不用使用者自己發現要重新整理；用 sessionStorage 記一次避免真的
// 壞掉時無限重整。
window.addEventListener('vite:preloadError', () => {
  const key = 'vitePreloadErrorReloaded';
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  window.location.reload();
});
// 跑到這裡代表這次載入沒有觸發 preloadError（或已經重整過一次成功了），
// 把旗標清掉，下次（例如同一天稍晚又部署一次）遇到一樣的情況還能再
// 自動重整一次，不會被這次的旗標卡住。
sessionStorage.removeItem('vitePreloadErrorReloaded');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
