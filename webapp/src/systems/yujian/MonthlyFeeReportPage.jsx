import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { exportEntityCSV } from '../../lib/csv';
import { canEdit as computeCanEdit, canView } from '../../lib/permissions';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';

const MONTH_LABELS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

const ANNUAL_FEE_ITEMS = [
  { amountKey: 'year1ServiceFeeAmount', dateKey: 'year1ServiceFeeDate', shortLabel: '年1' },
  { amountKey: 'year2ServiceFeeAmount', dateKey: 'year2ServiceFeeDate', shortLabel: '年2' },
  { amountKey: 'year3ServiceFeeAmount', dateKey: 'year3ServiceFeeDate', shortLabel: '年3' },
];

const DEFAULT_ANNUAL_AMOUNT = 2000;

const CSV_FIELDS = [
  { key: 'workerNo', label: '工人編號' }, { key: 'workerName', label: '工人名稱' }, { key: 'employerName', label: '雇主名稱' },
  ...MONTH_LABELS.map((label, i) => ({ key: `m${i + 1}`, label, type: 'number' })),
];

// 每月應收報表：一位工人一行，橫向列出選定年度 1 月到 12 月各自應收的服務費
// 金額，不是「選一個月、每筆收款一行」的清單。月繳工人每個月都固定列出
// 同一筆金額（純顯示，沒有已收/未收的概念）；年繳工人的第一/二/三年
// 服務費還沒填收取時間時，當作「還沒收」，每個月都會列出金額提醒（不
// 分攤，整筆算），點金額可以標記「已收款」，會把收取時間寫回點擊的那
// 個月並同步到收款紀錄頁面；已經收過的那一筆只會出現在實際收取的那個
// 月，一樣可以點回去改成「未收」。已結案的工人不計入、完全沒有服務費
// 資料的工人也不會出現。資料來源跟「收款紀錄」頁面一樣，直接從「申辦
// 進度追蹤」+「已入台名單」帶出工人名單，疊上 yujian_placementBilling
// 裡填過的服務費資料，不另外複製一份。
export default function MonthlyFeeReportPage() {
  const { system, role, overrides } = useOutletContext();
  const canViewPage = canView(system, 'monthlyFeeReport', role, overrides);
  const canEditBilling = computeCanEdit(system, 'monthlyBilling', role, overrides);
  const { rows: progress, loading: progressLoading } = useCollection('yujian_applicationProgress');
  const { rows: arrivedList, loading: arrivedLoading } = useCollection('yujian_arrivedList');
  const { rows: billingDocs, loading: billingLoading } = useCollection('yujian_placementBilling');
  const { rows: workers, loading: workersLoading } = useCollection('yujian_workers');
  const loading = progressLoading || arrivedLoading || billingLoading || workersLoading;
  const [year, setYear] = useState(new Date().getFullYear());

  if (!canViewPage) return <NoAccess />;

  function workerById(id) {
    return workers.find((w) => w.id === id);
  }

  function togglePaid(entry, monthIndex) {
    const patch = entry.paid
      ? { [entry.dateKey]: '' }
      : { [entry.dateKey]: `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`, [entry.amountKey]: entry.amount };
    setDoc(doc(db, 'yujian_placementBilling', entry.workerId), patch, { merge: true });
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
    const months = Array.from({ length: 12 }, () => []);
    if (b.serviceFeeMode === 'monthly') {
      const amount = Number(b.monthlyServiceFeeAmount) || 0;
      if (amount > 0) {
        for (let m = 0; m < 12; m++) months[m].push({ amount, label: '月繳', paid: null });
      }
    } else {
      ANNUAL_FEE_ITEMS.forEach((f) => {
        const amount = Number(b[f.amountKey]) || DEFAULT_ANNUAL_AMOUNT;
        const dateValue = b[f.dateKey] || '';
        if (dateValue) {
          const [y, m] = dateValue.split('-').map(Number);
          if (y === year) months[m - 1].push({ amount, label: f.shortLabel, paid: true, workerId, amountKey: f.amountKey, dateKey: f.dateKey });
        } else {
          for (let m = 0; m < 12; m++) months[m].push({ amount, label: f.shortLabel, paid: false, workerId, amountKey: f.amountKey, dateKey: f.dateKey });
        }
      });
    }
    if (!months.some((entries) => entries.length > 0)) return;
    const w = workerById(workerId);
    rows.push({
      id: workerId,
      workerNo: workerLabel(w),
      workerName: w?.chineseName || w?.originalName || '(未設定)',
      employerName: p.employerName || '(未設定)',
      months,
    });
  });
  rows.sort((a, b) => a.workerNo.localeCompare(b.workerNo));

  const monthTotals = Array.from({ length: 12 }, (_, m) => rows.reduce((sum, r) => sum + r.months[m].reduce((s, e) => s + e.amount, 0), 0));
  const grandTotal = monthTotals.reduce((sum, v) => sum + v, 0);

  function handleDownload() {
    const csvRows = rows.map((r) => {
      const flat = { workerNo: r.workerNo, workerName: r.workerName, employerName: r.employerName };
      r.months.forEach((entries, i) => { flat[`m${i + 1}`] = entries.reduce((s, e) => s + e.amount, 0); });
      return flat;
    });
    exportEntityCSV(csvRows, CSV_FIELDS, `每月應收報表_${year}`);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>每月應收報表</h2>
          <div className="page-desc">選擇年度，橫向列出每位工人 1 月到 12 月各自應收的服務費（月繳每月固定列入；年繳還沒收取的每個月都會列出金額提醒，點金額可標記已收/未收，會同步到收款紀錄頁面）</div>
        </div>
        <div className="row-actions">
          <button onClick={handleDownload}>下載總表</button>
        </div>
      </div>
      <div className="row-actions" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 13 }}>年度：</span>
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())} style={{ width: 90 }} />
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <p className="muted" style={{ marginTop: 0 }}>{year} 年全年合計 {grandTotal.toLocaleString()} 元</p>
        {loading ? <p className="muted">載入中…</p> : (
          <div className="table-wrap"><table>
            <thead>
              <tr>
                <th>工人編號</th><th>工人名稱</th><th>雇主名稱</th>
                {MONTH_LABELS.map((label) => <th key={label}>{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.workerNo}</td>
                  <td>{r.workerName}</td>
                  <td>{r.employerName}</td>
                  {r.months.map((entries, i) => (
                    <td key={i}>
                      {entries.length === 0 ? '—' : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {entries.map((entry, j) => (
                            entry.paid === null ? (
                              <span key={j} className="muted" style={{ fontSize: 12 }}>{entry.label} {entry.amount.toLocaleString()}</span>
                            ) : canEditBilling ? (
                              <button key={j} type="button" className={entry.paid ? 'tag tag-green' : 'tag tag-grey'} onClick={() => togglePaid(entry, i)}>
                                {entry.label} {entry.amount.toLocaleString()}
                              </button>
                            ) : (
                              <span key={j} className={entry.paid ? 'tag tag-green' : 'tag tag-grey'}>{entry.label} {entry.amount.toLocaleString()}</span>
                            )
                          ))}
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={15} className="muted">沒有應收的服務費</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}><strong>每月合計</strong></td>
                  {monthTotals.map((total, i) => <td key={i}><strong>{total.toLocaleString()}</strong></td>)}
                </tr>
              </tfoot>
            )}
          </table></div>
        )}
      </div>
    </div>
  );
}
