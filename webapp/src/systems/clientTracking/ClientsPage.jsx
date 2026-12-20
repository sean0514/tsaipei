import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import Tag from '../../components/Tag';
import {
  STAGES, STAGE_TAG, TYPE_OPTIONS, DEMAND_TYPES, DOCUMENT_TYPES,
  normalizeDocs, blankClient, totalInsured, scopeByOwnership, avatarColor, avatarInitial,
} from './shared';

export default function ClientsPage() {
  const { system, role, overrides, userDisplayName } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'clients', role, overrides);
  const { rows, loading, error, add, update, remove } = useCollection('clientTracking_clients');
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const [filterStage, setFilterStage] = useState('all');
  const [sortBy, setSortBy] = useState('updatedAt');
  const [sortDir, setSortDir] = useState('desc');

  const myRows = scopeByOwnership(rows, { role, userDisplayName });

  const counts = { all: myRows.length };
  STAGES.forEach((s) => { counts[s.key] = myRows.filter((c) => c.stage === s.key).length; });

  const searchQuery = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    let list = myRows.filter((c) => {
      if (filterStage !== 'all' && c.stage !== filterStage) return false;
      if (!searchQuery) return true;
      const hay = [c.company, c.managingCompany, c.contactPerson, c.owner, c.servicer, c.region, c.type, c.subcontractCompany, c.notes, c.demandNotes].join(' ').toLowerCase();
      return hay.includes(searchQuery);
    });
    list = [...list].sort((a, b) => {
      let av; let bv;
      if (sortBy === 'insuredTotal') { av = totalInsured(a); bv = totalInsured(b); } else { av = a[sortBy] || ''; bv = b[sortBy] || ''; }
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myRows, filterStage, searchQuery, sortBy, sortDir]);

  function setSort(col) {
    if (sortBy === col) setSortDir(sortDir === 'asc' ? 'desc' : 'asc'); else { setSortBy(col); setSortDir('asc'); }
  }
  function sortArrow(col) { return sortBy === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''; }

  async function handleSave(data) {
    const payload = { ...data, updatedAt: new Date().toISOString().slice(0, 10) };
    if (data.id) {
      const { id, ...rest } = payload;
      await update(id, rest);
    } else {
      await add({ ...payload, createdAt: payload.updatedAt });
    }
    setEditing(null);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>客戶清單</h2>
          <div className="page-desc">客戶階段追蹤：名單開發/接洽中/已拜訪/服務中/終止服務{!canEditPage && '（唯讀）'}</div>
        </div>
        {canEditPage && <button className="primary" onClick={() => setEditing({ ...blankClient(), ...(role === '業務人員' && userDisplayName ? { owner: userDisplayName } : {}) })}>+ 新增客戶</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginBottom: 16 }}>
        <StatTile label="全部" n={counts.all} active={filterStage === 'all'} onClick={() => setFilterStage('all')} />
        {STAGES.map((s) => (
          <StatTile key={s.key} label={s.label} n={counts[s.key]} active={filterStage === s.key} onClick={() => setFilterStage(s.key)} />
        ))}
      </div>

      <div className="row-actions" style={{ marginBottom: 16 }}>
        <input placeholder="搜尋公司、窗口、負責業務、地區、備註…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        <select value={filterStage} onChange={(e) => setFilterStage(e.target.value)}>
          <option value="all">所有階段</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>

      {error ? (
        <p className="muted">讀取失敗，可能是這個帳號還沒有「客戶清單」的檢視權限，請聯絡系統管理員確認。（錯誤訊息：{error.message}）</p>
      ) : loading ? <p className="muted">載入中…</p> : (
        <div className="table-wrap sticky-header"><table>
          <thead>
            <tr>
              <th onClick={() => setSort('company')} style={{ cursor: 'pointer' }}>公司名稱 / 窗口{sortArrow('company')}</th>
              <th onClick={() => setSort('type')} style={{ cursor: 'pointer' }}>類型{sortArrow('type')}</th>
              <th onClick={() => setSort('region')} style={{ cursor: 'pointer' }}>地區{sortArrow('region')}</th>
              <th onClick={() => setSort('stage')} style={{ cursor: 'pointer' }}>階段{sortArrow('stage')}</th>
              <th>負責業務</th>
              <th onClick={() => setSort('insuredTotal')} style={{ cursor: 'pointer' }}>總投保人數{sortArrow('insuredTotal')}</th>
              <th onClick={() => setSort('updatedAt')} style={{ cursor: 'pointer' }}>最後更新{sortArrow('updatedAt')}</th>
              {canEditPage && <th></th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const canEditRow = canEditPage && (role !== '業務人員' || c.owner === userDisplayName || c.servicer === userDisplayName);
              return (
                <tr key={c.id} onClick={() => canEditRow && setEditing(c)} style={{ cursor: canEditRow ? 'pointer' : 'default' }}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 30, height: 30, borderRadius: 8, flexShrink: 0, background: avatarColor(c.company),
                        color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12,
                      }}>{avatarInitial(c.company)}</div>
                      <div>
                        <div>{c.company || '（未命名）'}</div>
                        {c.contactPerson && <div className="muted" style={{ fontSize: 12 }}>{c.contactPerson}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{c.type || '—'}</td>
                  <td>{c.region || '—'}</td>
                  <td><Tag value={STAGES.find((s) => s.key === c.stage)?.label} map={STAGE_TAG} /></td>
                  <td>{c.owner || '—'}</td>
                  <td>{totalInsured(c) ? `${totalInsured(c).toLocaleString('zh-Hant-TW')} 人` : '—'}</td>
                  <td>{c.updatedAt || '—'}</td>
                  {canEditPage && (
                    <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                      {canEditRow && <button onClick={() => setEditing(c)}>編輯</button>}
                    </td>
                  )}
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={8} className="muted">{myRows.length === 0 ? '還沒有客戶資料' : '沒有符合的結果'}</td></tr>}
          </tbody>
        </table></div>
      )}

      {editing && (
        <ClientFormModal
          initial={editing}
          role={role}
          onCancel={() => setEditing(null)}
          onSave={handleSave}
          onDelete={editing.id ? async () => { await remove(editing.id); setEditing(null); } : null}
        />
      )}
    </div>
  );
}

