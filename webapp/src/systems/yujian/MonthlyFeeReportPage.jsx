import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { exportEntityCSV } from '../../lib/csv';
import { canView } from '../../lib/permissions';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';

const CSV_FIELDS = [
  { key: 'workerNo', label: '工人編號' }, { key: 'workerName', label: '工人名稱' },
  { key: 'employerName', label: '雇主名稱' }, { key: 'nationality', label: '國籍' },
  { key: 'source', label: '項目' }, { key: 'amount', label: '本月應收金額', type: 'number' },
];

// 每月應收報表：獨立頁面，不是「收款紀錄」本身的功能——選一個月份，列出
// 當月所有應收的服務費。月繳工人每個月都固定收這筆金額；年繳工人只有
// 收取時間落在選定月份的那一年才會出現（例如第二年服務費收取時間是
// 3 月，只有查 3 月才會列出來）。已結案的工人不計入。資料來源跟「收款
// 紀錄」頁面一樣，直接從「申辦進度追蹤」+「已入台名單」帶出工人名單，
// 疊上 yujian_placementBilling 裡填過的服務費資料，不另外複製一份。
export default function MonthlyFeeReportPage() {
  const { system, role, overrides } = useOutletContext();
  const canViewPage = canView(system, 'monthlyFeeReport', role, overrides);
  const { rows: progress, loading: progressLoading } = useCollection('yujian_applicationProgress');
  const { rows: arrivedList, loading: arrivedLoading } = useCollection('yujian_arrivedList');
  const { rows: billingDocs, loading: billingLoading } = useCollection('yujian_placementBilling');
  const { rows: workers, loading: workersLoading } = useCollection('yujian_workers');
  const loading = progressLoading || arrivedLoading || billingLoading || workersLoading;
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  if (!canViewPage) return <NoAccess />;

  function workerById(id) {
    return workers.find((w) => w.id === id);
  }

  const billingByWorker = new Map(billingDocs.map((d) => [d.id, d]));
  const progressByWorker = new Map();
  [...progress, ...arrivedList].forEach((p) => {
    const key = p.workerId || p.id;
    if (!progressByWorker.has(key)) progressByWorker.set(key, p);
  });

  const ANNUAL_FEE_ITEMS = [
    { amountKey: 'year1ServiceFeeAmount', dateKey: 'year1ServiceFeeDate', label: '第一年服務費' },
    { amountKey: 'year2ServiceFeeAmount', dateKey: 'year2ServiceFeeDate', label: '第二年服務費' },
    { amountKey: 'year3ServiceFeeAmount', dateKey: 'year3ServiceFeeDate', label: '第三年服務費' },
  ];

  const rows = [];
  progressByWorker.forEach((p, workerId) => {
    const b = billingByWorker.get(workerId);
    if (!b || b.confirmedClosed) return;
    const w = workerById(workerId);
    const base = {
      workerNo: workerLabel(w),
      workerName: w?.chineseName || w?.originalName || '(未設定)',
      employerName: p.employerName || '(未設定)',
      nationality: p.nationality || '未指定國籍',
    };
    if (b.serviceFeeMode === 'monthly') {
      const amount = Number(b.monthlyServiceFeeAmount) || 0;
      if (amount > 0) rows.push({ id: `${workerId}-monthly`, ...base, source: '每月服務費', amount });
    } else {
      ANNUAL_FEE_ITEMS.forEach((f) => {
        if ((b[f.dateKey] || '').slice(0, 7) !== month) return;
        const amount = Number(b[f.amountKey]) || 0;
        if (amount > 0) rows.push({ id: `${workerId}-${f.amountKey}`, ...base, source: f.label, amount });
      });
    }
  });
  rows.sort((a, b) => a.workerNo.localeCompare(b.workerNo));
  const total = rows.reduce((sum, r) => sum + r.amount, 0);

  function handleDownload() {
    exportEntityCSV(rows, CSV_FIELDS, `每月應收報表_${month}`);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>每月應收報表</h2>
          <div className="page-desc">選擇月份，列出當月應收的服務費（月繳每月固定列入，年繳依收取時間落在哪個月列入）</div>
        </div>
        <div className="row-actions">
          <button onClick={handleDownload}>下載總表</button>
        </div>
      </div>
      <div className="row-actions" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 13 }}>月份：</span>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <p className="muted" style={{ marginTop: 0 }}>{month} 共 {rows.length} 筆，合計 {total.toLocaleString()} 元</p>
        {loading ? <p className="muted">載入中…</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>工人編號</th><th>工人名稱</th><th>雇主名稱</th><th>國籍</th><th>項目</th><th>本月應收金額</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.workerNo}</td>
                  <td>{r.workerName}</td>
                  <td>{r.employerName}</td>
                  <td>{r.nationality}</td>
                  <td>{r.source}</td>
                  <td>{r.amount.toLocaleString()}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="muted">這個月沒有應收的服務費</td></tr>}
            </tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}
