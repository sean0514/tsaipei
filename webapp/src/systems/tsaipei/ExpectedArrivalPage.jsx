import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canView, canEdit as computeCanEdit } from '../../lib/permissions';
import { exportEntityCSV } from '../../lib/csv';
import { studentProjectClientPair } from '../../lib/bonus';

const BILL_TO_OPTIONS = ['', '實習單位', '鈞羽', '學生'];

const ARRIVAL_EXTRA_FIELDS = [
  { key: 'healthCheckDate', label: '體檢日期', type: 'date' },
  { key: 'healthCheckCompany', label: '體檢公司' },
  { key: 'dispatchLocation', label: '體檢公司送達地' },
  { key: 'dispatchDate', label: '送工日期', type: 'date' },
  { key: 'workDispatchLocation', label: '送工地點' },
  { key: 'healthCheckFee', label: '體檢費用', type: 'number' },
  { key: 'pickupAccommodationFee', label: '接機及住宿費用', type: 'number' },
  { key: 'billTo', label: '請款對象', options: BILL_TO_OPTIONS },
];

const DEPARTURE_EXTRA_FIELDS = [
  { key: 'airline', label: '航空公司' },
  { key: 'flightNumber', label: '航班編號' },
  { key: 'terminal', label: '航廈' },
  { key: 'flightTime', label: '班機時間', type: 'datetime-local' },
  { key: 'ticketFee', label: '機票費用', type: 'number' },
  { key: 'payer', label: '付款人', options: ['', '學生', '廠商', '鈞羽'] },
];

// 入台清單的體檢費用/接機及住宿費用，依「請款對象」自動連動建立/更新對應的
// 日常支出申請，比照 LangExamArrangementPage.jsx 的請款人/付款人同一套做法：
// - 選「實習單位」：記一筆支出，指定對應客戶，公司代墊之後跟客戶請款收回來。
// - 選「鈞羽」：代表這筆費用鈞羽自己吸收，不跟任何人請款，只記一筆支出
//   (不指定客戶)，直接算進損益表的「其他支出」。
// - 選「學生」：代表公司先代墊費用，之後再跟學生收回來，所以要記兩筆：
//   一筆支出(公司代墊，不指定客戶，純粹增加公司成本)、一筆收入(不指定
//   實習單位，直接算進學生請款計算，見 StudentBillingPage.jsx 的
//   studentIncomeTotal)；兩筆互相抵銷、淨影響不變，但損益表的「其他支出」
//   「其他收入」兩個欄位都會各自呈現這筆金額的進出。
// 請款對象沒選、或費用清空/變成0，都不列入損益/請款，已經建立過的連動紀錄
// 要跟著刪除，不留孤兒紀錄。體檢費用跟接機及住宿費用是兩筆獨立的費用項目，
// 各自連動各自的日常支出申請紀錄；idKey 存「實習單位」支出或「學生」收入
// 那一筆，advanceIdKey 只有「學生」模式才用到，存公司代墊的那一筆支出。
const ARRIVAL_FEE_SYNC_ITEMS = [
  { feeKey: 'healthCheckFee', idKey: 'healthCheckFeeApplicationId', advanceIdKey: 'healthCheckFeeAdvanceApplicationId', item: '體檢費', dateKeys: ['healthCheckDate', 'firstEntryDate', 'secondEntryDate'] },
  { feeKey: 'pickupAccommodationFee', idKey: 'pickupAccommodationFeeApplicationId', advanceIdKey: 'pickupAccommodationFeeAdvanceApplicationId', item: '接機及住宿費用', dateKeys: ['firstEntryDate', 'secondEntryDate'] },
];

// 補跑同步是靠「這筆簽證紀錄還沒有連結 id」來判斷要不要建立，但從呼叫
// addDoc 到連結 id 寫回 tsaipei_inTaiwanVisa、再經由 Firestore 即時監聽
// 傳回本地端的 visaRecords，中間有網路來回的時間差；這段時間內只要同一個
// useEffect 因為其他筆簽證紀錄的變動又重新執行一次，就會看到同一筆紀錄
// 「還沒有連結 id」而重複呼叫 syncArrivalFeeExpenses，建出好幾筆重複紀錄
// (跟 VehiclePickupPage.jsx 車資費用同一個問題)。用這個 Set 記住「正在
// 同步中」的簽證紀錄 id，同步完成前即使 effect 又重新執行，也會跳過。
const arrivalFeeSyncInFlight = new Set();