function StatTile({ label, n, active, onClick }) {
  return (
    <div className="card" onClick={onClick} style={{ cursor: 'pointer', padding: '12px 14px', borderColor: active ? 'var(--accent, #1B2A38)' : undefined }}>
      <div style={{ fontFamily: 'var(--heading-font)', fontSize: 20, fontWeight: 700 }}>{n}</div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{label}</div>
    </div>
  );
}

function ClientFormModal({ initial, role, onCancel, onSave, onDelete }) {
  const [form, setForm] = useState({ ...blankClient(), ...initial, qualificationDocs: normalizeDocs(initial.qualificationDocs) });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  function toggleDemandType(t) {
    const next = form.demandTypes.includes(t) ? form.demandTypes.filter((x) => x !== t) : [...form.demandTypes, t];
    set({ demandTypes: next });
  }
  function setDoc(type, patch) {
    set({ qualificationDocs: form.qualificationDocs.map((d) => (d.type === type ? { ...d, ...patch } : d)) });
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? '編輯客戶' : '新增客戶'}</h3>
        <form onSubmit={(e) => { e.preventDefault(); if (!form.company.trim()) { alert('請輸入公司名稱'); return; } onSave(form); }}>
          <h4>基本資料</h4>
          <div className="form-grid">
            <label style={{ gridColumn: 'span 2' }}>公司名稱<input required value={form.company} onChange={(e) => set({ company: e.target.value })} placeholder="例：大同貿易股份有限公司" /></label>
            <label>負責公司<input value={form.managingCompany} onChange={(e) => set({ managingCompany: e.target.value })} placeholder="內部承辦公司/分公司" /></label>
            <label>代工公司<input value={form.subcontractCompany} onChange={(e) => set({ subcontractCompany: e.target.value })} /></label>
            <label>負責業務<input value={form.owner} onChange={(e) => set({ owner: e.target.value })} placeholder="負責同仁姓名" /></label>
            <label>負責服務<input value={form.servicer} onChange={(e) => set({ servicer: e.target.value })} /></label>
            <label>服務助理<input value={form.serviceAssistantPerson} onChange={(e) => set({ serviceAssistantPerson: e.target.value })} /></label>
            <label>窗口聯繫人<input value={form.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} /></label>
            <label>聯絡方式<input value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="電話 / Email" /></label>
            <label>地區<input value={form.region} onChange={(e) => set({ region: e.target.value })} placeholder="例：桃園市" /></label>
            <label>
              類型
              <input list="ctTypeOptions" value={form.type} onChange={(e) => set({ type: e.target.value })} />
              <datalist id="ctTypeOptions">{TYPE_OPTIONS.map((t) => <option key={t} value={t} />)}</datalist>
            </label>
            <label>
              目前階段
              <select value={form.stage} onChange={(e) => set({ stage: e.target.value })}>
                {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          </div>
          {role === '業務人員' && <p className="split-note">提醒：請確認自己已填在「負責業務」或「負責服務」其中一欄，否則儲存後將看不到這筆客戶。</p>}

          <h4>投保人數</h4>
          <div className="form-grid">
            <label>本國人數<input type="number" min="0" value={form.insuredLocalCount} onChange={(e) => set({ insuredLocalCount: e.target.value })} /></label>
            <label>外籍人數<input type="number" min="0" value={form.insuredForeignCount} onChange={(e) => set({ insuredForeignCount: e.target.value })} /></label>
            <label>現有移工人數<input type="number" min="0" value={form.insuredMigrantCount} onChange={(e) => set({ insuredMigrantCount: e.target.value })} /></label>
            <label>總投保人數<input readOnly value={totalInsured(form)} /></label>
          </div>

          <h4>需求資訊</h4>
          <label>需求類型</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', margin: '6px 0 12px' }}>
            {DEMAND_TYPES.map((t) => (
              <label key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                <input type="checkbox" checked={form.demandTypes.includes(t)} onChange={() => toggleDemandType(t)} />{t}
              </label>
            ))}
          </div>
          <div className="form-grid">
            <label>
              是否有群組
              <select value={form.hasGroup} onChange={(e) => set({ hasGroup: e.target.value })}>
                <option value="no">無</option>
                <option value="yes">有</option>
              </select>
            </label>
            {form.hasGroup === 'yes' && <label>群組名稱<input value={form.groupName} onChange={(e) => set({ groupName: e.target.value })} /></label>}
          </div>
          <label>客戶具備文件</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '6px 0 12px' }}>
            {DOCUMENT_TYPES.map((t) => {
              const d = form.qualificationDocs.find((x) => x.type === t) || { checked: false, date: '' };
              return (
                <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400, minWidth: 120 }}>
                    <input type="checkbox" checked={d.checked} onChange={(e) => setDoc(t, { checked: e.target.checked })} />{t}
                  </label>
                  <input type="date" value={d.date} onChange={(e) => setDoc(t, { date: e.target.value })} />
                </div>
              );
            })}
          </div>
          <label>需求說明<textarea value={form.demandNotes} onChange={(e) => set({ demandNotes: e.target.value })} /></label>

          <h4>備註</h4>
          <label><textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></label>

          <div className="row-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="primary">儲存</button>
            <button type="button" onClick={onCancel}>取消</button>
            {onDelete && <button type="button" className="danger" onClick={() => { if (window.confirm('確定要刪除這筆客戶資料嗎？此動作無法復原。')) onDelete(); }} style={{ marginLeft: 'auto' }}>刪除</button>}
          </div>
        </form>
      </div>
    </div>
  );
}
