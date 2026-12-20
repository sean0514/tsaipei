import { useOutletContext } from 'react-router-dom';

// 祥舜移工・業務客戶進度追蹤系統的起始骨架：目前只有儀表板 + 使用人員，
// 之後會依照舊版 Apps Script 程式包（業務客戶進度追蹤系統：客戶資料、
// 階段追蹤、服務事件、內部會議記錄等）陸續把功能搬過來，跟其他系統一樣
// 完全獨立、不共用資料。
export default function DashboardPage() {
  useOutletContext();
  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>儀表板</h2>
          <div className="page-desc">業務客戶進度追蹤系統目前僅有基本骨架，業務功能陸續建置中</div>
        </div>
      </div>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          這裡之後會放客戶資料（名單開發/接洽中/已拜訪/服務中/終止服務等階段追蹤）、內部會議記錄等功能，
          會依照提供的舊系統程式包陸續建置。
        </p>
      </div>
    </div>
  );
}
