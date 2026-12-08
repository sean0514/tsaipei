import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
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
  { amountKey: 'salesBonusAmount', dateKey: 'salesBonusDate', label: '業務獎金' },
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
  { key: 'salesBonusAmount', label: '業務獎金' },
  { key: 'salesBonusDate', label: '業務獎金領取時間' },
  { key: 'notes', label: '備註' },
];

// CSV 只帶得動實際存在文件裡的欄位，不包含 workerNo/workerName/employerName
// 這些查表才算出來的顯示用欄位（保留「人員ID」「雇主ID」才能正確對應匯入）。
const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'workerId', label: '人員ID' }, { key: 'employerId', label: '雇主ID' },
  ...FEE_ITEMS.flatMap((f) => [{ key: f.amountKey, label: `${f.label}金額`, type: 'number' }, { key: f.dateKey, label: `${f.label}收取時間`, type: 'date' }]),
  { key: 'notes', label: '備註' }, { key: 'confirmedClosed', label: '已結案' },
];

// 這筆請款紀錄是不是還沒被人碰過——只有這種紀錄，來源（錄取名單/已入台
// 名單）被刪掉時，或跟同一個工人的其他紀錄重複時，才會自動被清掉。
// 不能用「雇主/金額/收取時間是不是空白」來判斷：雇主ID本來就可能是系統
// 自動從媒合紀錄查出來帶進去的，不是人填的證據，拿它當「有資料」的依據
// 會導致自動帶入的紀錄永遠被誤判成「已經有人填過」而清不掉。
// autoCreated 明確標記這件事：ensureBillingRecord 建立時設成 true，使用者
// 在這個頁面編輯/按過任何按鈕之後改成 false。沒有 autoCreated 欄位的是
// 這個功能上線前的舊資料，退回用欄位內容判斷（但一樣不看 employerId）。
function isEligibleForAutoCleanup(r) {
  if (r.autoCreated === false) return false;
  if (r.autoCreated === true) return true;
  if (r.notes) return false;
  return FEE_ITEMS.every((f) => !r[f.amountKey] && !r[f.dateKey]);
}

