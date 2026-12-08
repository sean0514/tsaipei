import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { t } from '../../lib/i18n';
import { workerEmployerIds, isHired, matchStatusOf, canSeeDocNumber } from './constants';

const UNSET_AGENCY = '__unset_agency__';

export default function EmployerSummaryPage() {
  const { role, lang } = useOutletContext();
  const { rows: employers, loading } = useCollection('laborAgency_employers');
  const { rows: workers } = useCollection('laborAgency_workers');
  const [showClosed, setShowClosed] = useState(false);
  const [query, setQuery] = useState('');

  const list = (showClosed ? employers : employers.filter((e) => !e.closed))
    .filter((e) => !query.trim() || (e.name || '').includes(query.trim()) || (e.docNumber || '').includes(query.trim()));

  function employerWorkers(employerId) {
    return workers.filter((w) => workerEmployerIds(w).includes(employerId));
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>{t('招募函文彙總', lang)}</h2>
          <div className="page-desc">{t('依每一張招募函文（雇主需求單）分類，列出配對的工人與需求/錄取/剩餘人數', lang)}</div>
        </div>
      </div>
      <div className="row-actions" style={{ marginBottom: 16 }}>
        <input placeholder={t('搜尋雇主名稱或函文號', lang)} value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 1, maxWidth: 320 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          {t('顯示已結案', lang)}
        </label>
      </div>
      {loading ? <p className="muted">{t('載入中…', lang)}</p> : (
        list.length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>{t('沒有符合的招募函文。', lang)}</p></div>
        ) : (
          [...new Set(list.map((e) => e.agencyName).filter(Boolean)), UNSET_AGENCY].map((agencyName) => {
            const group = list.filter((e) => (e.agencyName || UNSET_AGENCY) === agencyName);
            if (group.length === 0) return null;
            return (
              <div key={agencyName} style={{ marginBottom: 24 }}>
                <h3 style={{ marginBottom: 10 }}>
                  {agencyName === UNSET_AGENCY ? t('未填仲介名稱', lang) : agencyName}
                  <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>（{group.length}）</span>
                </h3>
                {group.map((e) => {
                  const matched = employerWorkers(e.id);
                  const demand = +e.demand || 0;
                  const hired = matched.filter((w) => isHired(w, e.id)).length;
                  const remaining = demand - hired;
                  return (
                    <div className="card" key={e.id} style={{ marginBottom: 12 }}>
                      <h3 style={{ marginTop: 0 }}>
                        {e.name}
                        {e.closed && <span className="tag tag-grey" style={{ marginLeft: 8 }}>{t('已結案', lang)}</span>}
                      </h3>
                      {canSeeDocNumber(role) && e.docNumber && <div className="muted" style={{ fontSize: 13 }}>{t('核准文號：', lang)}{e.docNumber}</div>}
                      <div style={{ margin: '10px 0' }}>
                        {t('需求', lang)} <b>{demand}</b> / {t('錄取', lang)} <b>{hired}</b> / {t('剩餘', lang)} <b>{Math.max(0, remaining)}</b>{' '}
                        {remaining > 0 ? <span className="tag tag-amber">{t('缺', lang)} {remaining} {t('人', lang)}</span> : <span className="tag tag-green">{t('已滿額', lang)}</span>}
                      </div>
                      {matched.length === 0 ? (
                        <p className="muted" style={{ fontSize: 13, margin: 0 }}>{t('還沒有配對的工人。', lang)}</p>
                      ) : (
                        <div className="table-wrap"><table>
                          <thead>
                            <tr>
                              <th>{t('姓名', lang)}</th>
                              <th>{t('越文姓名', lang)}</th>
                              <th>{t('性別', lang)}</th>
                              <th>{t('省份', lang)}</th>
                              <th>{t('配對狀態', lang)}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {matched.map((w) => {
                              const status = matchStatusOf(w, e.id);
                              const cls = status === '錄取' ? 'tag-green' : status === '面試' ? 'tag-amber' : 'tag-grey';
                              return (
                                <tr key={w.id}>
                                  <td style={{ fontWeight: 600 }}>{w.name || '—'}</td>
                                  <td>{w.vietnameseName || '—'}</td>
                                  <td>{t(w.gender, lang) || '—'}</td>
                                  <td>{w.province || '—'}</td>
                                  <td><span className={`tag ${cls}`}>{t(status, lang)}</span></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table></div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })
        )
      )}
    </div>
  );
}
