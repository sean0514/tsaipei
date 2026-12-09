import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit, canView as computeCanView } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { useColumnVisibility } from '../../lib/useColumnVisibility';
import ColumnPicker from '../../components/ColumnPicker';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';
import { newNoteId } from './ApplicationProgressPage';

// 辦件費改成可以自由新增多筆收款（訂金/尾款/其他各自金額＋收款日期），
// 不是固定只有一筆——存在 processingFeePayments 陣列裡，陣列不能放進
// CSV，所以不列進 CSV_FIELDS；重新匯入 CSV 時這欄會原封不動保留（見
// useCsvOverwrite 的合併寫入邏輯），只有真的出現在 CSV 裡的欄位才會被
// 匯入的值覆蓋過去。
const PAYMENT_TYPES = ['訂金', '尾款', '其他'];

function sumPayments(payments) {
  return (payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}

// 服務費收取方式分兩種：年繳沿用原本第一/二/三年各自金額＋收取時間；
// 月繳只需要定義一個固定每月應收金額（不是每月打勾的收款紀錄），產出
// 報表時月繳工人每個月都算這筆金額。舊資料沒有 serviceFeeMode 欄位，
// 當成年繳（原本資料本來就是填在第一/二/三年欄位）。
const SIMPLE_FEE_ITEMS = [
  { amountKey: 'foreignFeeAmount', dateKey: 'foreignFeeDate', label: '國外費用' },
  { amountKey: 'salesBonusAmount', dateKey: 'salesBonusDate', label: '業務獎金' },
];
const ANNUAL_FEE_ITEMS = [
  { amountKey: 'year1ServiceFeeAmount', dateKey: 'year1ServiceFeeDate', label: '第一年服務費' },
  { amountKey: 'year2ServiceFeeAmount', dateKey: 'year2ServiceFeeDate', label: '第二年服務費' },
  { amountKey: 'year3ServiceFeeAmount', dateKey: 'year3ServiceFeeDate', label: '第三年服務費' },
];

const LIST_COLUMNS = [
  { key: 'workerNo', label: '工人編號' },
  { key: 'workerName', label: '工人名稱' },
  { key: 'employerName', label: '雇主名稱' },
  { key: 'entryDate', label: '入境時間' },
  { key: 'processingFeeTotal', label: '辦件費金額' },
  { key: 'foreignFeeAmount', label: '國外費用' },
  { key: 'foreignFeeDate', label: '收取時間' },
  { key: 'serviceFeeModeLabel', label: '服務費收取方式' },
  { key: 'monthlyServiceFeeAmount', label: '每月應收金額' },
  { key: 'year1ServiceFeeAmount', label: '第一年服務費' },
  { key: 'year1ServiceFeeDate', label: '收取時間' },
  { key: 'year2ServiceFeeAmount', label: '第二年服務費' },
  { key: 'year2ServiceFeeDate', label: '收取時間' },
  { key: 'year3ServiceFeeAmount', label: '第三年服務費' },
  { key: 'year3ServiceFeeDate', label: '收取時間' },
  { key: 'salesBonusAmount', label: '業務獎金' },
  { key: 'salesBonusDate', label: '領取時間' },
  { key: 'notes', label: '備註' },
];

const AMOUNT_KEYS = new Set([
  'processingFeeTotal', 'monthlyServiceFeeAmount',
  ...SIMPLE_FEE_ITEMS.map((f) => f.amountKey),
  ...ANNUAL_FEE_ITEMS.map((f) => f.amountKey),
]);

const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'workerId', label: '人員ID' },
  ...SIMPLE_FEE_ITEMS.flatMap((f) => [{ key: f.amountKey, label: `${f.label}金額`, type: 'number' }, { key: f.dateKey, label: `${f.label}收取時間`, type: 'date' }]),
  { key: 'serviceFeeMode', label: '服務費收取方式' },
  { key: 'monthlyServiceFeeAmount', label: '每月應收金額', type: 'number' },
  ...ANNUAL_FEE_ITEMS.flatMap((f) => [{ key: f.amountKey, label: `${f.label}金額`, type: 'number' }, { key: f.dateKey, label: `${f.label}收取時間`, type: 'date' }]),
  { key: 'notes', label: '備註' }, { key: 'confirmedClosed', label: '已結案' },
];

