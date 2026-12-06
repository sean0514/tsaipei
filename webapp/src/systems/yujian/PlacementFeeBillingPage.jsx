import { useOutletContext } from 'react-router-dom';
import { useState } from 'react';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit, canView as computeCanView } from '../../lib/permissions';
import { exportEntityCSV } from '../../lib/csv';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';

const DAILY_FEE = 200;
const FEE_STATUSES = ['未收款', '已收款'];

// 安置費 = 安置開始日期到今天的天數 × 每日 200 元（含開始當天算第 1 天）；
// 這份清單是直接從「安置中名單」帶出來的計算表，不是另一個獨立集合——
// 只有「收款狀態」是這個頁面自己能編輯的欄位，其他欄位（安置地點/負責
// 業務/狀態）都是顯示用，要改要去「安置中名單」那頁改。
function daysSince(startDate) {
  if (!startDate) return 0;
  const start = new Date(`${startDate}T00:00:00`);
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00');
  const days = Math.floor((today - start) / 86400000) + 1;
  return days > 0 ? days : 0;
}

const CSV_FIELDS = [
  { key: 'worker', label: '工人編號' }, { key: 'placementLocation', label: '安置地點' }, { key: 'responsibleRep', label: '負責業務' },
  { key: 'status', label: '狀態' }, { key: 'placementStartDate', label: '安置開始日期' },
  { key: 'days', label: '已安置天數' }, { key: 'amount', label: '應收安置費' }, { key: 'depositFeeStatus', label: '收款狀態' },
];

export default function PlacementFeeBillingPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'placementFeeBilling', role, overrides);
  const canViewPage = computeCanView(system, 'placementFeeBilling', role, overrides);
  const { rows: placementList, loading, update } = useCollection('yujian_placementList');
  const { rows: workers } = useCollection('yujian_workers');
  const [q, setQ] = useState('');

  function workerName(id) {
    return workerLabel(workers.find((w) => w.id === id));
  }

  const items = placementList.map((r) => {
    const days = daysSince(r.placementStartDate);
    return { ...r, worker: workerName(r.workerId), days, amount: days * DAILY_FEE };
  });

  const searchQuery = q.trim().toLowerCase();
  const filtered = items.filter((r) => !searchQuery || `${r.worker} ${r.placementLocation || ''} ${r.responsibleRep || ''}`.toLowerCase().includes(searchQuery));

  if (!canViewPage) return <NoAccess />;

  function handleExport() {
    exportEntityCSV(filtered, CSV_FIELDS, '安置人員請款');
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>安置人員請款</h2>
          <div className="page-desc">安置中名單工人自動依安置開始日期，每日收取 {DAILY_FEE} 元安置費{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <button onClick={handleExport}>下載完整資料</button>
        </div>
      </div>
      <p className="split-note">安置地點、負責業務、狀態這幾欄要修改請到「安置中名單」那頁改，這裡只能勾收款狀態。安置費算到今天，還在安置中的人金額每天都會增加。</p>
      <input placeholder="搜尋工人編號、安置地點或負責業務" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16, width: 280 }} />
      {loading ? <p className="muted">載入中…</p> : (
        <div className="table-wrap"><table>
          <thead>
            <tr>
              <th>工人編號</th><th>安置地點</th><th>負責業務</th><th>狀態</th>
              <th>安置開始日期</th><th>已安置天數</th><th>應收安置費</th><th>收款狀態</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                <td>{r.worker}</td>
                <td>{r.placementLocation || '—'}</td>
                <td>{r.responsibleRep || '—'}</td>
                <td>{r.status || '—'}</td>
                <td>{r.placementStartDate || '—'}</td>
                <td>{r.days}</td>
                <td>{r.amount.toLocaleString()}</td>
                <td>
                  {canEditPage ? (
                    <select value={r.depositFeeStatus || '未收款'} onChange={(e) => update(r.id, { depositFeeStatus: e.target.value })}>
                      {FEE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  ) : (r.depositFeeStatus || '未收款')}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={8} className="muted">沒有資料</td></tr>}
          </tbody>
        </table></div>
      )}
    </div>
  );
}
