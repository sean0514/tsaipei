import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';

const FIELDS = [
  { key: 'date', label: '會議日期', type: 'date', required: true },
  { key: 'topic', label: '會議主題' },
  { key: 'attendees', label: '參與人員' },
  { key: 'content', label: '會議內容', required: true },
  { key: 'followUp', label: '待辦事項／後續追蹤' },
];

const CSV_FIELDS = [{ key: 'id', label: 'ID' }, ...FIELDS, { key: 'createdBy', label: '記錄人' }];

// 對應舊版 Code.gs 的 Meetings 分頁：任何已登入的使用者（系統管理員/主管/
// 業務人員）都可以新增、編輯、刪除，不像客戶資料有負責人限制。
export default function MeetingsPage() {
  const { system, role, overrides, userDisplayName } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'meetings', role, overrides);
  const { rows, loading, add, update, remove } = useCollection('clientTracking_meetings', { order: ['date', 'desc'] });
  const [editing, setEditing] = useState(null);
  const { handleExport, handleImport } = useCsvOverwrite('clientTracking_meetings', CSV_FIELDS, { entityLabel: '會議紀錄', requiredKeys: ['date', 'content'], canEdit: canEditPage });

  async function handleSave(data) {
    if (data.id) {
      const { id, ...rest } = data;
      await update(id, rest);
    } else {
      await add({ ...data, createdBy: userDisplayName, createdAt: new Date().toISOString().slice(0, 10) });
    }
    setEditing(null);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>會議紀錄</h2>
          <div className="page-desc">內部每週業務進度會議紀錄{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          {canEditPage && <button className="primary" onClick={() => setEditing({})}>+ 新增會議紀錄</button>}
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯；上傳後會完全取代目前所有會議紀錄，請先下載備份再匯入。</p>}
      {loading ? <p className="muted">載入中…</p> : rows.length === 0 ? (
        <div className="card"><p className="muted" style={{ marginTop: 0 }}>還沒有會議紀錄{canEditPage && '，點右上角「新增會議紀錄」建立第一筆'}。</p></div>
      ) : rows.map((m) => (
        <div className="card" key={m.id} style={{ marginBottom: 14 }}>
          <div className="page-header" style={{ marginBottom: 8 }}>
            <div>
              <h3 style={{ margin: 0 }}>{m.topic || '（未命名主題）'}</h3>
              <div className="page-desc">{m.date}{m.attendees && ` · 參與人員：${m.attendees}`}{m.createdBy && ` · 記錄人：${m.createdBy}`}</div>
            </div>
            {canEditPage && (
              <div className="row-actions">
                <button onClick={() => setEditing(m)}>編輯</button>
                <button className="danger" onClick={() => remove(m.id)}>刪除</button>
              </div>
            )}
          </div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
          {m.followUp && <div className="progress-row" style={{ marginTop: 10 }}><strong>待辦：</strong>{m.followUp}</div>}
        </div>
      ))}
      {editing && <MeetingFormModal initial={editing} onCancel={() => setEditing(null)} onSave={handleSave} />}
    </div>
  );
}

function MeetingFormModal({ initial, onCancel, onSave }) {
  const [form, setForm] = useState({ date: new Date().toISOString().slice(0, 10), ...initial });
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? '編輯會議紀錄' : '新增會議紀錄'}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <label key={f.key} style={['content', 'followUp'].includes(f.key) ? { gridColumn: 'span 2' } : undefined}>
                {f.label}
                {['content', 'followUp'].includes(f.key) ? (
                  <textarea required={f.required} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                ) : (
                  <input type={f.type || 'text'} required={f.required} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                )}
              </label>
            ))}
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
