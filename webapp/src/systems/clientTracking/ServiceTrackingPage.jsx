import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ClientOverviewDrawer from './ClientOverviewDrawer';
import { SERVICE_SUB_STAGES, scopeByOwnership, avatarColor, avatarInitial } from './shared';

export default function ServiceTrackingPage() {
  const { system, role, overrides, userDisplayName } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'serviceTracking', role, overrides);
  const { rows, loading, update } = useCollection('clientTracking_clients');
  const [groupBy, setGroupBy] = useState('none');
  const [openId, setOpenId] = useState(null);

  const servicing = scopeByOwnership(rows, { role, userDisplayName }).filter((c) => c.stage === 'servicing');
  const open = rows.find((c) => c.id === openId) || null;

  function columnItems(stageKey) {
    const inStage = servicing.filter((c) => (c.serviceSubStage || 'initial') === stageKey);
    if (groupBy === 'none') return [{ label: null, items: inStage }];
    const field = groupBy === 'owner' ? 'owner' : 'region';
    const groups = {};
    inStage.forEach((c) => { const k = c[field] || '未指定'; (groups[k] = groups[k] || []).push(c); });
    return Object.keys(groups).sort().map((k) => ({ label: `${k}（${groups[k].length}）`, items: groups[k] }));
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>服務追蹤</h2>
          <div className="page-desc">依服務子階段檢視服務中客戶，點客戶卡片可查看概況並更新服務資訊</div>
        </div>
        <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
          <option value="none">不分組</option>
          <option value="owner">依負責業務分組</option>
          <option value="region">依地區分組</option>
        </select>
      </div>

      {loading ? <p className="muted">載入中…</p> : servicing.length === 0 ? (
        <div className="card"><p className="muted" style={{ marginTop: 0 }}>目前沒有服務中的客戶，客戶階段設為「服務中」後會自動出現在這裡。</p></div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 14, alignItems: 'start' }}>
          {SERVICE_SUB_STAGES.map((s) => (
            <div className="card" key={s.key} style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontWeight: 600 }}>
                <span>{s.label}</span>
                <span className="muted">{servicing.filter((c) => (c.serviceSubStage || 'initial') === s.key).length}</span>
              </div>
              {columnItems(s.key).map((group, gi) => (
                <div key={gi}>
                  {group.label && <div className="muted" style={{ fontSize: 11.5, fontWeight: 600, margin: '10px 0 6px' }}>{group.label}</div>}
                  {group.items.length === 0 && !group.label ? <div className="muted" style={{ fontSize: 12 }}>暫無客戶</div> : group.items.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => setOpenId(c.id)}
                      style={{
                        background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 6,
                        padding: '10px 12px', marginBottom: 8, cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                        <div style={{
                          width: 24, height: 24, borderRadius: 6, background: avatarColor(c.company), color: '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, flexShrink: 0,
                        }}>{avatarInitial(c.company)}</div>
                        {c.company || '（未命名）'}
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 4, paddingLeft: 32 }}>
                        {groupBy === 'owner' ? (c.region || '—') : groupBy === 'region' ? (c.owner || '—') : `${c.owner || '—'} · ${c.region || '—'}`}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {open && (
        <ClientOverviewDrawer
          client={open}
          canEdit={canEditPage && (role !== '業務人員' || open.owner === userDisplayName || open.servicer === userDisplayName)}
          onUpdate={(patch) => update(open.id, patch)}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}
