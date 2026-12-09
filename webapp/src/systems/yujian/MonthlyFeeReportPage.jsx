import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { exportEntityCSV } from '../../lib/csv';
import { canEdit as computeCanEdit, canView } from '../../lib/permissions';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';

const CSV_FIELDS = [
  { key: 'workerNo', label: '工人編號' }, { key: 'workerName', label: '工人名稱' },
  { key: 'employerName', label: '雇主名稱' }, { key: 'nationality', label: '國籍' },
  { key: 'source', label: '項目' }, { key: 'amount', label: '本月應收金額', type: 'number' },
  { key: 'statusLabel', label: '狀態' },
];

const ANNUAL_FEE_ITEMS = [
  { amountKey: 'year1ServiceFeeAmount', dateKey: 'year1ServiceFeeDate', label: '第一年服務費' },
  { amountKey: 'year2ServiceFeeAmount', dateKey: 'year2ServiceFeeDate', label: '第二年服務費' },
  { amountKey: 'year3ServiceFeeAmount', dateKey: 'year3ServiceFeeDate', label: '第三年服務費' },
];

const DEFAULT_ANNUAL_AMOUNT = 2000;

// 每月應收報表：獨立頁面，不是「收款紀錄」本身的功能——選一個月份，列出
// 當月應收的服務費。月繳工人每個月都固定收這筆金額，單純顯示用；年繳
// 工人的第一/二/三年服務費還沒收取時間時，當作「還沒收」，每個月都會
// 列出來提醒（不分攤金額，整筆都算），直接點金額就能標記「已收款」，
// 會把收取時間寫回選定的月份（跟「收款紀錄」頁面共用同一份資料，點了
// 這裡之後去「收款紀錄」看也會同步看到）；已經收過的那筆只會出現在
// 當初收取的那個月，一樣可以點回去改成「未收」（清掉收取時間）。已結案
// 的工人不計入。資料來源跟「收款紀錄」頁面一樣，直接從「申辦進度追蹤」
// +「已入台名單」帶出工人名單，疊上 yujian_placementBilling 裡填過的
// 服務費資料，不另外複製一份。
export default function MonthlyFeeReportPage() {
  const { system, role, overrides } = useOutletContext();
  const canViewPage = canView(system, 'monthlyFeeReport', role, overrides);
  const canEditBilling = computeCanEdit(system, 'monthlyBilling', role, overrides);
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

  function togglePaid(row) {
    const patch = row.paid
      ? { [row.dateKey]: '' }
      : { [row.dateKey]: `${month}-01`, [row.amountKey]: row.amount };
    setDoc(doc(db, 'yujian_placementBilling', row.workerId), patch, { merge: true });
  }

  const billingByWorker = new Map(billingDocs.map((d) => [d.id, d]));
  const progressByWorker = new Map();
  [...progress, ...arrivedList].forEach((p) => {
    const key = p.workerId || p.id;
    if (!progressByWorker.has(key)) progressByWorker.set(key, p);
  });

  const rows = [];
  progressByWorker.forEach((p, workerId) => {
    const b = billingByWorker.get(workerId);
    if (!b || b.confirmedClosed) return;
    const w = workerById(workerId);
    const base = {
      workerId,
      workerNo: workerLabel(w),
      workerName: w?.chineseName || w?.originalName || '(未設定)',
      employerName: p.employerName || '(未設定)',
      nationality: p.nationality || '未指定國籍',
    };
    if (b.serviceFeeMode === 'monthly') {
      const amount = Number(b.monthlyServiceFeeAmount) || 0;
      if (amount > 0) rows.push({ id: `${workerId}-monthly`, ...base, source: '每月服務費', amount, statusLabel: '—' });
    } else {
      ANNUAL_FEE_ITEMS.forEach((f) => {
        const amount = Number(b[f.amountKey]) || DEFAULT_ANNUAL_AMOUNT;
        const dateValue = b[f.dateKey] || '';
        const paid = dateValue.slice(0, 7) === month;
        const unpaid = !dateValue;
        if (!paid && !unpaid) return;
        rows.push({
          id: `${workerId}-${f.amountKey}`, ...base, source: f.label, amount, paid,
          amountKey: f.amountKey, dateKey: f.dateKey, statusLabel: paid ? '已收' : '未收',
        });
      });
    }
  });
  rows.sort((a, b) => a.workerNo.localeCompare(b.workerNo));
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const paidTotal = rows.filter((r) => r.paid).reduce((sum, r) => sum + r.amount, 0);
  const unpaidTotal = total - paidTotal;

  function handleDownload() {
    exportEntityCSV(rows, CSV_FIELDS, `每月應收報表_${month}`);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>每月應收報表</h2>
          <div className="page-desc">選擇月份，列出當月應收的服務費（月繳每月固定列入；年繳還沒收取的每個月都會列出提醒，點金額可標記已收/未收，會同步到收款紀錄頁面）</div>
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
        <p className="muted" style={{ marginTop: 0 }}>{month} 共 {rows.length} 筆，合計 {total.toLocaleString()} 元（已收 {paidTotal.toLocaleString()} 元・未收 {unpaidTotal.toLocaleString()} 元）</p>
        {loading ? <p className="muted">載入中…</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>工人編號</th><th>工人名稱</th><th>雇主名稱</th><th>國籍</th><th>項目</th><th>本月應收金額</th><th>狀態</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.workerNo}</td>
                  <td>{r.workerName}</td>
                  <td>{r.employerName}</td>
                  <td>{r.nationality}</td>
                  <td>{r.source}</td>
                  <td>
                    {r.amountKey && canEditBilling ? (
                      <button type="button" className={r.paid ? 'tag tag-green' : 'tag tag-grey'} onClick={() => togglePaid(r)}>
                        {r.amount.toLocaleString()}
                      </button>
                    ) : r.amount.toLocaleString()}
                  </td>
                  <td>{r.amountKey ? (r.paid ? <span className="tag tag-green">已收</span> : <span className="tag tag-grey">未收</span>) : '—'}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="muted">這個月沒有應收的服務費</td></tr>}
            </tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}
