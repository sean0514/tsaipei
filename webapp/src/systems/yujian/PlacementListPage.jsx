import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit, canView as computeCanView } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { useColumnVisibility } from '../../lib/useColumnVisibility';
import ColumnPicker from '../../components/ColumnPicker';
import { workerLabel } from './WorkersPage';
import NoAccess from '../../components/NoAccess';
import { scopeByTaiwanAgency } from '../../lib/agencyScope';

// 還沒有正式雇主、先安排在其他地方（宿舍/訓練中心等）待命的看護/家事人員名單。
const PLACEMENT_STATUS = ['安置中', '已就業', '已離境', '已離台', '其他'];

const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'workerId', label: '人員ID' }, { key: 'placementLocation', label: '安置地點' },
  { key: 'placementStartDate', label: '安置開始日期' }, { key: 'placementEndDate', label: '安置結束日期' }, { key: 'responsibleRep', label: '負責業務' }, { key: 'contactPerson', label: '聯絡人' }, { key: 'contactPhone', label: '聯絡電話' },
  { key: 'status', label: '狀態' }, { key: 'notes', label: '備註' }, { key: 'confirmedDeparted', label: '確認離台' },
];

// 負責業務：這筆安置紀錄由哪個業務人員負責，「安置人員請款」會帶這個
// 欄位過去顯示，方便會計知道請款有問題時該找誰。安置結束日期：還在
// 安置中就留空，安置費算到今天；填了結束日期後，「安置人員請款」改成
// 算到這個結束日期為止，不會因為之後一直沒處理而繼續往上累加天數。
const COLUMNS = [
  { key: 'worker', label: '工人編號' }, { key: 'nationality', label: '國籍' }, { key: 'entryDate', label: '入境日期' },
  { key: 'placementLocation', label: '安置地點' }, { key: 'placementStartDate', label: '安置開始日期' }, { key: 'placementEndDate', label: '安置結束日期' }, { key: 'responsibleRep', label: '負責業務' },
  { key: 'contactPerson', label: '聯絡人' }, { key: 'contactPhone', label: '聯絡電話' }, { key: 'status', label: '狀態' }, { key: 'notes', label: '備註' },
];

export default function PlacementListPage() {
  const { system, role, overrides, userTaiwanAgency } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'placementList', role, overrides);
  const canViewPage = computeCanView(system, 'placementList', role, overrides);
  const { rows: allRows, loading, add, update, remove } = useCollection('yujian_placementList');
  const { rows: workers } = useCollection('yujian_workers');
  const { rows: matches } = useCollection('yujian_matches');
  // 安置中名單本身沒存台仲（已經沒有現職雇主），改用這個工人過去所有媒合
  // 紀錄關聯到的台仲——只要其中任一個是業務人員自己的台仲，就看得到。
  const rows = scopeByTaiwanAgency(allRows, {
    role, userTaiwanAgency, getAgencies: (r) => matches.filter((m) => m.workerId === r.workerId).map((m) => m.taiwanAgency),
  });
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const { handleExport, handleImport } = useCsvOverwrite('yujian_placementList', CSV_FIELDS, { entityLabel: '安置中名單', requiredKeys: ['workerId'], canEdit: canEditPage });
  const { visibleKeys, toggleColumn } = useColumnVisibility(COLUMNS);
  const columns = COLUMNS.filter((c) => visibleKeys.has(c.key));

  const workerById = (id) => workers.find((w) => w.id === id);
  const workerName = (id) => workerLabel(workerById(id));

  const searchQuery = q.trim().toLowerCase();
  // 按過「確認離台」的紀錄從清單消失（資料還在，下載完整資料時仍會包含）。
  const filtered = rows
    .filter((r) => !r.confirmedDeparted)
    .filter((r) => !searchQuery || `${workerName(r.workerId)} ${r.placementLocation || ''}`.toLowerCase().includes(searchQuery));
  const departed = filtered.filter((r) => r.status === '已就業' || r.status === '已離境' || r.status === '已離台');
  const inPlacement = filtered.filter((r) => !departed.includes(r));

  if (!canViewPage) return <NoAccess />;

  async function handleSave(data) {
    if (data.id) {
      const { id, ...rest } = data;
      await update(id, rest);
    } else {
      await add({ status: '安置中', ...data });
    }
    setEditing(null);
  }

  async function confirmDeparted(id) {
    await update(id, { confirmedDeparted: true });
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>安置中名單</h2>
          <div className="page-desc">還沒有正式雇主、先安排在其他地方待命的人員{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          {canEditPage && <button className="primary" onClick={() => setEditing({})}>+ 新增安置紀錄</button>}
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">狀態為「已離台」的紀錄，按「確認離台」後會從清單消失（資料仍保留，下載完整資料時仍會包含）。「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「人員ID」欄位）；上傳後會完全取代目前所有安置中名單資料，請先下載備份再匯入。</p>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'start', marginBottom: 16, flexWrap: 'wrap' }}>
        <input placeholder="搜尋工人編號或安置地點" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        <ColumnPicker columns={COLUMNS} visibleKeys={visibleKeys} onToggle={toggleColumn} />
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card" style={{ overflowX: 'auto' }}>
            <h4 style={{ marginTop: 0 }}>安置中 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{inPlacement.length} 人</span></h4>
            <PlacementTable items={inPlacement} columns={columns} canEditPage={canEditPage} workerById={workerById} workerName={workerName} onEdit={setEditing} onRemove={remove} />
          </div>
          <div className="card" style={{ overflowX: 'auto' }}>
            <h4 style={{ marginTop: 0 }}>已轉出或離境 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{departed.length} 人</span></h4>
            <PlacementTable items={departed} columns={columns} canEditPage={canEditPage} workerById={workerById} workerName={workerName} onEdit={setEditing} onRemove={remove} onConfirmDeparted={confirmDeparted} />
          </div>
        </div>
      )}
      {editing && <PlacementFormModal initial={editing} workers={workers} onCancel={() => setEditing(null)} onSave={handleSave} />}
    </div>
  );
}

