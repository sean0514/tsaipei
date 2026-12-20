import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ClientOverviewDrawer from './ClientOverviewDrawer';
import { scopeByOwnership, avatarColor, avatarInitial } from './shared';

// 對應舊版 Index.html 的「服務紀錄」頁：依客戶彙整服務事件，可快速新增一筆
// 服務紀錄而不用打開完整客戶編輯視窗。
export default function ServiceRecordsPage() {
  const { system, role, overrides, userDisplayName } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'serviceRecords', role, overrides);
  const { rows, loading, update } = useCollection('clientTracking_clients');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);

  const myRows = scopeByOwnership(rows, { role, userDisplayName });
  const groups = myRows
    .filter((c) => (c.serviceEvents || []).length > 0)
    .map((c) => ({ client: c, events: [...c.serviceEvents].sort((a, b) => (b.date || '').localeCompare(a.date || '')) }))
    .sort((a, b) => (b.events[0]?.date || '').localeCompare(a.events[0]?.date || ''));

  const open = rows.find((c) => c.id === openId) || null;

  async function handleAdd({ clientId, date, content }) {
    const c = myRows.find((x) => x.id === clientId);
    if (!c) return;
    await update(clientId, { serviceEvents: [...(c.serviceEvents || []), { date, content }], updatedAt: new Date().toISOString().slice(0, 10) });
    setAdding(false);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>服務紀錄</h2>
          <div className="page-desc">依客戶彙整服務紀錄，點客戶名稱可查看概況</div>
        </div>
        {canEditPage && <button className="primary" onClick={() => setAdding(true)}>+ 新增服務紀錄</button>}
      </div>

      {loading ? <p className="muted">載入中…</p> : groups.length === 0 ? (
        <div className="card"><p className="muted" style={{ marginTop: 0 }}>還沒有服務紀錄{canEditPage && '，點右上角「新增服務紀錄」建立第一筆'}。</p></div>
      ) : groups.map(({ client: c, events }) => (
        <div className="card" key={c.id} style={{ marginBottom: 14, cursor: 'pointer' }} onClick={() => setOpenId(c.id)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{
              width: 28, height: 28, borderRadius: 7, background: avatarColor(c.company), color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0,
            }}>{avatarInitial(c.company)}</div>
            <h3 style={{ margin: 0 }}>{c.company || '（未命名）'}</h3>
          </div>
          {events.map((ev, i) => (
            <div className="progress-row" key={i}>
              <div className="muted" style={{ fontSize: 12 }}>{ev.date}</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{ev.content}</div>
            </div>
          ))}
        </div>
      ))}

      {open && (
        <ClientOverviewDrawer
          client={open}
          canEdit={canEditPage && (role !== '業務人員' || open.owner === userDisplayName || open.servicer === userDisplayName)}
          onUpdate={(patch) => update(open.id, patch)}
          onClose={() => setOpenId(null)}
        />
      )}
      {adding && <AddRecordModal clients={myRows} onCancel={() => setAdding(false)} onSave={handleAdd} />}
    </div>
  );
}

function AddRecordModal({ clients, onCancel, onSave }) {
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [content, setContent] = useState('');
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>新增服務紀錄</h3>
        <form onSubmit={(e) => { e.preventDefault(); if (!clientId) { alert('請選擇客戶'); return; } if (!content.trim()) { alert('請輸入服務內容'); return; } onSave({ clientId, date, content: content.trim() }); }}>
          <div className="form-grid">
            <label>
              客戶
              <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                {clients.length === 0 && <option value="">（沒有可選擇的客戶）</option>}
                {clients.map((c) => <option key={c.id} value={c.id}>{c.company || '（未命名）'}</option>)}
              </select>
            </label>
            <label>服務日期<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
            <label style={{ gridColumn: 'span 2' }}>服務內容<textarea value={content} onChange={(e) => setContent(e.target.value)} required /></label>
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
