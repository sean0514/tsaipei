import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit, canView as computeCanView } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { exportEntityCSV } from '../../lib/csv';
import { useColumnVisibility } from '../../lib/useColumnVisibility';
import ColumnPicker from '../../components/ColumnPicker';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';

function currentMonthStr() {
  return new Date().toISOString().slice(0, 7);
}

// 每筆請款紀錄對應「安置中名單」裡一位工人、一個月份——辦件費跟年度服務費
// 不是每個月都會收，沒有這個月的費用時金額留空、狀態維持「不適用」即可，
// 每月服務費則是每個月都會產生，預設「未收款」。
const FEE_STATUSES = ['不適用', '未收款', '已收款'];

const LIST_COLUMNS = [
  { key: 'worker', label: '工人編號' },
  { key: 'month', label: '月份' },
  { key: 'processingFeeAmount', label: '辦件費金額' },
  { key: 'processingFeeDate', label: '辦件費收取時間' },
  { key: 'processingFeeStatus', label: '辦件費狀態' },
  { key: 'monthlyServiceFeeAmount', label: '每月服務費金額' },
  { key: 'monthlyServiceFeeStatus', label: '每月服務費狀態' },
  { key: 'annualServiceFeeAmount', label: '年度服務費金額' },
  { key: 'annualServiceFeeDate', label: '年度服務費收取時間' },
  { key: 'annualServiceFeeStatus', label: '年度服務費狀態' },
  { key: 'notes', label: '備註' },
];

const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'workerId', label: '人員ID' }, { key: 'month', label: '月份' },
  { key: 'processingFeeAmount', label: '辦件費金額', type: 'number' }, { key: 'processingFeeDate', label: '辦件費收取時間', type: 'date' }, { key: 'processingFeeStatus', label: '辦件費狀態' },
  { key: 'monthlyServiceFeeAmount', label: '每月服務費金額', type: 'number' }, { key: 'monthlyServiceFeeStatus', label: '每月服務費狀態' },
  { key: 'annualServiceFeeAmount', label: '年度服務費金額', type: 'number' }, { key: 'annualServiceFeeDate', label: '年度服務費收取時間', type: 'date' }, { key: 'annualServiceFeeStatus', label: '年度服務費狀態' },
  { key: 'notes', label: '備註' },
];

export default function PlacementBillingPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'placementBilling', role, overrides);
  const canViewPage = computeCanView(system, 'placementBilling', role, overrides);
  const { rows, loading, add, update, remove } = useCollection('yujian_placementBilling');
  const { rows: placementList } = useCollection('yujian_placementList');
  const { rows: workers } = useCollection('yujian_workers');
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState(currentMonthStr());
  const { handleExport, handleImport } = useCsvOverwrite('yujian_placementBilling', CSV_FIELDS, { entityLabel: '安置人員請款', requiredKeys: ['workerId', 'month'], canEdit: canEditPage });
  const { visibleKeys, toggleColumn } = useColumnVisibility(LIST_COLUMNS);
  const columns = LIST_COLUMNS.filter((c) => visibleKeys.has(c.key));

  // 下拉選單只列「安置中名單」裡還在安置中（還沒確認離台）的工人——這個
  // 請款頁面本來就是為了這群沒有雇主、待在安置地點的人設計的。
  const placedWorkerIds = new Set(placementList.filter((r) => !r.confirmedDeparted).map((r) => r.workerId));
  const placedWorkers = workers.filter((w) => placedWorkerIds.has(w.id));

  function workerName(id) {
    return workerLabel(workers.find((w) => w.id === id));
  }

  function handleDownloadMonth() {
    const monthRows = rows.filter((r) => r.month === month);
    exportEntityCSV(monthRows, CSV_FIELDS, `安置人員請款_${month}`);
  }

  const searchQuery = q.trim().toLowerCase();
  const filtered = rows
    .filter((r) => !searchQuery || `${workerName(r.workerId)} ${r.month || ''}`.toLowerCase().includes(searchQuery))
    .slice()
    .sort((a, b) => (b.month || '').localeCompare(a.month || ''));

  if (!canViewPage) return <NoAccess />;

  async function handleSave(data) {
    if (data.id) {
      const { id, ...rest } = data;
      await update(id, rest);
    } else {
      await add(data);
    }
    setEditing(null);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>安置人員請款</h2>
          <div className="page-desc">安置中名單工人的每月請款項目：辦件費、每月服務費、年度服務費{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          {canEditPage && <button className="primary" onClick={() => setEditing({ month, processingFeeStatus: '不適用', monthlyServiceFeeStatus: '未收款', annualServiceFeeStatus: '不適用' })}>+ 新增請款紀錄</button>}
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button onClick={handleDownloadMonth}>下載此月份資料</button>
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「人員ID」欄位）；上傳後會完全取代目前所有請款紀錄，請先下載備份再匯入。「下載此月份資料」依「月份」篩選。</p>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'start', marginBottom: 16, flexWrap: 'wrap' }}>
        <input placeholder="搜尋工人編號或月份" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        <ColumnPicker columns={LIST_COLUMNS} visibleKeys={visibleKeys} onToggle={toggleColumn} />
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        <div className="table-wrap"><table>
          <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}{canEditPage && <th></th>}</tr></thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                {columns.map((c) => {
                  if (c.key === 'worker') return <td key={c.key}>{workerName(r.workerId)}</td>;
                  if (c.key.endsWith('Amount')) return <td key={c.key}>{r[c.key] ? Number(r[c.key]).toLocaleString() : '—'}</td>;
                  return <td key={c.key}>{r[c.key] || '—'}</td>;
                })}
                {canEditPage && (
                  <td className="row-actions">
                    <button onClick={() => setEditing(r)}>編輯</button>
                    <button className="danger" onClick={() => remove(r.id)}>刪除</button>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={columns.length + (canEditPage ? 1 : 0)} className="muted">沒有資料</td></tr>}
          </tbody>
        </table></div>
      )}
      {editing && <PlacementBillingFormModal initial={editing} workers={placedWorkers} onCancel={() => setEditing(null)} onSave={handleSave} />}
    </div>
  );
}