function PlacementTable({ items, columns, canEditPage, workerById, workerName, onEdit, onRemove, onConfirmDeparted }) {
  return (
    <div className="table-wrap"><table>
      <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}{canEditPage && <th></th>}</tr></thead>
      <tbody>
        {items.map((r) => {
          const w = workerById(r.workerId);
          return (
            <tr key={r.id}>
              {columns.map((c) => {
                if (c.key === 'worker') return <td key={c.key}>{workerName(r.workerId)}</td>;
                if (c.key === 'nationality') return <td key={c.key}>{w?.nationality || '—'}</td>;
                if (c.key === 'entryDate') return <td key={c.key}>{w?.entryDate || '—'}</td>;
                return <td key={c.key}>{r[c.key] || '—'}</td>;
              })}
              {canEditPage && (
                <td className="row-actions">
                  <button onClick={() => onEdit(r)}>編輯</button>
                  <button className="danger" onClick={() => onRemove(r.id)}>刪除</button>
                  {r.status === '已離台' && <button onClick={() => onConfirmDeparted(r.id)}>確認離台</button>}
                </td>
              )}
            </tr>
          );
        })}
        {items.length === 0 && <tr><td colSpan={columns.length + (canEditPage ? 1 : 0)} className="muted">沒有資料</td></tr>}
      </tbody>
    </table></div>
  );
}

function PlacementFormModal({ initial, workers, onCancel, onSave }) {
  const [form, setForm] = useState(initial);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? '編輯安置紀錄' : '新增安置紀錄'}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            <label>
              工人編號
              <select required value={form.workerId || ''} onChange={(e) => setForm({ ...form, workerId: e.target.value })}>
                <option value="" disabled>請選擇</option>
                {workers.map((w) => <option key={w.id} value={w.id}>{workerLabel(w)}</option>)}
              </select>
            </label>
            <label>
              安置地點
              <input value={form.placementLocation || ''} onChange={(e) => setForm({ ...form, placementLocation: e.target.value })} />
            </label>
            <label>
              安置開始日期
              <input type="date" value={form.placementStartDate || ''} onChange={(e) => setForm({ ...form, placementStartDate: e.target.value })} />
            </label>
            <label>
              安置結束日期
              <input type="date" value={form.placementEndDate || ''} onChange={(e) => setForm({ ...form, placementEndDate: e.target.value })} />
            </label>
            <label>
              負責業務
              <input value={form.responsibleRep || ''} onChange={(e) => setForm({ ...form, responsibleRep: e.target.value })} />
            </label>
            <label>
              聯絡人
              <input value={form.contactPerson || ''} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            </label>
            <label>
              聯絡電話
              <input value={form.contactPhone || ''} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
            </label>
            <label>
              狀態
              <select value={form.status || '安置中'} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {PLACEMENT_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label style={{ gridColumn: 'span 2' }}>
              備註
              <input value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
          </div>
          <div className="row-actions">
            <button type="submit" className="primary">儲存</button>
            <button type="button" onClick={onCancel}>取消</button>
          </div>
        </form>
      </div>
    </div>
  );
}
