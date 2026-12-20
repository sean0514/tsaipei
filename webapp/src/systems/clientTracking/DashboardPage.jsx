import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canView } from '../../lib/permissions';
import NoAccess from '../../components/NoAccess';
import { STAGES, scopeByOwnership, totalInsured } from './shared';

// 對應舊版 Index.html 的「主管報表」頁：總覽統計、階段分布、業務績效、
// 客戶類型/地區分布。業務人員看到的資料範圍跟客戶清單一樣，只含自己
// 負責業務或負責服務的客戶。
export default function DashboardPage() {
  const { system, role, overrides, userDisplayName } = useOutletContext();
  const canViewPage = canView(system, 'dashboard', role, overrides);
  const { rows, loading } = useCollection('clientTracking_clients');
  if (!canViewPage) return <NoAccess />;

  const clients = scopeByOwnership(rows, { role, userDisplayName });
  const total = clients.length;
  const servicing = clients.filter((c) => c.stage === 'servicing').length;
  const thisMonth = new Date().toISOString().slice(0, 7);
  const newThisMonth = clients.filter((c) => (c.createdAt || '').slice(0, 7) === thisMonth).length;
  const totalInsuredAll = clients.reduce((sum, c) => sum + totalInsured(c), 0);

  const stageCounts = STAGES.map((s) => ({ ...s, count: clients.filter((c) => c.stage === s.key).length }));
  const maxStageCount = Math.max(1, ...stageCounts.map((s) => s.count));

  const ownerMap = {};
  clients.forEach((c) => {
    const o = c.owner || '未指定';
    if (!ownerMap[o]) { ownerMap[o] = { total: 0 }; STAGES.forEach((s) => { ownerMap[o][s.key] = 0; }); }
    ownerMap[o].total += 1;
    if (ownerMap[o][c.stage] !== undefined) ownerMap[o][c.stage] += 1;
  });
  const ownerRows = Object.entries(ownerMap).sort((a, b) => b[1].total - a[1].total);

  const typeMap = {};
  clients.forEach((c) => { const t = c.type || '未分類'; typeMap[t] = (typeMap[t] || 0) + 1; });
  const typeRows = Object.entries(typeMap).sort((a, b) => b[1] - a[1]);
  const maxTypeCount = Math.max(1, ...typeRows.map((r) => r[1]));

  const regionMap = {};
  clients.forEach((c) => { const r = c.region || '未填寫'; regionMap[r] = (regionMap[r] || 0) + 1; });
  const regionRows = Object.entries(regionMap).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxRegionCount = Math.max(1, ...regionRows.map((r) => r[1]));

  return (
    <div className="content">
      <div className="page-header"><div><h2>儀表板</h2><div className="page-desc">業務客戶進度追蹤整體狀況總覽</div></div></div>
      {loading ? <p className="muted">載入中…</p> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 14, marginBottom: 24 }}>
            {[['總客戶數', total], ['服務中', servicing], ['本月新增', newThisMonth], ['總投保人數', totalInsuredAll.toLocaleString('zh-Hant-TW')]].map(([label, n]) => (
              <div className="card" key={label}>
                <div style={{ fontFamily: 'var(--heading-font)', fontSize: 28, fontWeight: 700 }}>{n}</div>
                <div className="muted">{label}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>階段分布</h3>
              {stageCounts.map((s) => (
                <BarRow key={s.key} label={s.label} n={s.count} max={maxStageCount} color="var(--accent, #2F6E63)" />
              ))}
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>客戶類型分布</h3>
              {typeRows.length === 0 ? <p className="muted">尚無資料</p> : typeRows.map(([type, n]) => (
                <BarRow key={type} label={type} n={n} max={maxTypeCount} color="#C08A2E" />
              ))}
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>地區分布（前 8）</h3>
              {regionRows.length === 0 ? <p className="muted">尚無資料</p> : regionRows.map(([region, n]) => (
                <BarRow key={region} label={region} n={n} max={maxRegionCount} color="#2F6E63" />
              ))}
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>業務績效</h3>
            <div className="table-wrap"><table>
              <thead><tr><th>負責業務</th><th>客戶數</th>{STAGES.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
              <tbody>
                {ownerRows.length === 0 ? <tr><td colSpan={2 + STAGES.length} className="muted">尚無資料</td></tr> : ownerRows.map(([owner, d]) => (
                  <tr key={owner}>
                    <td>{owner}</td>
                    <td>{d.total}</td>
                    {STAGES.map((s) => <td key={s.key}>{d[s.key]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        </>
      )}
    </div>
  );
}

function BarRow({ label, n, max, color }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '88px 1fr 34px', alignItems: 'center', gap: 10, marginBottom: 9, fontSize: 13 }}>
      <div className="muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
      <div style={{ background: 'var(--border)', borderRadius: 100, height: 9, overflow: 'hidden' }}>
        <div style={{ height: '100%', borderRadius: 100, width: `${(n / max) * 100}%`, background: color }} />
      </div>
      <div style={{ textAlign: 'right', fontWeight: 600 }}>{n}</div>
    </div>
  );
}