function PlacementBillingFormModal({ initial, workers, onCancel, onSave }) {
  const [form, setForm] = useState(initial);

  function setField(key, value) {
    setForm({ ...form, [key]: value });
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? '編輯請款紀錄' : '新增請款紀錄'}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            <label>
              工人編號
              <select required value={form.workerId || ''} onChange={(e) => setField('workerId', e.target.value)}>
                <option value="" disabled>請選擇</option>
                {workers.map((w) => <option key={w.id} value={w.id}>{workerLabel(w)}</option>)}
              </select>
            </label>
            <label>
              月份
              <input type="month" required value={form.month || ''} onChange={(e) => setField('month', e.target.value)} />
            </label>
          </div>

          <h4>辦件費</h4>
          <div className="form-grid">
            <label>
              金額
              <input type="number" value={form.processingFeeAmount || ''} onChange={(e) => setField('processingFeeAmount', e.target.value)} />
            </label>
            <label>
              收取時間
              <input type="date" value={form.processingFeeDate || ''} onChange={(e) => setField('processingFeeDate', e.target.value)} />
            </label>
            <label>
              狀態
              <select value={form.processingFeeStatus || '不適用'} onChange={(e) => setField('processingFeeStatus', e.target.value)}>
                {FEE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <h4>每月服務費</h4>
          <div className="form-grid">
            <label>
              金額
              <input type="number" value={form.monthlyServiceFeeAmount || ''} onChange={(e) => setField('monthlyServiceFeeAmount', e.target.value)} />
            </label>
            <label>
              狀態
              <select value={form.monthlyServiceFeeStatus || '未收款'} onChange={(e) => setField('monthlyServiceFeeStatus', e.target.value)}>
                {FEE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <h4>年度服務費</h4>
          <div className="form-grid">
            <label>
              金額
              <input type="number" value={form.annualServiceFeeAmount || ''} onChange={(e) => setField('annualServiceFeeAmount', e.target.value)} />
            </label>
            <label>
              收取時間
              <input type="date" value={form.annualServiceFeeDate || ''} onChange={(e) => setField('annualServiceFeeDate', e.target.value)} />
            </label>
            <label>
              狀態
              <select value={form.annualServiceFeeStatus || '不適用'} onChange={(e) => setField('annualServiceFeeStatus', e.target.value)}>
                {FEE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>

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
