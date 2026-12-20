import { useState } from 'react';
import Tag from '../../components/Tag';
import {
  STAGES, STAGE_TAG, SERVICE_SUB_STAGES, stageMap, totalInsured, totalServed, avatarColor, avatarInitial,
} from './shared';

// 對應舊版 Index.html 的「概況」側欄：從服務追蹤看板或服務紀錄頁點客戶卡片
// 打開，可直接調整服務子階段、服務期間、已服務人數，以及新增服務紀錄，
// 不需要開完整的客戶編輯視窗。
export default function ClientOverviewDrawer({ client: c, canEdit, onUpdate, onClose }) {
  const [newEventDate, setNewEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [newEventContent, setNewEventContent] = useState('');
  const st = stageMap[c.stage] || STAGES[0];
  const checkedDocs = (c.qualificationDocs || []).filter((d) => d.checked);

  function patch(p) { onUpdate({ ...p, updatedAt: new Date().toISOString().slice(0, 10) }); }

  function addEvent() {
    if (!newEventContent.trim()) { alert('請輸入服務內容'); return; }
    patch({ serviceEvents: [...(c.serviceEvents || []), { date: newEventDate, content: newEventContent.trim() }] });
    setNewEventContent('');
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="page-header" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10, background: avatarColor(c.company), color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700,
            }}>{avatarInitial(c.company)}</div>
            <div>
              <h3 style={{ margin: 0 }}>{c.company || '（未命名）'}</h3>
              <Tag value={st.label} map={STAGE_TAG} />
            </div>
          </div>
          <button onClick={onClose}>關閉</button>
        </div>

        <h4>基本資料</h4>
        <div className="form-grid">
          <div><div className="muted" style={{ fontSize: 12 }}>負責公司</div><div>{c.managingCompany || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>代工公司</div><div>{c.subcontractCompany || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>負責業務</div><div>{c.owner || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>負責服務</div><div>{c.servicer || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>窗口聯繫人</div><div>{c.contactPerson || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>聯絡方式</div><div>{c.phone || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>地區</div><div>{c.region || '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>類型</div><div>{c.type || '—'}</div></div>
        </div>

        <h4>投保 / 服務子階段</h4>
        <div className="form-grid">
          <div><div className="muted" style={{ fontSize: 12 }}>總投保人數</div><div>{totalInsured(c)}</div></div>
          <label>
            服務子階段
            <select value={c.serviceSubStage || 'initial'} disabled={!canEdit} onChange={(e) => patch({ serviceSubStage: e.target.value })}>
              {SERVICE_SUB_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          <label>開始服務日期<input type="date" disabled={!canEdit} value={c.serviceStartDate || ''} onChange={(e) => patch({ serviceStartDate: e.target.value })} /></label>
          <label>終止服務日期<input type="date" disabled={!canEdit} value={c.serviceEndDate || ''} onChange={(e) => patch({ serviceEndDate: e.target.value })} /></label>
        </div>

        <h4>已服務人數 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {totalServed(c)} 人</span></h4>
        <div className="form-grid">
          <label>本國人數<input type="number" min="0" disabled={!canEdit} value={c.servedLocalCount || ''} onChange={(e) => patch({ servedLocalCount: e.target.value })} /></label>
          <label>藍領人數<input type="number" min="0" disabled={!canEdit} value={c.servedBlueCollarCount || ''} onChange={(e) => patch({ servedBlueCollarCount: e.target.value })} /></label>
          <label>外籍學生人數<input type="number" min="0" disabled={!canEdit} value={c.servedForeignStudentCount || ''} onChange={(e) => patch({ servedForeignStudentCount: e.target.value })} /></label>
          <label>專業白領人數<input type="number" min="0" disabled={!canEdit} value={c.servedWhiteCollarCount || ''} onChange={(e) => patch({ servedWhiteCollarCount: e.target.value })} /></label>
        </div>

        <h4>服務紀錄</h4>
        {(c.serviceEvents || []).length === 0 ? <p className="muted">尚無服務紀錄</p> : (
          [...(c.serviceEvents || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map((ev, i) => (
            <div className="progress-row" key={i}>
              <div className="muted" style={{ fontSize: 12 }}>{ev.date}</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{ev.content}</div>
            </div>
          ))
        )}
        {canEdit && (
          <div className="row-actions" style={{ marginTop: 10 }}>
            <input type="date" value={newEventDate} onChange={(e) => setNewEventDate(e.target.value)} style={{ flexShrink: 0 }} />
            <input placeholder="這次服務內容…" value={newEventContent} onChange={(e) => setNewEventContent(e.target.value)} style={{ flex: 1 }} />
            <button onClick={addEvent}>+ 新增</button>
          </div>
        )}

        <h4>需求資訊</h4>
        <div className="form-grid">
          <div><div className="muted" style={{ fontSize: 12 }}>需求類型</div><div>{(c.demandTypes || []).length ? c.demandTypes.join('、') : '—'}</div></div>
          <div><div className="muted" style={{ fontSize: 12 }}>是否有群組</div><div>{c.hasGroup === 'yes' ? `有${c.groupName ? `（${c.groupName}）` : ''}` : '無'}</div></div>
          <div style={{ gridColumn: 'span 2' }}><div className="muted" style={{ fontSize: 12 }}>具備文件</div><div>{checkedDocs.length ? checkedDocs.map((d) => `${d.type}${d.date ? `（${d.date}）` : ''}`).join('、') : '尚未具備'}</div></div>
        </div>
        {c.demandNotes && <div style={{ marginBottom: 12 }}><div className="muted" style={{ fontSize: 12 }}>需求說明</div><div style={{ whiteSpace: 'pre-wrap' }}>{c.demandNotes}</div></div>}
        {c.notes && (<><h4>備註</h4><div style={{ whiteSpace: 'pre-wrap' }}>{c.notes}</div></>)}
      </div>
    </div>
  );
}
