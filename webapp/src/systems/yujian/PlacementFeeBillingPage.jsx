import { useOutletContext } from 'react-router-dom';
import { useState } from 'react';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit, canView as computeCanView } from '../../lib/permissions';
import { exportEntityCSV } from '../../lib/csv';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';
import { newNoteId } from './ApplicationProgressPage';

const DAILY_FEE = 100;

// 安置費 = 安置開始日期到結束日期（還沒結束就算到今天）的天數 × 每日
// 100 元（含開始當天算第 1 天）；這份清單是直接從「安置中名單」帶出來
// 的計算表，不是另一個獨立集合——只有「收款紀錄」是這個頁面自己能編輯
// 的欄位（存在 yujian_placementList 文件的 depositPayments 陣列裡），
// 其他欄位（安置地點/負責業務/狀態/安置開始、結束日期）都是顯示用，要改
// 要去「安置中名單」那頁改。
function daysBetween(startDate, endDate) {
  if (!startDate) return 0;
  const start = new Date(`${startDate}T00:00:00`);
  const end = endDate
    ? new Date(`${endDate}T00:00:00`)
    : new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00');
  const days = Math.floor((end - start) / 86400000) + 1;
  return days > 0 ? days : 0;
}

function sumPayments(payments) {
  return (payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}

const CSV_FIELDS = [
  { key: 'worker', label: '工人編號' }, { key: 'placementLocation', label: '安置地點' }, { key: 'responsibleRep', label: '負責業務' },
  { key: 'status', label: '狀態' }, { key: 'placementStartDate', label: '安置開始日期' }, { key: 'placementEndDate', label: '安置結束日期' },
  { key: 'days', label: '已安置天數' }, { key: 'amount', label: '應收安置費' },
  { key: 'paid', label: '已收金額' }, { key: 'balance', label: '餘額' }, { key: 'depositFeeClosed', label: '已結案' },
];

export default function PlacementFeeBillingPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'placementFeeBilling', role, overrides);
  const canViewPage = computeCanView(system, 'placementFeeBilling', role, overrides);
  const { rows: placementList, loading, update } = useCollection('yujian_placementList');
  const { rows: workers } = useCollection('yujian_workers');
  const [q, setQ] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const [viewingId, setViewingId] = useState(null);

  function workerName(id) {
    return workerLabel(workers.find((w) => w.id === id));
  }

  const items = placementList.map((r) => {
    const days = daysBetween(r.placementStartDate, r.placementEndDate);
    const amount = days * DAILY_FEE;
    const paid = sumPayments(r.depositPayments);
    return { ...r, worker: workerName(r.workerId), days, amount, paid, balance: amount - paid };
  });

  const searchQuery = q.trim().toLowerCase();
  // 按過「結案」的紀錄從清單消失（資料還在，下載完整資料時仍會包含，勾
  // 「顯示已結案」也能在畫面上找回來、按「復原」還原）。
  const filtered = items
    .filter((r) => showClosed || !r.depositFeeClosed)
    .filter((r) => !searchQuery || `${r.worker} ${r.placementLocation || ''} ${r.responsibleRep || ''}`.toLowerCase().includes(searchQuery));
  const viewing = viewingId ? items.find((r) => r.id === viewingId) : null;

  if (!canViewPage) return <NoAccess />;

  function handleExport() {
    exportEntityCSV(items, CSV_FIELDS, '安置人員請款');
  }

  function toggleClosed(id, closed) {
    update(id, { depositFeeClosed: closed });
  }

  function addPayment(id, payment) {
    const r = items.find((x) => x.id === id);
    update(id, { depositPayments: [...(r.depositPayments || []), { id: newNoteId(), ...payment }] });
  }

  function removePayment(id, paymentId) {
    const r = items.find((x) => x.id === id);
    update(id, { depositPayments: (r.depositPayments || []).filter((p) => p.id !== paymentId) });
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
      <p className="split-note">安置地點、負責業務、狀態、安置開始/結束日期這幾欄要修改請到「安置中名單」那頁改。還沒填安置結束日期的人，安置費算到今天，金額每天都會增加；填了結束日期後金額固定算到那一天為止，不會再往上累加。餘額 = 應收安置費－已收金額，點「收款紀錄」可以新增/刪除每一筆實際收到的款項。這筆請款處理完畢可以按「結案」，會從清單消失（資料還在，下載完整資料時仍會包含），勾「顯示已結案」可以找回來並按「復原」。</p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <input placeholder="搜尋工人編號、安置地點或負責業務" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          顯示已結案
        </label>
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        <div className="table-wrap"><table>
          <thead>
            <tr>
              <th>工人編號</th><th>安置地點</th><th>負責業務</th><th>狀態</th>
              <th>安置開始日期</th><th>安置結束日期</th><th>已安置天數</th><th>應收安置費</th><th>已收金額</th><th>餘額</th><th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                <td>{r.worker}</td>
                <td>{r.placementLocation || '—'}</td>
                <td>{r.responsibleRep || '—'}</td>
                <td>{r.status || '—'}{r.depositFeeClosed && <span className="tag tag-grey" style={{ marginLeft: 6 }}>已結案</span>}</td>
                <td>{r.placementStartDate || '—'}</td>
                <td>{r.placementEndDate || '—'}</td>
                <td>{r.days}</td>
                <td>{r.amount.toLocaleString()}</td>
                <td>{r.paid.toLocaleString()}</td>
                <td style={r.balance > 0 ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>{r.balance.toLocaleString()}</td>
                <td className="row-actions">
                  <button onClick={() => setViewingId(r.id)}>收款紀錄</button>
                  {canEditPage && (
                    r.depositFeeClosed
                      ? <button onClick={() => toggleClosed(r.id, false)}>復原</button>
                      : <button onClick={() => toggleClosed(r.id, true)}>結案</button>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={11} className="muted">沒有資料</td></tr>}
          </tbody>
        </table></div>
      )}
      {viewing && (
        <PaymentHistoryModal
          item={viewing}
          canEdit={canEditPage}
          onAdd={(payment) => addPayment(viewing.id, payment)}
          onRemove={(paymentId) => removePayment(viewing.id, paymentId)}
          onClose={() => setViewingId(null)}
        />
      )}
    </div>
  );
}

