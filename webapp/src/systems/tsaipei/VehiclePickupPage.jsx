import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canView, canEdit as computeCanEdit } from '../../lib/permissions';
import { exportEntityCSV } from '../../lib/csv';
import { studentProjectClientPair } from '../../lib/bonus';

const TYPES = ['接機', '送機', '送工', '送宿舍'];
const AIRPORT_TYPES = ['接機', '送機'];
const BILL_TO_OPTIONS = ['實習單位', '鈞羽', '學生'];

// 請款對象選「實習單位」、車資費用大於 0 時，自動連動建立/更新一筆日常
// 支出申請（公司代墊、跟對應客戶請款，型態同 LangExamArrangementPage.jsx
// 的 syncDailyExpense 'vendor' 模式）；請款對象改選別的、或費用清空/變成
// 0，之前建立的連動紀錄要跟著刪掉，不留孤兒紀錄。
const VEHICLE_FEE_ITEM = '車資費用';

// 補跑同步是靠「這筆安排紀錄還沒有連結 id」來判斷要不要建立，但從呼叫
// addDoc 到連結 id 寫回 tsaipei_vehicleArrangements、再經由 Firestore
// 即時監聽傳回本地端的 arrangements，中間有網路來回的時間差；這段時間內
// 只要同一個 useEffect 因為其他筆安排紀錄的變動又重新執行一次，就會看到
// 同一筆安排紀錄「還沒有連結 id」而重複呼叫 syncVehicleFeeExpense，建出
// 好幾筆重複紀錄(实际发生过：好幾位學生各自被建立了 5 筆一樣的車資費用)。
// 用這個 Set 記住「正在同步中」的安排紀錄 id，同步完成前即使 effect 又
// 重新執行，也會跳過，避免同一筆安排紀錄被同時重複處理。
//
// 這個 Set 一定要連編輯視窗存檔(handleSave)那次手動呼叫也一起套用，不能
// 只套在這個 useEffect 補跑上——存檔那一刻也會呼叫 syncVehicleFeeExpense，
// 跟上面這個 useEffect 幾乎同時觸發，兩邊各自看到「還沒有連結 id」就各自
// 新增一筆，前面那次「5 筆重複」的事故就是這樣來的。用 runVehicleFeeSync
// 這個共用函式包起來，兩邊都改用它，確保同一筆安排紀錄不會同時被兩條
// 路徑各自同步一次。
const vehicleFeeSyncInFlight = new Set();

async function runVehicleFeeSync(arrangement, ctx) {
  if (vehicleFeeSyncInFlight.has(arrangement.id)) return;
  vehicleFeeSyncInFlight.add(arrangement.id);
  try {
    await syncVehicleFeeExpense(arrangement, ctx);
  } finally {
    vehicleFeeSyncInFlight.delete(arrangement.id);
  }
}

// 找出同一位學生底下、項目/用途說明都跟車資費用連動一致，但還沒有被任何
// 安排紀錄串連回來(dailyExpenseApplicationId 沒有指到它)的既有日常支出
// 申請。連結欄位如果因故不見了，用這個找回既有紀錄重新串連，避免誤判成
// 「還沒建立」又另外新增一筆重複的紀錄(跟 LangExamArrangementPage.jsx
// 的 findUnlinkedExpense 同一套做法)。
function findUnlinkedVehicleFeeExpense(dailyExpenseApplications, arrangements, studentId, purpose) {
  const linkedIds = new Set(arrangements.map((a) => a.dailyExpenseApplicationId).filter(Boolean));
  return dailyExpenseApplications.find((app) => (
    app.studentId === studentId && app.item === VEHICLE_FEE_ITEM && app.purpose === purpose && !linkedIds.has(app.id)
  ));
}