export default function MonthlyBillingPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'monthlyBilling', role, overrides);
  const canViewPage = computeCanView(system, 'monthlyBilling', role, overrides);
  // 指定排序：沒有 orderBy 時，Firestore 的 onSnapshot 不保證每次送回來的
  // 文件順序一致（即使資料內容沒變），畫面上同一批資料就可能自己重新排序，
  // 看起來像整頁跳動——固定依 workerId 排序，順序就不會再無緣無故改變。
  const { rows, loading: rowsLoading, add, update, remove } = useCollection('yujian_placementBilling', { order: ['workerId', 'asc'] });
  const { rows: workers, loading: workersLoading } = useCollection('yujian_workers');
  const { rows: employers, loading: employersLoading } = useCollection('yujian_employers');
  const { rows: applicationProgress, loading: progressLoading } = useCollection('yujian_applicationProgress');
  const { rows: matches, loading: matchesLoading } = useCollection('yujian_matches');
  // 等所有相關資料都載入完成才畫表格——工人/雇主資料如果還沒回來，國籍/
  // 雇主名稱會先顯示「未指定國籍」「(未設定)」，等資料到了才整組重新分類，
  // 畫面上看起來就像整頁跳動一次；統一等齊了再畫，只會看到一次讀取中。
  const loading = rowsLoading || workersLoading || employersLoading || progressLoading || matchesLoading;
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

  // 原本這段「自動帶入/自動清除/去重搬移」是一個會隨申辦進度追蹤/媒合
  // 紀錄變動自動重跑的 useEffect，即使內部已經改成算好才一次 writeBatch
  // 送出、不再自己寫自己的資料互相競爭，畫面還是會閃爍/重排——使用者很
  // 可能同時開好幾個分頁在看這個頁面，每個分頁都各自背景執行這個自動
  // 同步，分頁之間彼此沒有協調，還是會連續觸發 Firestore 快照更新。
  // 乾脆整段拿掉「自動」這件事：不要有任何背景 effect 會自己觸發寫入，
  // 新名單改成需要手動按「同步最新名單」才會抓進來，頁面載入後不會再有
  // 任何背景寫入邏輯，自然不會無緣無故跳動。
  async function handleSyncList() {
    const progressEntries = applicationProgress
      .filter((r) => r.workerId)
      .map((r) => [r.workerId, matches.find((m) => m.id === r.matchId)?.employerId || '']);
    const desired = new Map(progressEntries);

    const byWorker = new Map();
    rows.forEach((r) => {
      if (!r.workerId) return;
      if (!byWorker.has(r.workerId)) byWorker.set(r.workerId, []);
      byWorker.get(r.workerId).push(r);
    });

    const writes = [];
    desired.forEach((employerId, workerId) => {
      const list = byWorker.get(workerId) || [];
      const keep = list.find((r) => !isEligibleForAutoCleanup(r)) || list[0] || null;
      if (!keep) {
        writes.push({ ref: doc(db, 'yujian_placementBilling', workerId), data: { workerId, employerId: employerId || '', autoCreated: true } });
      } else if (keep.id !== workerId) {
        const { id: _id, ...data } = keep;
        writes.push({ ref: doc(db, 'yujian_placementBilling', workerId), data });
      }
      list.forEach((r) => { if (r.id !== workerId) writes.push({ ref: doc(db, 'yujian_placementBilling', r.id), data: null }); });
    });
    byWorker.forEach((list, workerId) => {
      if (desired.has(workerId)) return;
      list.forEach((r) => {
        if (!r.confirmedClosed && isEligibleForAutoCleanup(r)) writes.push({ ref: doc(db, 'yujian_placementBilling', r.id), data: null });
      });
    });

    if (writes.length === 0) {
      alert('目前清單已經是最新的，沒有需要同步的項目。');
      return;
    }
    for (let i = 0; i < writes.length; i += 450) {
      const batch = writeBatch(db);
      writes.slice(i, i + 450).forEach((w) => { if (w.data) batch.set(w.ref, w.data); else batch.delete(w.ref); });
      await batch.commit();
    }
    alert(`已同步完成，共更新 ${writes.length} 筆。`);
  }

  // 一鍵清空重建：先把目前 yujian_placementBilling 整個 collection 清空，
  // 再依「申辦進度追蹤」目前的工人名單，用固定 ID（workerId）重新建立一份
  // 乾淨、保證沒有重複的清單。前面幾輪自動帶入/清理的修正如果還是沒辦法
  // 讓既有資料收斂（例如資料已經卡在某種這裡沒設想到的重複狀態），直接
  // 整個重來一次是最可靠的做法——這個動作無法復原，已經填過的金額/收取
  // 時間/備註都會一起被清掉，所以要先跳出確認。
  async function handleResetAll() {
    if (!window.confirm('這會清空「請款紀錄」目前所有資料（包含已經填過的金額/收取時間/備註），改成依「申辦進度追蹤」重新建立一份全新、乾淨的清單。此動作無法復原，確定要繼續嗎？')) return;
    const snap = await getDocs(collection(db, 'yujian_placementBilling'));
    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    const progressEntries = applicationProgress
      .filter((r) => r.workerId)
      .map((r) => [r.workerId, matches.find((m) => m.id === r.matchId)?.employerId || '']);
    const uniqueWorkers = new Map(progressEntries);
    for (const [workerId, employerId] of uniqueWorkers) {
      await setDoc(doc(db, 'yujian_placementBilling', workerId), { workerId, employerId, autoCreated: true });
    }
    alert(`已清空並重新建立，共 ${uniqueWorkers.size} 筆。`);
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
      await update(id, { ...rest, autoCreated: false });
    } else {
      await add({ ...data, autoCreated: false });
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
          {canEditPage && <button onClick={handleSyncList}>同步最新名單</button>}
          {canEditPage && <button className="danger" onClick={handleResetAll}>清空重建</button>}
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">名單不會自動更新，請改用「同步最新名單」按鈕：依「申辦進度追蹤」目前的工人名單補上缺的紀錄、清掉多餘的重複紀錄，已經填過的金額/收取時間/備註不會被動到。「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「人員ID」「雇主ID」欄位）；上傳後會完全取代目前所有請款紀錄，請先下載備份再匯入。「清空重建」會把目前所有紀錄（含已填的金額/收取時間/備註）整個清空，改依「申辦進度追蹤」重新建立一份全新、保證沒有重複的清單，無法復原，請先下載備份再使用。</p>}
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
                              <td key={c.key}>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                                  <span>{r[c.key] || '未收取'}</span>
                                  {canEditPage && (
                                    r[c.key]
                                      ? <button onClick={() => update(r.id, { [c.key]: '', autoCreated: false })}>清除</button>
                                      : <button onClick={() => update(r.id, { [c.key]: new Date().toISOString().slice(0, 10), autoCreated: false })}>確認收取</button>
                                  )}
                                </div>
                              </td>
                            );
                          }
                          return <td key={c.key}>{r[c.key] || '—'}</td>;
                        })}
                        {canEditPage && (
                          <td className="row-actions">
                            <button onClick={() => setEditing(r)}>編輯</button>
                            <button className="danger" onClick={() => remove(r.id)}>刪除</button>
                            <button onClick={() => update(r.id, { confirmedClosed: true, autoCreated: false })}>結案</button>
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