function PaymentHistoryModal({ item, canEdit, onAdd, onRemove, onClose }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const payments = (item.depositPayments || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  function handleAdd() {
    if (!date || !amount) return;
    onAdd({ date, amount, notes });
    setAmount('');
    setNotes('');
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>收款紀錄 · {item.worker}</h3>
        <div className="form-grid" style={{ marginBottom: 16 }}>
          <div><div className="muted" style={{ fontSize: 12 }}>應收安置費</div><div>{item.amount.toLocaleString()}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>已收金額</div><div>{item.paid.toLocaleString()}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>餘額</div><div style={item.balance > 0 ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>{item.balance.toLocaleString()}</div></div>
        </div>
        <ul className="note-list">
          {payments.map((p) => (
            <li key={p.id}>
              <div className="row-actions">
                <span>{p.date}</span>
                <span style={{ flex: 1 }}>{Number(p.amount).toLocaleString()}{p.notes ? `（${p.notes}）` : ''}</span>
                {canEdit && <button type="button" className="danger" onClick={() => onRemove(p.id)}>刪除</button>}
              </div>
            </li>
          ))}
          {payments.length === 0 && <li className="muted">尚無收款紀錄</li>}
        </ul>
        {canEdit && (
          <div className="row-actions" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <input type="number" placeholder="金額" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 100 }} />
            <input placeholder="備註（選填）" value={notes} onChange={(e) => setNotes(e.target.value)} style={{ flex: 1 }} />
            <button type="button" onClick={handleAdd}>+ 新增收款</button>
          </div>
        )}
        <div className="row-actions" style={{ marginTop: 16 }}>
          <button type="button" onClick={onClose}>關閉</button>
        </div>
      </div>
    </div>
  );
}