async function syncVehicleFeeExpense(arrangement, ctx) {
  const { dailyExpenseApplications = [], arrangements = [] } = ctx;
  const fee = Number(arrangement.fee) || 0;
  let chargeId = arrangement.dailyExpenseApplicationId;
  const shouldBill = fee > 0 && arrangement.billTo === '實習單位';

  if (!shouldBill) {
    if (chargeId) {
      // 已核准/已匯款的紀錄會被 Firestore 規則鎖定，刪不掉；遇到鎖定就
      // 略過，不要讓錯誤往外丟導致下面清空連結欄位的動作也沒執行到。
      try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', chargeId)); } catch { /* 已核准/已匯款，略過 */ }
      await updateDoc(doc(db, 'tsaipei_vehicleArrangements', arrangement.id), { dailyExpenseApplicationId: '' });
    }
    return;
  }

  const date = arrangement.date || new Date().toISOString().slice(0, 10);
  const billToCompany = studentProjectClientPair(arrangement.studentId, ctx)?.client || '';
  const payload = {
    studentId: arrangement.studentId,
    item: VEHICLE_FEE_ITEM,
    purpose: '車資費用（接送車輛安排頁面自動建立，跟客戶請款）',
    amount: fee,
    date,
    currency: '台幣',
    type: '支出',
    billToCompany,
    invoiceType: '供應商發票',
  };
  if (!chargeId) {
    const existing = findUnlinkedVehicleFeeExpense(dailyExpenseApplications, arrangements, arrangement.studentId, payload.purpose);
    if (existing) chargeId = existing.id;
  }
  if (chargeId) {
    // 已核准/已匯款的紀錄內容鎖定改不動，略過內容更新，但連結欄位還是要補上。
    try { await updateDoc(doc(db, 'tsaipei_dailyExpenseApplications', chargeId), payload); } catch { /* 已核准/已匯款，略過 */ }
    if (chargeId !== arrangement.dailyExpenseApplicationId) {
      await updateDoc(doc(db, 'tsaipei_vehicleArrangements', arrangement.id), { dailyExpenseApplicationId: chargeId });
    }
  } else {
    const ref = await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), { ...payload, status: '待審核' });
    await updateDoc(doc(db, 'tsaipei_vehicleArrangements', arrangement.id), { dailyExpenseApplicationId: ref.id });
  }
}

function currentMonthStr() {
  return new Date().toISOString().slice(0, 7);
}

function studentFullLabel(s) {
  if (!s) return '(已刪除)';
  if (s.chineseName && s.originalName) return `${s.chineseName}（${s.originalName}）`;
  return s.chineseName || s.originalName || '(未命名)';
}

// Ported from studentCompanyName/matchPositionLabel in apps-script/Index.html.
function studentCompanyLabel(studentId, { matches, admittedList, positions }) {
  const admitted = admittedList.find((a) => {
    const m = matches.find((mm) => mm.id === a.matchId);
    return m && m.studentId === studentId;
  });
  let m = admitted ? matches.find((mm) => mm.id === admitted.matchId) : null;
  if (!m) m = matches.find((x) => x.studentId === studentId);
  if (!m) return '未指定客戶';
  const p = positions.find((pp) => pp.id === m.positionId);
  if (!p) return '未指定客戶';
  return [p.projectCode, p.company, m.venue].filter(Boolean).join(' ') || '未指定客戶';
}

function daysBetween(dateStr, today) {
  return Math.abs((new Date(dateStr) - new Date(today)) / 86400000);
}

