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

// 三年服務費各自有自己的收取時間（三年通常不是同一天收），辦件費也有
// 自己的收取時間——收取時間用 <input type="date"> 直接選日期，不用猜
// 是不是今天；金額欄位直接在表格裡輸入，不用另外開「編輯」視窗。
const FEE_ITEMS = [
  { amountKey: 'processingFeeAmount', dateKey: 'processingFeeDate', label: '辦件費' },
  { amountKey: 'foreignFeeAmount', dateKey: 'foreignFeeDate', label: '國外費用' },
  { amountKey: 'year1ServiceFeeAmount', dateKey: 'year1ServiceFeeDate', label: '第一年服務費' },
  { amountKey: 'year2ServiceFeeAmount', dateKey: 'year2ServiceFeeDate', label: '第二年服務費' },
  { amountKey: 'year3ServiceFeeAmount', dateKey: 'year3ServiceFeeDate', label: '第三年服務費' },
  { amountKey: 'salesBonusAmount', dateKey: 'salesBonusDate', label: '業務獎金' },
];

const LIST_COLUMNS = [
  { key: 'workerNo', label: '工人編號' },
  { key: 'workerName', label: '工人名稱' },
  { key: 'employerName', label: '雇主名稱' },
  { key: 'entryDate', label: '入境時間' },
  { key: 'processingFeeAmount', label: '辦件費金額' },
  { key: 'processingFeeDate', label: '收取時間' },
  { key: 'foreignFeeAmount', label: '國外費用' },
  { key: 'foreignFeeDate', label: '收取時間' },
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

// CSV 只帶得動實際存在文件裡的欄位，不包含 workerNo/workerName/employerName
// 這些查表才算出來的顯示用欄位。id/workerId 永遠相同（文件 ID 就是
// workerId），即使這個工人目前還沒有任何收款資料、文件根本不存在，匯出
// 時也一定會帶上 workerId 當作 id——這樣重新匯入時才會準確寫回同一個
// workerId 對應的文件，而不是變成一筆跟任何工人都兜不起來的新文件。
// 表格裡哪些欄位是「金額」「收取時間」輸入框——只認真的費用項目（來自
// FEE_ITEMS），不要用欄位名稱是不是以 Amount/Date 結尾去猜，不然「入境
// 時間」（entryDate，來自申辦進度追蹤/已入台名單，這裡唯讀顯示用）這種
// 單純顯示欄位會被誤判成收款紀錄自己的收取時間輸入框，寫壞資料。
const AMOUNT_KEYS = new Set(FEE_ITEMS.map((f) => f.amountKey));
const DATE_KEYS = new Set(FEE_ITEMS.map((f) => f.dateKey));

const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'workerId', label: '人員ID' },
  ...FEE_ITEMS.flatMap((f) => [{ key: f.amountKey, label: `${f.label}金額`, type: 'number' }, { key: f.dateKey, label: `${f.label}收取時間`, type: 'date' }]),
  { key: 'notes', label: '備註' }, { key: 'confirmedClosed', label: '已結案' },
];

