import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit, canView as computeCanView } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { useColumnVisibility } from '../../lib/useColumnVisibility';
import ColumnPicker from '../../components/ColumnPicker';
import NoAccess from '../../components/NoAccess';
import { workerLabel } from './WorkersPage';

// 三年服務費各自有自己的收取時間（三年通常不是同一天收），辦件費也有
// 自己的收取時間——每個收取時間欄位旁邊都是「確認收取」按鈕，按一下直接
// 帶入今天日期，不用手動選日期；已經有日期時改成「清除」，避免按錯了
// 改不回去。
const FEE_ITEMS = [
  { amountKey: 'processingFeeAmount', dateKey: 'processingFeeDate', label: '辦件費' },
  { amountKey: 'year1ServiceFeeAmount', dateKey: 'year1ServiceFeeDate', label: '第一年服務費' },
  { amountKey: 'year2ServiceFeeAmount', dateKey: 'year2ServiceFeeDate', label: '第二年服務費' },
  { amountKey: 'year3ServiceFeeAmount', dateKey: 'year3ServiceFeeDate', label: '第三年服務費' },
];

const LIST_COLUMNS = [
  { key: 'workerNo', label: '工人編號' },
  { key: 'workerName', label: '工人名稱' },
  { key: 'employerName', label: '雇主名稱' },
  { key: 'processingFeeAmount', label: '辦件費金額' },
  { key: 'processingFeeDate', label: '辦件費收取時間' },
  { key: 'year1ServiceFeeAmount', label: '第一年服務費' },
  { key: 'year1ServiceFeeDate', label: '第一年收取時間' },
  { key: 'year2ServiceFeeAmount', label: '第二年服務費' },
  { key: 'year2ServiceFeeDate', label: '第二年收取時間' },
  { key: 'year3ServiceFeeAmount', label: '第三年服務費' },
  { key: 'year3ServiceFeeDate', label: '第三年收取時間' },
  { key: 'notes', label: '備註' },
];

// CSV 只帶得動實際存在文件裡的欄位，不包含 workerNo/workerName/employerName
// 這些查表才算出來的顯示用欄位（保留「人員ID」「雇主ID」才能正確對應匯入）。
const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'workerId', label: '人員ID' }, { key: 'employerId', label: '雇主ID' },
  ...FEE_ITEMS.flatMap((f) => [{ key: f.amountKey, label: `${f.label}金額`, type: 'number' }, { key: f.dateKey, label: `${f.label}收取時間`, type: 'date' }]),
  { key: 'notes', label: '備註' }, { key: 'confirmedClosed', label: '已結案' },
];

export default function MonthlyBillingPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'monthlyBilling', role, overrides);
  const canViewPage = computeCanView(system, 'monthlyBilling', role, overrides);
  const { rows, loading, add, update, remove } = useCollection('yujian_placementBilling');
  const { rows: workers } = useCollection('yujian_workers');
  const { rows: employers } = useCollection('yujian_employers');
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const { handleExport, handleImport } = useCsvOverwrite('yujian_placementBilling', CSV_FIELDS, { entityLabel: '請款紀錄', requiredKeys: ['workerId'], canEdit: canEditPage });
  const { visibleKeys, toggleColumn } = useColumnVisibility(LIST_COLUMNS);
  const columns = LIST_COLUMNS.filter((c) => visibleKeys.has(c.key));

  function workerById(id) {
    return workers.find((w) => w.id === id);
  }
  function employerName(id) {
    return employers.find((e) => e.id === id)?.employerName || '(未設定)';
  }

  const searchQuery = q.trim().toLowerCase();
  // 按過「已結案」的紀錄從清單消失（資料還在，下載完整資料時仍會包含）。
  const items = rows
    .filter((r) => !r.confirmedClosed)
    .map((r) => {
      const w = workerById(r.workerId);
      return {
        ...r,
        workerNo: workerLabel(w),
        workerName: w?.chineseName || w?.originalName || '(未設定)',
        employerName: employerName(r.employerId),
        nationality: w?.nationality || '未指定國籍',
      };
    })
    .filter((r) => !searchQuery || `${r.workerNo} ${r.workerName} ${r.employerName}`.toLowerCase().includes(searchQuery));

  const groups = {};
  items.forEach((r) => { (groups[r.nationality] ||= []).push(r); });
  const nationalities = Object.keys(groups).sort((a, b) => a.localeCompare(b));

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
          <h2>請款紀錄</h2>
          <div className="page-desc">依國籍分類，記錄每位工人的辦件費與第一/二/三年服務費{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          {canEditPage && <button className="primary" onClick={() => setEditing({})}>+ 新增請款紀錄</button>}
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「人員ID」「雇主ID」欄位）；上傳後會完全取代目前所有請款紀錄，請先下載備份再匯入。</p>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'start', marginBottom: 16, flexWrap: 'wrap' }}>
        <input placeholder="搜尋工人編號、工人名稱或雇主名稱" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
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
                          if (c.key.endsWith('Amount')) return <td key={c.key}>{r[c.key] ? Number(r[c.key]).toLocaleString() : '—'}</td>;
                          if (c.key.endsWith('Date')) {
                            return (
                              <td key={c.key} className="row-actions">
                                <span>{r[c.key] || '未收取'}</span>
                                {canEditPage && (
                                  r[c.key]
                                    ? <button onClick={() => update(r.id, { [c.key]: '' })}>清除</button>
                                    : <button onClick={() => update(r.id, { [c.key]: new Date().toISOString().slice(0, 10) })}>確認收取</button>
                                )}
                              </td>
                            );
                          }
                          return <td key={c.key}>{r[c.key] || '—'}</td>;
                        })}
                        {canEditPage && (
                          <td className="row-actions">
                            <button onClick={() => setEditing(r)}>編輯</button>
                            <button className="danger" onClick={() => remove(r.id)}>刪除</button>
                            <button onClick={() => update(r.id, { confirmedClosed: true })}>結案</button>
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
      {editing && <BillingFormModal initial={editing} workers={workers} employers={employers} onCancel={() => setEditing(null)} onSave={handleSave} />}
    </div>
  );
}

function BillingFormModal({ initial, workers, employers, onCancel, onSave }) {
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
              雇主名稱
              <select value={form.employerId || ''} onChange={(e) => setField('employerId', e.target.value)}>
                <option value="">無雇主</option>
                {employers.map((e2) => <option key={e2.id} value={e2.id}>{e2.employerName}</option>)}
              </select>
            </label>
          </div>

          {FEE_ITEMS.map((f) => (
            <div key={f.amountKey}>
              <h4>{f.label}</h4>
              <div className="form-grid">
                <label>
                  金額
                  <input type="number" value={form[f.amountKey] || ''} onChange={(e) => setField(f.amountKey, e.target.value)} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column' }}>
                  收取時間
                  <div className="row-actions">
                    <span>{form[f.dateKey] || '未收取'}</span>
                    {form[f.dateKey]
                      ? <button type="button" onClick={() => setField(f.dateKey, '')}>清除</button>
                      : <button type="button" onClick={() => setField(f.dateKey, new Date().toISOString().slice(0, 10))}>確認收取</button>}
                  </div>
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