// 使用者在編輯視窗存檔(handleSaveExtras)時也會手動呼叫一次同步，這個
// 呼叫跟上面的 useEffect 補跑是同一個 Set，確保兩邊不會在同一筆簽證紀錄
// 「還沒連結 id」的同一個時間窗口裡各自跑一次 syncArrivalFeeExpenses──
// 不然存檔那一刻跟 useEffect 補跑幾乎同時觸發，兩邊都看到「還沒有連結
// id」就各自新增一筆，變成同一位學生在日常支出申請裡出現兩筆一模一樣
// 的紀錄(只有其中一筆最後會被簽證紀錄的連結欄位指到，另一筆變成孤兒)。
async function runArrivalFeeSync(visa, ctx) {
  if (arrivalFeeSyncInFlight.has(visa.id)) return;
  arrivalFeeSyncInFlight.add(visa.id);
  try {
    await syncArrivalFeeExpenses(visa, ctx);
  } finally {
    arrivalFeeSyncInFlight.delete(visa.id);
  }
}

// 找出同一位學生底下、項目/用途說明都一致，但還沒有被任何在台簽證追蹤
// 紀錄串連回來(healthCheckFeeApplicationId/pickupAccommodationFeeApplicationId
// 都沒有指到它)的既有日常支出申請。連結欄位如果因故不見了，用這個找回
// 既有紀錄重新串連，避免誤判成「還沒建立」又另外新增一筆重複的紀錄(跟
// LangExamArrangementPage.jsx 的 findUnlinkedExpense 同一套做法)。
function findUnlinkedArrivalExpense(dailyExpenseApplications, visaRecords, studentId, item, purpose) {
  const linkedIds = new Set();
  visaRecords.forEach((v) => {
    ARRIVAL_FEE_SYNC_ITEMS.forEach(({ idKey, advanceIdKey }) => {
      if (v[idKey]) linkedIds.add(v[idKey]);
      if (v[advanceIdKey]) linkedIds.add(v[advanceIdKey]);
    });
  });
  return dailyExpenseApplications.find((app) => (
    app.studentId === studentId && app.item === item && app.purpose === purpose && !linkedIds.has(app.id)
  ));
}

const ARRIVAL_FEE_PURPOSE_BY_MODE = {
  vendor: (item) => `${item}（預計入台/離台頁面自動建立，跟客戶請款）`,
  junyu: (item) => `${item}（預計入台/離台頁面自動建立，鈞羽自行吸收，不須跟任何人請款）`,
  student: (item) => `${item}（預計入台/離台頁面自動建立，跟學生收回代墊款）`,
  studentAdvance: (item) => `${item}（預計入台/離台頁面自動建立，公司代墊）`,
};

async function syncArrivalFeeExpenses(visa, ctx) {
  const { dailyExpenseApplications = [], visaRecords = [] } = ctx;
  const billTo = visa.billTo || '';
  for (const { feeKey, idKey, advanceIdKey, item, dateKeys } of ARRIVAL_FEE_SYNC_ITEMS) {
    const fee = Number(visa[feeKey]) || 0;
    let chargeId = visa[idKey];
    let advanceId = visa[advanceIdKey];

    let mode = '';
    if (fee > 0 && billTo === '實習單位') mode = 'vendor';
    else if (fee > 0 && billTo === '鈞羽') mode = 'junyu';
    else if (fee > 0 && billTo === '學生') mode = 'student';

    if (!mode) {
      // 已核准/已匯款的紀錄會被 Firestore 規則鎖定，刪不掉；遇到鎖定就
      // 略過，不要讓錯誤往外丟導致下面清空連結欄位的動作也沒執行到。
      if (chargeId) { try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', chargeId)); } catch { /* 已核准/已匯款，略過 */ } }
      if (advanceId) { try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', advanceId)); } catch { /* 已核准/已匯款，略過 */ } }
      if (chargeId || advanceId) {
        await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', visa.id), { [idKey]: '', [advanceIdKey]: '' });
      }
      continue;
    }

    const date = dateKeys.map((k) => visa[k]).find(Boolean) || new Date().toISOString().slice(0, 10);
    const billToCompany = mode === 'vendor' ? (studentProjectClientPair(visa.studentId, ctx)?.client || '') : '';
    const payload = {
      studentId: visa.studentId,
      item,
      purpose: ARRIVAL_FEE_PURPOSE_BY_MODE[mode](item),
      amount: fee,
      date,
      currency: '台幣',
      type: mode === 'student' ? '收入' : '支出',
      billToCompany,
      invoiceType: mode === 'vendor' ? '供應商發票' : '',
    };
    if (!chargeId) {
      const existing = findUnlinkedArrivalExpense(dailyExpenseApplications, visaRecords, visa.studentId, item, payload.purpose);
      if (existing) chargeId = existing.id;
    }
    if (chargeId) {
      // 已核准/已匯款的紀錄內容鎖定改不動，略過內容更新，但連結欄位還是要補上。
      try { await updateDoc(doc(db, 'tsaipei_dailyExpenseApplications', chargeId), payload); } catch { /* 已核准/已匯款，略過 */ }
      if (chargeId !== visa[idKey]) {
        await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', visa.id), { [idKey]: chargeId });
      }
    } else {
      const ref = await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), { ...payload, status: '待審核' });
      await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', visa.id), { [idKey]: ref.id });
    }

    if (mode === 'student') {
      const advancePayload = {
        studentId: visa.studentId,
        item,
        purpose: ARRIVAL_FEE_PURPOSE_BY_MODE.studentAdvance(item),
        amount: fee,
        date,
        currency: '台幣',
        type: '支出',
        billToCompany: '',
        invoiceType: '',
      };
      if (!advanceId) {
        const existingAdvance = findUnlinkedArrivalExpense(dailyExpenseApplications, visaRecords, visa.studentId, item, advancePayload.purpose);
        if (existingAdvance) advanceId = existingAdvance.id;
      }
      if (advanceId) {
        try { await updateDoc(doc(db, 'tsaipei_dailyExpenseApplications', advanceId), advancePayload); } catch { /* 已核准/已匯款，略過 */ }
        if (advanceId !== visa[advanceIdKey]) {
          await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', visa.id), { [advanceIdKey]: advanceId });
        }
      } else {
        const ref = await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), { ...advancePayload, status: '待審核' });
        await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', visa.id), { [advanceIdKey]: ref.id });
      }
    } else if (advanceId) {
      try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', advanceId)); } catch { /* 已核准/已匯款，略過 */ }
      await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', visa.id), { [advanceIdKey]: '' });
    }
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