// 接送車輛安排：跟「預計入台/離台」一樣，掃在台簽證追蹤裡落在今天前後一個
// 月內的入境/離境紀錄，列成「待安排」清單，一鍵帶入學生/日期/建議類型
// （入境→接機、離境→送機）建立一筆安排；安排本身存在獨立的
// tsaipei_vehicleArrangements，不是寫回在台簽證追蹤，所以送工/送宿舍這種
// 沒有對應入境/離境日期的安排也可以直接「新增安排車輛」手動建立。
export default function VehiclePickupPage() {
  const { system, role, overrides } = useOutletContext();
  const canSee = canView(system, 'vehiclePickup', role, overrides);
  const canEditPage = computeCanEdit(system, 'vehiclePickup', role, overrides);
  const { rows: students } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: positions } = useCollection('tsaipei_positions');
  const { rows: visaRecords, loading: l1 } = useCollection('tsaipei_inTaiwanVisa');
  const { rows: arrangements, loading: l2, add, update, remove } = useCollection('tsaipei_vehicleArrangements', { order: ['date', 'asc'] });
  const { rows: dailyExpenseApplications } = useCollection('tsaipei_dailyExpenseApplications');
  const [reportMonth, setReportMonth] = useState(currentMonthStr());
  const [editing, setEditing] = useState(null);
  const loading = l1 || l2;

  const ctx = { matches, admittedList, positions, dailyExpenseApplications, arrangements };
  const studentById = (id) => students.find((s) => s.id === id);
  const today = new Date().toISOString().slice(0, 10);

  // 補跑：車資費用已填、請款對象選「實習單位」、但還沒有連動建立日常支出
  // 申請的紀錄(例如資料是在自動連動上線前填的，只有存檔那一刻才會觸發
  // 連動)，這裡在每次資料變動時檢查一次補建，不用使用者重新打開編輯視窗
  // 存檔一次才能補上。
  useEffect(() => {
    if (!canEditPage) return;
    arrangements.forEach((a) => {
      const fee = Number(a.fee) || 0;
      if (fee > 0 && a.billTo === '實習單位' && !a.dailyExpenseApplicationId) {
        runVehicleFeeSync(a, ctx);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrangements, canEditPage]);

  const pending = [];
  visaRecords.forEach((v) => {
    if (v.firstEntryDate && daysBetween(v.firstEntryDate, today) <= 30) pending.push({ v, date: v.firstEntryDate, label: '第一次入境', suggestedType: '接機' });
    if (v.secondEntryDate && daysBetween(v.secondEntryDate, today) <= 30) pending.push({ v, date: v.secondEntryDate, label: '第二次入境', suggestedType: '接機' });
    if (v.firstExitDate && daysBetween(v.firstExitDate, today) <= 30) pending.push({ v, date: v.firstExitDate, label: '第一次離境', suggestedType: '送機' });
    if (v.secondExitDate && daysBetween(v.secondExitDate, today) <= 30) pending.push({ v, date: v.secondExitDate, label: '第二次離境', suggestedType: '送機' });
  });
  // 從「待安排」一鍵建立安排時，順便把在台簽證追蹤裡已經填好的航空公司/
  // 航班編號/航廈/班機時間帶進來(目前只有離境紀錄的「預計入台/離台」頁面
  // 會填這幾個欄位)，不用再去那邊看一次手動抄一遍；沒有填的話就是空字串，
  // 業務還是可以在這裡直接補或改。
  // 已經依這筆入境/離境紀錄建立過安排的，不再出現在「待安排」清單。
  const arranged = (visaId, label) => arrangements.some((a) => a.visaId === visaId && a.visaLabel === label);
  const pendingList = pending.filter(({ v, label }) => !arranged(v.id, label)).sort((a, b) => a.date.localeCompare(b.date));

  const arrangedList = [...arrangements].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  function handleDownload() {
    const monthRows = arrangedList
      .filter((a) => (a.date || '').startsWith(reportMonth))
      .map((a) => ({
        studentName: studentFullLabel(studentById(a.studentId)),
        company: studentCompanyLabel(a.studentId, ctx),
        type: a.type || '',
        date: a.date || '',
        vehicleCompany: a.vehicleCompany || '',
        vehicleLocation: a.vehicleLocation || '',
        airline: a.airline || '',
        flightNumber: a.flightNumber || '',
        terminal: a.terminal || '',
        flightTime: a.flightTime || '',
        fee: a.fee || '',
        billTo: a.billTo || '',
        billedToClient: a.billedToClient ? '是' : '否',
        done: a.done ? '是' : '否',
      }));
    exportEntityCSV(
      monthRows,
      [
        { key: 'studentName', label: '學生' },
        { key: 'company', label: '客戶' },
        { key: 'type', label: '類型' },
        { key: 'date', label: '車輛接送日期' },
        { key: 'vehicleCompany', label: '車輛公司' },
        { key: 'vehicleLocation', label: '車輛接送地點' },
        { key: 'airline', label: '航空公司' },
        { key: 'flightNumber', label: '航班編號' },
        { key: 'terminal', label: '出入境航廈' },
        { key: 'flightTime', label: '班機時間' },
        { key: 'fee', label: '車資費用' },
        { key: 'billTo', label: '請款對象' },
        { key: 'billedToClient', label: '是否列入客戶請款' },
        { key: 'done', label: '已完成' },
      ],
      `接送車輛安排_${reportMonth}`
    );
  }

  async function handleSave(data) {
    try {
      const { id, ...rest } = data;
      if (!AIRPORT_TYPES.includes(rest.type)) { rest.airline = ''; rest.flightNumber = ''; rest.terminal = ''; rest.flightTime = ''; }
      let savedId = id;
      if (id) await update(id, rest);
      else savedId = (await add(rest)).id;
      await runVehicleFeeSync({ ...rest, id: savedId }, ctx);
      setEditing(null);
    } catch (err) {
      alert(`儲存失敗：${err?.message || '請稍後再試'}`);
    }
  }

  async function handleRemove(id) {
    if (!confirm('確定要刪除這筆安排嗎？')) return;
    try {
      const row = arrangements.find((a) => a.id === id);
      if (row?.dailyExpenseApplicationId) {
        await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', row.dailyExpenseApplicationId));
      }
      await remove(id);
    } catch (err) {
      alert(`刪除失敗：${err?.message || '請稍後再試'}`);
    }
  }

  async function toggleDone(a) {
    try {
      await update(a.id, { done: !a.done });
    } catch (err) {
      alert(`更新失敗：${err?.message || '請稍後再試'}`);
    }
  }

  async function toggleBilledToClient(a) {
    try {
      await update(a.id, { billedToClient: !a.billedToClient });
    } catch (err) {
      alert(`更新失敗：${err?.message || '請稍後再試'}`);
    }
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>接送車輛安排</h2>
          <div className="page-desc">「待安排」清單同步「預計入台/離台」：在台簽證追蹤裡落在今天前後一個月內的入境/離境紀錄；請款對象選「實習單位」且車資費用大於0時，會自動建立/更新一筆日常支出申請跟對應客戶請款{!canSee && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <input type="month" value={reportMonth} onChange={(e) => setReportMonth(e.target.value)} />
          <button onClick={handleDownload}>下載此月份報表</button>
          {canEditPage && <button className="primary" onClick={() => setEditing({ type: '送工', billTo: '', billedToClient: false, done: false })}>+ 新增安排車輛</button>}
        </div>
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div>
            <h3 style={{ margin: '0 0 12px' }}>待安排 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {pendingList.length} 筆</span></h3>
            <div className="card">
              <div className="table-wrap sticky-header">
                <table>
                  <thead>
                    <tr><th>學生</th><th>客戶</th><th>日期</th><th>項目</th><th>建議類型</th>{canEditPage && <th></th>}</tr>
                  </thead>
                  <tbody>
                    {pendingList.map(({ v, date, label, suggestedType }, i) => (
                      <tr key={`${v.id}-${label}-${i}`}>
                        <td>{studentFullLabel(studentById(v.studentId))}</td>
                        <td>{studentCompanyLabel(v.studentId, ctx)}</td>
                        <td>{date}</td>
                        <td>{label}</td>
                        <td>{suggestedType}</td>
                        {canEditPage && (
                          <td>
                            <button onClick={() => setEditing({
                              studentId: v.studentId, visaId: v.id, visaLabel: label,
                              type: suggestedType, date, billTo: '', billedToClient: false, done: false,
                              airline: v.airline || '', flightNumber: v.flightNumber || '',
                              terminal: v.terminal || '', flightTime: v.flightTime || '',
                            })}>新增安排</button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {pendingList.length === 0 && <tr><td colSpan={5 + (canEditPage ? 1 : 0)} className="muted">目前沒有資料。</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div>
            <h3 style={{ margin: '0 0 12px' }}>已安排 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {arrangedList.length} 筆</span></h3>
            <div className="card">
              <div className="table-wrap sticky-header">
                <table>
                  <thead>
                    <tr>
                      <th>學生</th><th>客戶</th><th>類型</th><th>車輛接送日期</th><th>車輛公司</th><th>車輛接送地點</th>
                      <th>航空公司</th><th>航班編號</th><th>出入境航廈</th><th>班機時間</th><th>車資費用</th><th>請款對象</th><th>是否列入客戶請款</th><th>已完成</th>
                      {canEditPage && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {arrangedList.map((a) => (
                      <tr key={a.id}>
                        <td>{studentFullLabel(studentById(a.studentId))}</td>
                        <td>{studentCompanyLabel(a.studentId, ctx)}</td>
                        <td>{a.type || '—'}</td>
                        <td>{a.date || '—'}</td>
                        <td>{a.vehicleCompany || '—'}</td>
                        <td>{a.vehicleLocation || '—'}</td>
                        <td>{AIRPORT_TYPES.includes(a.type) ? (a.airline || '—') : '—'}</td>
                        <td>{AIRPORT_TYPES.includes(a.type) ? (a.flightNumber || '—') : '—'}</td>
                        <td>{AIRPORT_TYPES.includes(a.type) ? (a.terminal || '—') : '—'}</td>
                        <td>{AIRPORT_TYPES.includes(a.type) ? (a.flightTime || '—') : '—'}</td>
                        <td>{a.fee || '—'}</td>
                        <td>{a.billTo || '—'}</td>
                        <td>
                          {canEditPage ? (
                            <input type="checkbox" checked={!!a.billedToClient} onChange={() => toggleBilledToClient(a)} />
                          ) : (a.billedToClient ? '是' : '否')}
                        </td>
                        <td>
                          {canEditPage ? (
                            <input type="checkbox" checked={!!a.done} onChange={() => toggleDone(a)} />
                          ) : (a.done ? '是' : '否')}
                        </td>
                        {canEditPage && (
                          <td className="row-actions">
                            <button onClick={() => setEditing(a)}>編輯</button>
                            <button onClick={() => handleRemove(a.id)}>刪除</button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {arrangedList.length === 0 && <tr><td colSpan={14 + (canEditPage ? 1 : 0)} className="muted">目前沒有資料。</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      {editing && (
        <VehicleFormModal
          initial={editing}
          students={students}
          arrangements={arrangements}
          ctx={ctx}
          onCancel={() => setEditing(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}

const VEHICLE_COMPANY_CUSTOM = '__custom__';

function VehicleFormModal({ initial, students, arrangements, ctx, onCancel, onSave }) {
  const [form, setForm] = useState(initial);
  const showAirportFields = AIRPORT_TYPES.includes(form.type);
  // 實習廠商名稱：直接連動目前選的學生，跟「已安排」列表的「客戶」欄同一套
  // studentCompanyLabel 算法(媒合紀錄/錄取名單/實習單位)，不是另外存一份、
  // 换學生就手動改的欄位，換學生這裡就會自動跟著換，不會跟實際媒合資料對
  // 不起來。
  const internshipCompany = form.studentId ? studentCompanyLabel(form.studentId, ctx) : '—';
  // 車輛公司改成下拉選單，選項取自之前填過的廠商名稱，避免同一間廠商每次
  // 都要重新打字、打法不一致（「○○租車」跟「○○租車行」變成兩間不同公司）；
  // 保留「自行輸入」讓使用者還是可以新增沒出現過的廠商。
  const vehicleCompanyOptions = [...new Set(arrangements.map((a) => a.vehicleCompany).filter(Boolean))].sort();
  const [vehicleCompanyCustom, setVehicleCompanyCustom] = useState(
    !!initial.vehicleCompany && !vehicleCompanyOptions.includes(initial.vehicleCompany)
  );
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{form.id ? '編輯安排' : '新增安排車輛'}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            <label>
              學生
              <select required value={form.studentId || ''} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                <option value="" disabled>請選擇</option>
                {students.map((s) => <option key={s.id} value={s.id}>{studentFullLabel(s)}</option>)}
              </select>
            </label>
            <label>
              實習廠商名稱
              <input value={internshipCompany} disabled readOnly style={{ background: 'var(--bg-muted, #f3f4f6)' }} />
            </label>
            <label>
              類型
              <select value={form.type || ''} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label>
              車輛接送日期
              <input type="date" value={form.date || ''} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </label>
            <label>
              車輛公司
              <select
                value={vehicleCompanyCustom ? VEHICLE_COMPANY_CUSTOM : (form.vehicleCompany || '')}
                onChange={(e) => {
                  if (e.target.value === VEHICLE_COMPANY_CUSTOM) { setVehicleCompanyCustom(true); setForm({ ...form, vehicleCompany: '' }); }
                  else { setVehicleCompanyCustom(false); setForm({ ...form, vehicleCompany: e.target.value }); }
                }}
              >
                <option value="">請選擇</option>
                {vehicleCompanyOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                <option value={VEHICLE_COMPANY_CUSTOM}>自行輸入…</option>
              </select>
              {vehicleCompanyCustom && (
                <input
                  style={{ marginTop: 6 }}
                  placeholder="自行輸入廠商名稱"
                  value={form.vehicleCompany || ''}
                  onChange={(e) => setForm({ ...form, vehicleCompany: e.target.value })}
                />
              )}
            </label>
            <label>
              車輛接送地點
              <input value={form.vehicleLocation || ''} onChange={(e) => setForm({ ...form, vehicleLocation: e.target.value })} />
            </label>
            {showAirportFields && (
              <>
                <label>
                  航空公司
                  <input value={form.airline || ''} onChange={(e) => setForm({ ...form, airline: e.target.value })} />
                </label>
                <label>
                  航班編號
                  <input value={form.flightNumber || ''} onChange={(e) => setForm({ ...form, flightNumber: e.target.value })} />
                </label>
                <label>
                  出入境航廈
                  <input value={form.terminal || ''} onChange={(e) => setForm({ ...form, terminal: e.target.value })} />
                </label>
                <label>
                  班機時間
                  <input type="datetime-local" value={form.flightTime || ''} onChange={(e) => setForm({ ...form, flightTime: e.target.value })} />
                </label>
              </>
            )}
            <label>
              車資費用
              <input type="number" value={form.fee || ''} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
            </label>
            <label>
              請款對象
              <select value={form.billTo || ''} onChange={(e) => setForm({ ...form, billTo: e.target.value })}>
                <option value="">請選擇</option>
                {BILL_TO_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
            <label>
              是否列入客戶請款
              <input type="checkbox" checked={!!form.billedToClient} onChange={(e) => setForm({ ...form, billedToClient: e.target.checked })} style={{ width: 'auto' }} />
            </label>
            <label>
              已完成
              <input type="checkbox" checked={!!form.done} onChange={(e) => setForm({ ...form, done: e.target.checked })} style={{ width: 'auto' }} />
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