// 金額欄位直接在表格裡輸入——如果直接把 value 綁定遠端資料、每打一個字
// 就送出去，打字途中 Firestore 回傳的新快照會把輸入框的值蓋掉、游標
// 也會跳掉；改成先用本地 state 暫存使用者正在打的內容，放開焦點
// （onBlur）才真的寫回去。呼叫端在 key 帶入目前的遠端值，遠端值真的
// 變動時（例如換了別人編輯）元件會重新掛載、本地暫存值才會跟著重置，
// 不需要額外用 effect 去同步。
// 故意不用 <input type="number">：瀏覽器對這種輸入框的「合法值」判斷
// 很嚴格，中文輸入法或某些鍵盤打出來的全形數字之類不符合它認定格式的
// 字元，會直接把 value 清成空字串——使用者會看到剛打的字立刻消失，連
// 打都打不進去，不是存檔失敗。改用一般文字輸入框＋inputMode="decimal"
// （手機會喚出數字鍵盤，但不會幫忙擋字元），輸入什麼就顯示什麼。
function AmountCell({ value, onCommit, editable }) {
  const [draft, setDraft] = useState(value ?? '');
  if (!editable) return <td>{value ? Number(value).toLocaleString() : '—'}</td>;
  return (
    <td>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== (value ?? '')) onCommit(draft); }}
        style={{ width: 100 }}
      />
    </td>
  );
}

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
  // 這裡也會自動跟著消失，完全不會有「兩份資料對不起來」或「自動建立/
  // 清理互相競爭」的問題，畫面自然不會無緣無故跳動。
  // 已入台名單本來就是申辦進度追蹤案件送工後自動複製過去的一份（兩邊
  // 多半會是同一個工人），但已入台名單也可以直接手動新增、不一定有對應
  // 的申辦進度追蹤案件——兩份都要看，同一個工人只在申辦進度追蹤出現
  // 的話用那一筆，兩邊都有就以申辦進度追蹤優先，確保同一個工人只會在
  // 這裡出現一次。
  // 每位工人填過的金額/收取時間/備註另外存在 yujian_placementBilling，
  // 文件 ID 固定用 workerId；還沒填過的工人那份文件根本不存在，用預設
  // 空值顯示就好，不用特地去建立一筆空白紀錄。
  // 申辦進度追蹤/已入台名單的案件不一定都有連結到工人編號（手動新增、
  // 還沒選定工人的案件也可以先建立），這種案件不能直接被排除在收款
  // 紀錄之外——沒有 workerId 時改用這筆案件自己的文件 ID 當作識別鍵，
  // 一樣能單獨記錄金額/收取時間，只是工人名稱/編號會顯示未設定。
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
      return {
        id: workerId, workerId, ...b,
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

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>收款紀錄</h2>
          <div className="page-desc">依國籍分類，自動帶入「申辦進度追蹤」目前的工人名單，記錄每位工人的辦件費與第一/二/三年服務費{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <ImportExportButtons rows={items} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">名單依「申辦進度追蹤」「已入台名單」目前的工人自動帶入，不需要另外新增或同步；工人在這兩份名單裡都被刪除，這裡也會自動跟著消失。按過「結案」的紀錄會從清單消失（資料還在），勾「顯示已結案」可以找回來並按「復原」。「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「人員ID」欄位）；上傳後會完全取代目前所有收款紀錄，請先下載備份再匯入。</p>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <input placeholder="搜尋工人編號、工人名稱或雇主名稱" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          顯示已結案
        </label>
        <ColumnPicker columns={LIST_COLUMNS} visibleKeys={visibleKeys} onToggle={toggleColumn} />
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        nationalities.length === 0 ? <p className="muted">沒有資料</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {nationalities.map((nationality) => (
              <div className="card" key={nationality} style={{ overflowX: 'auto' }}>
                <h4 style={{ marginTop: 0 }}>{nationality} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{groups[nationality].length} 筆</span></h4>
                <div className="table-wrap"><table>
                  <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}{canEditPage && <th></th>}</tr></thead>
                  <tbody>
                    {groups[nationality].map((r) => (
                      <tr key={r.id}>
                        {columns.map((c) => {
                          if (AMOUNT_KEYS.has(c.key)) {
                            return (
                              <AmountCell
                                key={`${c.key}-${r[c.key] ?? ''}`}
                                value={r[c.key]}
                                editable={canEditPage}
                                onCommit={(v) => upsert(r.workerId, { [c.key]: v })}
                              />
                            );
                          }
                          if (DATE_KEYS.has(c.key)) {
                            return (
                              <td key={c.key}>
                                {canEditPage ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <input type="date" value={r[c.key] || ''} onChange={(e) => upsert(r.workerId, { [c.key]: e.target.value })} />
                                    {r[c.key] && <button onClick={() => upsert(r.workerId, { [c.key]: '' })}>清除</button>}
                                  </div>
                                ) : (r[c.key] || '未收取')}
                              </td>
                            );
                          }
                          return <td key={c.key}>{r[c.key] || '—'}</td>;
                        })}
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

function BillingFormModal({ initial, onCancel, onSave }) {
  const [form, setForm] = useState(initial);

  function setField(key, value) {
    setForm({ ...form, [key]: value });
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>編輯收款紀錄 — {form.workerNo} {form.workerName}（雇主：{form.employerName}）</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          {FEE_ITEMS.map((f) => (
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