export default function MonthlyBillingPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'monthlyBilling', role, overrides);
  const canViewPage = computeCanView(system, 'monthlyBilling', role, overrides);
  const { rows: progress, loading: progressLoading } = useCollection('yujian_applicationProgress');
  const { rows: arrivedList, loading: arrivedLoading } = useCollection('yujian_arrivedList');
  const { rows: billingDocs, loading: billingLoading } = useCollection('yujian_placementBilling');
  const { rows: workers, loading: workersLoading } = useCollection('yujian_workers');
  const loading = progressLoading || arrivedLoading || billingLoading || workersLoading;
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const { handleExport, handleImport } = useCsvOverwrite('yujian_placementBilling', CSV_FIELDS, { entityLabel: '收款紀錄', requiredKeys: ['workerId'], canEdit: canEditPage });
  const { visibleKeys, toggleColumn } = useColumnVisibility(LIST_COLUMNS);
  const columns = LIST_COLUMNS.filter((c) => visibleKeys.has(c.key));

  function workerById(id) {
    return workers.find((w) => w.id === id);
  }

  // 名單自動帶入：直接拿「申辦進度追蹤」+「已入台名單」目前有哪些工人
  // 當清單，不另外複製一份、也不需要任何背景寫入去保持兩邊同步——工人
  // 只要還在這兩份名單任一份裡，就一定會出現在這裡；來源那邊把人刪掉，
  // 這裡也會自動跟著消失。同一個工人兩邊都有的話以申辦進度追蹤優先，
  // 確保同一個工人只出現一次。沒有連結工人編號的案件改用案件自己的
  // 文件 ID 當識別鍵，一樣能單獨記錄收款資料。
  const billingByWorker = new Map(billingDocs.map((d) => [d.id, d]));
  const progressByWorker = new Map();
  [...progress, ...arrivedList].forEach((p) => {
    const key = p.workerId || p.id;
    if (!progressByWorker.has(key)) progressByWorker.set(key, p);
  });

  function upsert(workerId, patch) {
    return setDoc(doc(db, 'yujian_placementBilling', workerId), patch, { merge: true });
  }

  if (!canViewPage) return <NoAccess />;

  async function handleSave(data) {
    const { id: _id, workerId, ...rest } = data;
    await upsert(workerId, rest);
    setEditing(null);
  }

  async function handleClear(workerId) {
    if (!window.confirm('這會清空這位工人已經填過的金額/收取時間/備註，確定要繼續嗎？')) return;
    await setDoc(doc(db, 'yujian_placementBilling', workerId), {});
  }

  const searchQuery = q.trim().toLowerCase();
  // 按過「已結案」的紀錄從清單消失（資料還在，下載完整資料時仍會包含）。
  const items = [...progressByWorker.keys()]
    .map((workerId) => {
      const p = progressByWorker.get(workerId);
      const b = billingByWorker.get(workerId) || {};
      const w = workerById(workerId);
      const serviceFeeMode = b.serviceFeeMode === 'monthly' ? 'monthly' : 'annual';
      return {
        id: workerId, workerId, ...b,
        serviceFeeMode,
        serviceFeeModeLabel: serviceFeeMode === 'monthly' ? '月繳' : '年繳',
        processingFeeTotal: sumPayments(b.processingFeePayments),
        workerNo: workerLabel(w),
        workerName: w?.chineseName || w?.originalName || '(未設定)',
        employerName: p.employerName || '(未設定)',
        entryDate: p.entryDate || '',
        nationality: p.nationality || '未指定國籍',
      };
    })
    .filter((r) => showClosed || !r.confirmedClosed)
    .filter((r) => !searchQuery || `${r.workerNo} ${r.workerName} ${r.employerName}`.toLowerCase().includes(searchQuery));

  const groups = {};
  items.forEach((r) => { (groups[r.nationality] ||= []).push(r); });
  const nationalities = Object.keys(groups).sort((a, b) => a.localeCompare(b));

  function cellValue(r, key) {
    if (key === 'year1ServiceFeeAmount' || key === 'year1ServiceFeeDate'
      || key === 'year2ServiceFeeAmount' || key === 'year2ServiceFeeDate'
      || key === 'year3ServiceFeeAmount' || key === 'year3ServiceFeeDate') {
      if (r.serviceFeeMode === 'monthly') return '—';
    }
    if (key === 'monthlyServiceFeeAmount' && r.serviceFeeMode !== 'monthly') return '—';
    const value = r[key];
    if (AMOUNT_KEYS.has(key)) return value ? Number(value).toLocaleString() : '—';
    return value || '—';
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>收款紀錄</h2>
          <div className="page-desc">依國籍分類，自動帶入「申辦進度追蹤」目前的工人名單，記錄每位工人的辦件費、服務費與業務獎金{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <ImportExportButtons rows={items} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">名單依「申辦進度追蹤」「已入台名單」目前的工人自動帶入，不需要另外新增或同步；工人在這兩份名單裡都被刪除，這裡也會自動跟著消失。按「編輯」可以新增/刪除辦件費收款、設定服務費收取方式與金額。按過「結案」的紀錄會從清單消失（資料還在），勾「顯示已結案」可以找回來並按「復原」。「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「人員ID」欄位），辦件費收款明細不會出現在 CSV 裡、重新匯入後仍會保留；上傳後會完全取代目前所有收款紀錄的其他欄位，請先下載備份再匯入。</p>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <input placeholder="搜尋工人編號、工人名稱或雇主名稱" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          顯示已結案
        </label>
        <ColumnPicker columns={LIST_COLUMNS} visibleKeys={visibleKeys} onToggle={toggleColumn} />
      </div>
      {!loading && items.length > 0 && (
        <p className="muted" style={{ marginBottom: 12 }}>辦件費小計（全部）：{items.reduce((sum, r) => sum + r.processingFeeTotal, 0).toLocaleString()} 元</p>
      )}
      {loading ? <p className="muted">載入中…</p> : (
        nationalities.length === 0 ? <p className="muted">沒有資料</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {nationalities.map((nationality) => (
              <div className="card" key={nationality} style={{ overflowX: 'auto' }}>
                <h4 style={{ marginTop: 0 }}>
                  {nationality} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{groups[nationality].length} 筆・辦件費小計 {groups[nationality].reduce((sum, r) => sum + r.processingFeeTotal, 0).toLocaleString()} 元</span>
                </h4>
                <div className="table-wrap"><table>
                  <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}{canEditPage && <th></th>}</tr></thead>
                  <tbody>
                    {groups[nationality].map((r) => (
                      <tr key={r.id}>
                        {columns.map((c) => <td key={c.key}>{cellValue(r, c.key)}</td>)}
                        {canEditPage && (
                          <td className="row-actions">
                            <button onClick={() => setEditing(r)}>編輯</button>
                            <button className="danger" onClick={() => handleClear(r.workerId)}>刪除</button>
                            {r.confirmedClosed
                              ? <button onClick={() => upsert(r.workerId, { confirmedClosed: false })}>復原</button>
                              : <button onClick={() => upsert(r.workerId, { confirmedClosed: true })}>結案</button>}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            ))}
          </div>
        )
      )}
      {editing && <BillingFormModal initial={editing} onCancel={() => setEditing(null)} onSave={handleSave} />}
    </div>
  );
}

// 年繳服務費第一/二/三年金額欄位還是空的（還沒填過）時，打開編輯視窗就
// 先帶入 2000 當預設值，省得每個新工人都要手動輸入；已經填過的工人
// 金額維持原值，不會被蓋掉。
function withDefaultAnnualAmounts(initial) {
  const form = { ...initial };
  ANNUAL_FEE_ITEMS.forEach((f) => {
    if (!form[f.amountKey]) form[f.amountKey] = 2000;
  });
  return form;
}

function BillingFormModal({ initial, onCancel, onSave }) {
  const [form, setForm] = useState(() => withDefaultAnnualAmounts(initial));
  const [paymentType, setPaymentType] = useState(PAYMENT_TYPES[0]);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));

  function setField(key, value) {
    setForm({ ...form, [key]: value });
  }

  function addPayment() {
    if (!paymentAmount) return;
    const payment = { id: newNoteId(), type: paymentType, amount: paymentAmount, date: paymentDate };
    setForm({ ...form, processingFeePayments: [...(form.processingFeePayments || []), payment] });
    setPaymentAmount('');
  }

  function removePayment(paymentId) {
    setForm({ ...form, processingFeePayments: (form.processingFeePayments || []).filter((p) => p.id !== paymentId) });
  }

  const payments = (form.processingFeePayments || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const serviceFeeMode = form.serviceFeeMode === 'monthly' ? 'monthly' : 'annual';

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>編輯收款紀錄 — {form.workerNo} {form.workerName}（雇主：{form.employerName}）</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <h4>辦件費</h4>
          <ul className="note-list">
            {payments.map((p) => (
              <li key={p.id}>
                <div className="row-actions">
                  <span>{p.date}</span>
                  <span className="tag tag-grey">{p.type}</span>
                  <span style={{ flex: 1 }}>{Number(p.amount).toLocaleString()}</span>
                  <button type="button" className="danger" onClick={() => removePayment(p.id)}>刪除</button>
                </div>
              </li>
            ))}
            {payments.length === 0 && <li className="muted">尚無辦件費收款</li>}
          </ul>
          <div className="row-actions" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
            <select value={paymentType} onChange={(e) => setPaymentType(e.target.value)}>
              {PAYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input type="text" inputMode="decimal" placeholder="金額" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} style={{ width: 100 }} />
            <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            <button type="button" onClick={addPayment}>+ 新增收款</button>
          </div>

          {SIMPLE_FEE_ITEMS.map((f) => (
            <div key={f.amountKey}>
              <h4>{f.label}</h4>
              <div className="form-grid">
                <label>
                  金額
                  <input type="text" inputMode="decimal" value={form[f.amountKey] || ''} onChange={(e) => setField(f.amountKey, e.target.value)} />
                </label>
                <label>
                  收取時間
                  <input type="date" value={form[f.dateKey] || ''} onChange={(e) => setField(f.dateKey, e.target.value)} />
                </label>
              </div>
            </div>
          ))}

          <h4>服務費收取方式</h4>
          <div className="row-actions" style={{ marginBottom: 12 }}>
            <label><input type="radio" name="serviceFeeMode" checked={serviceFeeMode === 'annual'} onChange={() => setField('serviceFeeMode', 'annual')} /> 年繳</label>
            <label><input type="radio" name="serviceFeeMode" checked={serviceFeeMode === 'monthly'} onChange={() => setField('serviceFeeMode', 'monthly')} /> 月繳</label>
          </div>
          {serviceFeeMode === 'monthly' ? (
            <label style={{ display: 'block', marginBottom: 16 }}>
              每月應收金額
              <input type="text" inputMode="decimal" value={form.monthlyServiceFeeAmount || ''} onChange={(e) => setField('monthlyServiceFeeAmount', e.target.value)} />
            </label>
          ) : ANNUAL_FEE_ITEMS.map((f) => (
            <div key={f.amountKey}>
              <h4>{f.label}</h4>
              <div className="form-grid">
                <label>
                  金額
                  <input type="text" inputMode="decimal" value={form[f.amountKey] || ''} onChange={(e) => setField(f.amountKey, e.target.value)} />
                </label>
                <label>
                  收取時間
                  <input type="date" value={form[f.dateKey] || ''} onChange={(e) => setField(f.dateKey, e.target.value)} />
                </label>
              </div>
            </div>
          ))}

          <label style={{ display: 'block', marginTop: 16 }}>
            備註
            <textarea rows={3} value={form.notes || ''} onChange={(e) => setField('notes', e.target.value)} />
          </label>

          <div className="row-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="primary">儲存</button>
            <button type="button" onClick={onCancel}>取消</button>
          </div>
        </form>
      </div>
    </div>
  );
}