// 這是原本 Apps Script 版沒有的新頁面（依使用者要求新增）：只要在台簽證追蹤
// 裡填了入境或離境時間（第一次或第二次皆可），而且該時間落在今天前後兩個月
// 內，就自動列入對應清單；超過兩個月（不論是過去還是未來）就自動從清單消失，
// 不需要另外維護。
export default function ExpectedArrivalPage() {
  const { system, role, overrides } = useOutletContext();
  const canSee = canView(system, 'expectedArrival', role, overrides);
  const canEditPage = computeCanEdit(system, 'expectedArrival', role, overrides);
  const { rows: students } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: positions } = useCollection('tsaipei_positions');
  const { rows: visaRecords, loading, update } = useCollection('tsaipei_inTaiwanVisa');
  const { rows: dailyExpenseApplications } = useCollection('tsaipei_dailyExpenseApplications');
  const [reportMonth, setReportMonth] = useState(currentMonthStr());
  const [editingExtras, setEditingExtras] = useState(null);
  const [showClosed, setShowClosed] = useState(false);

  const ctx = { matches, admittedList, positions, dailyExpenseApplications, visaRecords };
  const studentById = (id) => students.find((s) => s.id === id);
  const today = new Date().toISOString().slice(0, 10);

  // 補跑：體檢費用/接機及住宿費用已填、請款對象選「實習單位」/「鈞羽」/
  // 「學生」、但還沒有連動建立日常支出申請的紀錄(例如資料是在自動連動
  // 上線前填的，只有存檔那一刻才會觸發連動)，這裡在每次資料變動時檢查
  // 一次補建，不用使用者重新打開編輯視窗存檔一次才能補上。
  useEffect(() => {
    if (!canEditPage) return;
    visaRecords.forEach((v) => {
      const needsSync = ARRIVAL_FEE_SYNC_ITEMS.some(({ feeKey, idKey, advanceIdKey }) => {
        const fee = Number(v[feeKey]) || 0;
        if (fee <= 0) return false;
        if (v.billTo === '實習單位' || v.billTo === '鈞羽') return !v[idKey];
        if (v.billTo === '學生') return !v[idKey] || !v[advanceIdKey];
        return false;
      });
      if (!needsSync) return;
      runArrivalFeeSync(v, ctx);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visaRecords, canEditPage]);

  // 每個入境/離境時間各自獨立結案（結案狀態存在在台簽證追蹤同一筆紀錄裡，
  // 欄位名依日期欄位區分，例如 firstEntryDate 結案存成 firstEntryClosed），
  // 這樣業務處理完其中一筆（例如已經安排好接送、體檢都跑完）就可以先結案，
  // 不用等超過兩個月才自動消失；結案後預設從清單隱藏，「顯示已結案」勾選
  // 後可以看到並取消結案。
  const arrivals = [];
  const departures = [];
  visaRecords.forEach((v) => {
    if (v.firstEntryDate && daysBetween(v.firstEntryDate, today) <= 60) arrivals.push({ v, date: v.firstEntryDate, label: '第一次入境', closedKey: 'firstEntryClosed' });
    if (v.secondEntryDate && daysBetween(v.secondEntryDate, today) <= 60) arrivals.push({ v, date: v.secondEntryDate, label: '第二次入境', closedKey: 'secondEntryClosed' });
    if (v.firstExitDate && daysBetween(v.firstExitDate, today) <= 60) departures.push({ v, date: v.firstExitDate, label: '第一次離境', closedKey: 'firstExitClosed' });
    if (v.secondExitDate && daysBetween(v.secondExitDate, today) <= 60) departures.push({ v, date: v.secondExitDate, label: '第二次離境', closedKey: 'secondExitClosed' });
  });
  arrivals.sort((a, b) => a.date.localeCompare(b.date));
  departures.sort((a, b) => a.date.localeCompare(b.date));
  const visibleArrivals = showClosed ? arrivals : arrivals.filter((x) => !x.v[x.closedKey]);
  const visibleDepartures = showClosed ? departures : departures.filter((x) => !x.v[x.closedKey]);

  function handleDownload() {
    const monthArrivals = [];
    const monthDepartures = [];
    visaRecords.forEach((v) => {
      if (v.firstEntryDate?.startsWith(reportMonth)) monthArrivals.push({ v, date: v.firstEntryDate, label: '第一次入境' });
      if (v.secondEntryDate?.startsWith(reportMonth)) monthArrivals.push({ v, date: v.secondEntryDate, label: '第二次入境' });
      if (v.firstExitDate?.startsWith(reportMonth)) monthDepartures.push({ v, date: v.firstExitDate, label: '第一次離境' });
      if (v.secondExitDate?.startsWith(reportMonth)) monthDepartures.push({ v, date: v.secondExitDate, label: '第二次離境' });
    });
    const combined = [...monthArrivals.map((x) => ({ ...x, type: '入台' })), ...monthDepartures.map((x) => ({ ...x, type: '離台' }))]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ v, date, label, type }) => ({
        studentName: studentFullLabel(studentById(v.studentId)),
        company: studentCompanyLabel(v.studentId, ctx),
        type,
        date,
        item: label,
      }));
    exportEntityCSV(
      combined,
      [
        { key: 'studentName', label: '學生' },
        { key: 'company', label: '客戶' },
        { key: 'type', label: '入台/離台' },
        { key: 'date', label: '日期' },
        { key: 'item', label: '項目' },
      ],
      `預計入台離台_${reportMonth}`
    );
  }

  // 入台清單多顯示體檢日期/體檢公司/送工地點/送工日期；離台清單多顯示航空
  // 公司/航班編號/航廈/班機時間/付款人。資料都來自在台簽證追蹤，這裡也可以
  // 直接編輯這些欄位（寫回同一筆在台簽證追蹤紀錄），不用特地切到那個頁面。
  function ListTable({ items, dateLabel = '日期', showArrivalExtras = false, showDepartureExtras = false }) {
    const extraFields = showArrivalExtras ? ARRIVAL_EXTRA_FIELDS : showDepartureExtras ? DEPARTURE_EXTRA_FIELDS : [];
    const colCount = 4 + extraFields.length + (showArrivalExtras ? 3 : 0) + (canEditPage ? 1 : 0);
    return (
      <div className="table-wrap sticky-header">
        <table>
          <thead>
            <tr>
              <th>學生</th><th>客戶</th><th>{dateLabel}</th><th>項目</th>
              {extraFields.map((f) => <th key={f.key}>{f.label}</th>)}
              {showArrivalExtras && <><th>已體檢</th><th>已送工</th><th>是否列入客戶請款</th></>}
              {canEditPage && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map(({ v, date, label, closedKey }, i) => (
              <tr key={`${v.id}-${label}-${i}`}>
                <td>{studentFullLabel(studentById(v.studentId))}</td>
                <td>{studentCompanyLabel(v.studentId, ctx)}</td>
                <td>{date}</td>
                <td>{label}</td>
                {extraFields.map((f) => <td key={f.key}>{v[f.key] || '—'}</td>)}
                {showArrivalExtras && (
                  <>
                    <td>
                      {canEditPage ? (
                        <input type="checkbox" checked={!!v.healthCheckDone} onChange={(e) => update(v.id, { healthCheckDone: e.target.checked })} />
                      ) : (v.healthCheckDone ? '是' : '否')}
                    </td>
                    <td>
                      {canEditPage ? (
                        <input type="checkbox" checked={!!v.dispatchDone} onChange={(e) => update(v.id, { dispatchDone: e.target.checked })} />
                      ) : (v.dispatchDone ? '是' : '否')}
                    </td>
                    <td>
                      {canEditPage ? (
                        <input type="checkbox" checked={!!v.billedToClient} onChange={(e) => update(v.id, { billedToClient: e.target.checked })} />
                      ) : (v.billedToClient ? '是' : '否')}
                    </td>
                  </>
                )}
                {canEditPage && (
                  <td>
                    <div className="row-actions">
                      <button onClick={() => {
                        const initial = {};
                        extraFields.forEach((f) => { initial[f.key] = v[f.key] || ''; });
                        setEditingExtras({ visaId: v.id, fields: extraFields, initial, title: `${studentFullLabel(studentById(v.studentId))} - ${showArrivalExtras ? '體檢/送工資訊' : '航班/付款資訊'}` });
                      }}>編輯</button>
                      <button onClick={() => update(v.id, { [closedKey]: !v[closedKey] })}>{v[closedKey] ? '取消結案' : '結案'}</button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={colCount} className="muted">目前沒有資料。</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }

  async function handleSaveExtras(data) {
    const { visaId, fields } = editingExtras;
    const payload = {};
    fields.forEach((f) => { payload[f.key] = data[f.key] || ''; });
    // 請款對象選「實習單位」就代表這筆費用要跟客戶請款，「是否列入客戶
    // 請款」這個(純人工追蹤用的)勾選欄位自動跟著打勾，不用使用者自己
    // 另外手動勾一次，兩個欄位看起來意思一樣卻要分開操作容易漏勾。
    if (fields === ARRIVAL_EXTRA_FIELDS && payload.billTo === '實習單位') {
      payload.billedToClient = true;
    }
    await update(visaId, payload);
    if (fields === ARRIVAL_EXTRA_FIELDS) {
      const visa = visaRecords.find((v) => v.id === visaId);
      await runArrivalFeeSync({ ...visa, ...payload, id: visaId }, ctx);
    }
    setEditingExtras(null);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>預計入台/離台</h2>
          <div className="page-desc">在台簽證追蹤裡填有入境或離境時間（第一次／第二次皆可）且落在今天前後兩個月內的學生，超過兩個月自動從清單移除；處理完的項目可以按「結案」提早從清單隱藏；入台清單的體檢費用/接機及住宿費用/請款對象按「編輯」填寫，會依「請款對象」自動連動建立/更新日常支出申請：選「實習單位」記一筆支出跟對應客戶請款(同時自動勾選「是否列入客戶請款」)，選「鈞羽」記一筆支出由鈞羽自行吸收不跟任何人請款，選「學生」記兩筆(公司代墊的支出+跟學生收回的收入)；是否列入客戶請款也可以直接在表格裡手動勾選(純粹是人工追蹤用的欄位，不會影響實際有沒有算進客戶請款，真正決定要不要請款的是「請款對象」){!canSee && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <label className="muted"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> 顯示已結案</label>
          <input type="month" value={reportMonth} onChange={(e) => setReportMonth(e.target.value)} />
          <button onClick={handleDownload}>下載此月份報表</button>
        </div>
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div>
            <h3 style={{ margin: '0 0 12px' }}>入台 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {visibleArrivals.length} 筆</span></h3>
            <div className="card"><ListTable items={visibleArrivals} dateLabel="入境日期" showArrivalExtras /></div>
          </div>
          <div>
            <h3 style={{ margin: '0 0 12px' }}>離台 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {visibleDepartures.length} 筆</span></h3>
            <div className="card"><ListTable items={visibleDepartures} showDepartureExtras /></div>
          </div>
        </div>
      )}
      {editingExtras && (
        <ExtrasFormModal
          title={editingExtras.title}
          fields={editingExtras.fields}
          initial={editingExtras.initial}
          onCancel={() => setEditingExtras(null)}
          onSave={handleSaveExtras}
        />
      )}
    </div>
  );
}

function ExtrasFormModal({ title, fields, initial, onCancel, onSave }) {
  const [form, setForm] = useState(initial);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            {fields.map((f) => (
              <label key={f.key}>
                {f.label}
                {f.options ? (
                  <select value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                    {f.options.map((o) => <option key={o} value={o}>{o || '請選擇'}</option>)}
                  </select>
                ) : (
                  <input type={f.type || 'text'} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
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
