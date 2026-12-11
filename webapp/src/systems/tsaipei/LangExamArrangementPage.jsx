import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { studentProjectClientPair } from '../../lib/bonus';

// 考試時間預設帶入「第一次入台時間」後 90 天（可手動改成其他日期），只在
// 考試時間還空著時才補，已經填過或手動改過的不會被覆蓋。
function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
const EXAM_DATE_DEFAULT_DAYS_AFTER_ENTRY = 90;

// 費用是否要列入損益/請款計算，依「請款人」(biller)、「付款人」(payer)而定：
// - 請款人選「廠商」：記一筆支出，指定對應客戶，公司花的錢之後跟客戶請款計算
//   收回來(型態跟 InTaiwanVisaPage.jsx 的 FIRST_ENTRY_EXPENSE_ITEMS／
//   DailyExpenseApplicationPage.jsx 的「代墊費用」同一套做法)。
// - 請款人選「學生」：代表公司先代墊報名費給考試機構、之後再跟學生收回來，
//   所以要記兩筆：一筆支出(公司代墊付給考試機構，不指定客戶，純粹增加公司
//   成本)、一筆收入(不指定實習單位，直接算進學生請款計算，見
//   StudentBillingPage.jsx 的 studentIncomeTotal)；兩筆互相抵銷、淨影響
//   不變，但損益表的「其他支出」「其他收入」兩個欄位都會各自呈現這筆金額
//   的進出。
// - 請款人沒選、付款人選「鈞羽」：代表這筆費用鈞羽自己吸收，不跟任何人請款，
//   只需記一筆支出(不指定客戶)，直接算進損益表的「其他支出」。
// 請款人沒選、付款人也不是「鈞羽」(沒填，或選「廠商」「學生」但請款人還沒
// 填)，以及費用是 0 的話，都不列入損益/請款，已經建立過的連動紀錄要跟著
// 刪掉，避免留著一筆金額是 0、或找不到對象的孤兒紀錄。
const EXAM_FEE_ITEM = '語文能力測驗費';
const BILLABLE_STATUSES = ['已核准', '已匯款'];

// 找出同一位學生底下、項目跟用途說明都跟指定模式一致、但還沒有被任何安排
// 紀錄串連回來(dailyExpenseApplicationId/dailyExpenseExpenseApplicationId
// 都沒有指到它)的既有日常支出申請。連動串連的 id 欄位如果因為某些原因
// (例如安排紀錄被重建、合併過)不見了，下一次同步時用這個找回既有紀錄
// 重新串連，而不是誤判成「還沒建立」又另外新增一筆重複的紀錄。
function findUnlinkedExpense(dailyExpenseApplications, arrangements, studentId, purpose) {
  const linkedIds = new Set();
  arrangements.forEach((a) => {
    if (a.dailyExpenseApplicationId) linkedIds.add(a.dailyExpenseApplicationId);
    if (a.dailyExpenseExpenseApplicationId) linkedIds.add(a.dailyExpenseExpenseApplicationId);
  });
  return dailyExpenseApplications.find((app) => (
    app.studentId === studentId && app.item === EXAM_FEE_ITEM && app.purpose === purpose && !linkedIds.has(app.id)
  ));
}

async function syncDailyExpense(arrangement, ctx) {
  const { dailyExpenseApplications = [], arrangements = [] } = ctx;
  const fee = Number(arrangement.fee) || 0;
  const biller = arrangement.biller || '';
  const payer = arrangement.payer || '';
  let chargeId = arrangement.dailyExpenseApplicationId;
  let advanceId = arrangement.dailyExpenseExpenseApplicationId;
  const date = arrangement.examDate || arrangement.registrationStart || new Date().toISOString().slice(0, 10);

  let mode = '';
  if (fee > 0 && biller === '廠商') mode = 'vendor';
  else if (fee > 0 && biller === '學生') mode = 'student';
  else if (fee > 0 && !biller && payer === '鈞羽') mode = 'junyu';

  if (!mode) {
    // 已核准/已匯款的紀錄會被 Firestore 規則鎖定，刪不掉；遇到鎖定就略過，
    // 不要讓錯誤往外丟導致下面清空連結欄位的動作也沒執行到。
    if (chargeId) { try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', chargeId)); } catch { /* 已核准/已匯款，略過 */ } }
    if (advanceId) { try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', advanceId)); } catch { /* 已核准/已匯款，略過 */ } }
    if (chargeId || advanceId) {
      await updateDoc(doc(db, 'tsaipei_langExamArrangements', arrangement.id), { dailyExpenseApplicationId: '', dailyExpenseExpenseApplicationId: '' });
    }
    return;
  }

  const billToCompany = mode === 'vendor' ? (studentProjectClientPair(arrangement.studentId, ctx)?.client || '') : '';
  const PURPOSE_BY_MODE = {
    vendor: '語文能力測驗費用（語文測驗安排頁面自動建立，跟客戶請款）',
    student: '語文能力測驗費用（語文測驗安排頁面自動建立，跟學生收回代墊款）',
    junyu: '語文能力測驗費用（語文測驗安排頁面自動建立，鈞羽自行吸收，不須跟任何人請款）',
  };
  const chargePayload = {
    studentId: arrangement.studentId,
    item: EXAM_FEE_ITEM,
    purpose: PURPOSE_BY_MODE[mode],
    amount: fee,
    date,
    currency: '台幣',
    type: mode === 'student' ? '收入' : '支出',
    billToCompany,
    invoiceType: mode === 'vendor' ? '供應商發票' : '',
  };
  if (!chargeId) {
    const existing = findUnlinkedExpense(dailyExpenseApplications, arrangements, arrangement.studentId, chargePayload.purpose);
    if (existing) chargeId = existing.id;
  }
  if (chargeId) {
    // 已核准/已匯款的紀錄內容鎖定改不動，略過內容更新，但連結欄位還是要補上。
    try { await updateDoc(doc(db, 'tsaipei_dailyExpenseApplications', chargeId), chargePayload); } catch { /* 已核准/已匯款，略過 */ }
    if (chargeId !== arrangement.dailyExpenseApplicationId) {
      await updateDoc(doc(db, 'tsaipei_langExamArrangements', arrangement.id), { dailyExpenseApplicationId: chargeId });
    }
  } else {
    const ref = await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), { ...chargePayload, status: '待審核' });
    await updateDoc(doc(db, 'tsaipei_langExamArrangements', arrangement.id), { dailyExpenseApplicationId: ref.id });
  }

  if (mode === 'student') {
    const advancePayload = {
      studentId: arrangement.studentId,
      item: EXAM_FEE_ITEM,
      purpose: '語文能力測驗費用（語文測驗安排頁面自動建立，公司代墊付給考試機構）',
      amount: fee,
      date,
      currency: '台幣',
      type: '支出',
      billToCompany: '',
      invoiceType: '',
    };
    if (!advanceId) {
      const existingAdvance = findUnlinkedExpense(dailyExpenseApplications, arrangements, arrangement.studentId, advancePayload.purpose);
      if (existingAdvance) advanceId = existingAdvance.id;
    }
    if (advanceId) {
      try { await updateDoc(doc(db, 'tsaipei_dailyExpenseApplications', advanceId), advancePayload); } catch { /* 已核准/已匯款，略過 */ }
      if (advanceId !== arrangement.dailyExpenseExpenseApplicationId) {
        await updateDoc(doc(db, 'tsaipei_langExamArrangements', arrangement.id), { dailyExpenseExpenseApplicationId: advanceId });
      }
    } else {
      const ref = await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), { ...advancePayload, status: '待審核' });
      await updateDoc(doc(db, 'tsaipei_langExamArrangements', arrangement.id), { dailyExpenseExpenseApplicationId: ref.id });
    }
  } else if (advanceId) {
    try { await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', advanceId)); } catch { /* 已核准/已匯款，略過 */ }
    await updateDoc(doc(db, 'tsaipei_langExamArrangements', arrangement.id), { dailyExpenseExpenseApplicationId: '' });
  }
}

const PAYER_OPTIONS = ['', '廠商', '學生', '鈞羽'];
const BILLER_OPTIONS = ['', '廠商', '學生'];

// 這些欄位（日期/數字/文字）都改成按「編輯」開啟視窗編輯（見下面
// ArrangementFieldsModal），不在表格裡直接編輯；是否報考/是否繳費是勾選框、
// 付款人/請款人是下拉選單，維持原本的表格內直接編輯。
const FIELDS = [
  { key: 'registrationStart', label: '報名起', type: 'date' },
  { key: 'registrationEnd', label: '報名迄', type: 'date' },
  { key: 'examDate', label: '考試時間', type: 'date' },
  { key: 'fee', label: '費用', type: 'number' },
  { key: 'examLocation', label: '考試地點', type: 'text' },
  { key: 'resultDate', label: '成績公告時間', type: 'date' },
  { key: 'loginAccount', label: '報名帳號', type: 'text' },
  { key: 'loginPassword', label: '密碼', type: 'text' },
];
const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'studentId', label: '學生ID' },
  { key: 'examRegistered', label: '是否報考' },
  ...FIELDS,
  { key: 'feePaid', label: '是否繳費' }, { key: 'payer', label: '付款人' }, { key: 'biller', label: '請款人' },
];

// Ported from studentProjectCompanyKey/matchPositionLabel in apps-script/Index.html
// (same helper duplicated in InTaiwanVisaPage.jsx/ExpectedArrivalPage.jsx).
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

// 回傳學生目前媒合職缺的產業別(跟 studentCompanyLabel 同一套抓法)，用於
// 排除飯店業的學生(飯店業不需要安排語文測驗)。
function studentIndustry(studentId, { matches, admittedList, positions }) {
  const admitted = admittedList.find((a) => {
    const m = matches.find((mm) => mm.id === a.matchId);
    return m && m.studentId === studentId;
  });
  let m = admitted ? matches.find((mm) => mm.id === admitted.matchId) : null;
  if (!m) m = matches.find((x) => x.studentId === studentId);
  if (!m) return '';
  const p = positions.find((pp) => pp.id === m.positionId);
  return p?.industry || '';
}

function ArrangementTable({ rows, canEditPage, studentName, studentLangLabel, onEdit, onEditRow, onRemove }) {
  return (
    <div className="table-wrap sticky-header">
      <table>
        <thead>
          <tr>
            <th>學生</th><th>語文等級</th><th>是否報考</th>
            {FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}
            <th>是否繳費</th><th>付款人</th><th>請款人</th>{canEditPage && <th></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{studentName(r.studentId)}</td>
              <td>{studentLangLabel(r.studentId)}</td>
              <td>
                {canEditPage ? (
                  <input type="checkbox" checked={!!r.examRegistered} onChange={(e) => onEdit(r.id, { examRegistered: e.target.checked })} />
                ) : (r.examRegistered ? '是' : '否')}
              </td>
              {FIELDS.map((f) => (
                <td key={f.key}>{r[f.key] || '—'}</td>
              ))}
              <td>
                {canEditPage ? (
                  <input type="checkbox" checked={!!r.feePaid} onChange={(e) => onEdit(r.id, { feePaid: e.target.checked })} />
                ) : (r.feePaid ? '是' : '否')}
              </td>
              <td>
                {canEditPage ? (
                  <select defaultValue={r.payer || ''} onBlur={(e) => onEdit(r.id, { payer: e.target.value })}>
                    {PAYER_OPTIONS.map((o) => <option key={o} value={o}>{o || '請選擇'}</option>)}
                  </select>
                ) : (r.payer || '—')}
              </td>
              <td>
                {canEditPage ? (
                  <select defaultValue={r.biller || ''} onBlur={(e) => onEdit(r.id, { biller: e.target.value })}>
                    {BILLER_OPTIONS.map((o) => <option key={o} value={o}>{o || '請選擇'}</option>)}
                  </select>
                ) : (r.biller || '—')}
              </td>
              {canEditPage && (
                <td>
                  <div className="row-actions">
                    <button onClick={() => onEditRow(r)}>編輯</button>
                    <button className="danger" onClick={() => onRemove(r.id)}>刪除</button>
                  </div>
                </td>
              )}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={FIELDS.length + 5 + (canEditPage ? 1 : 0)} className="muted">沒有資料</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// FIELDS 的八個欄位都集中在這個視窗一次編輯，按「編輯」才會開啟，不在表格裡直接編輯。
// 另外多顯示一個「預估考試時間」(第一次入台時間+90天)，純粹顯示用、不可
// 修改，方便填「考試時間」時對照考試機構公告的實際日期。
function ArrangementFieldsModal({ initial, estimatedExamDate, onCancel, onSave }) {
  const [form, setForm] = useState(initial);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>編輯測驗資料</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            <label>
              預估考試時間
              <input type="date" value={estimatedExamDate || ''} disabled />
            </label>
            {FIELDS.map((f) => (
              <label key={f.key}>
                {f.label}
                <input
                  type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                  value={form[f.key] || ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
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

export default function LangExamArrangementPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'langExamArrangement', role, overrides);
  const { rows, loading, update, remove } = useCollection('tsaipei_langExamArrangements');
  const { rows: students } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: positions } = useCollection('tsaipei_positions');
  const { rows: visaRecords } = useCollection('tsaipei_inTaiwanVisa');
  const { rows: dailyExpenseApplications } = useCollection('tsaipei_dailyExpenseApplications');
  const [q, setQ] = useState('');
  const [editingRow, setEditingRow] = useState(null);
  const { handleExport, handleImport } = useCsvOverwrite('tsaipei_langExamArrangements', CSV_FIELDS, { entityLabel: '語文測驗安排', requiredKeys: ['studentId'], canEdit: canEditPage });

  const ctx = { matches, admittedList, positions, dailyExpenseApplications, arrangements: rows };
  const studentName = (id) => { const s = students.find((x) => x.id === id); return s?.chineseName || s?.originalName || '(未知)'; };
  // 語文等級(A1 含以下，或還沒填等級)才需要安排考試；一旦學生資料的等級
  // 改成 A2 以上，就代表語言能力已達標，自動從這個頁面消失，不用手動刪除。
  // 菲律賓籍學生母語已經是英語系國家慣用的語言能力證明體系，不需要安排這裡
  // 的語文測驗，一律排除。飯店業的實習單位不需要安排語文測驗，一律排除。
  const needsExam = (id) => {
    const s = students.find((x) => x.id === id);
    if (s?.nationality === '菲律賓') return false;
    if (studentIndustry(id, ctx) === '飯店業') return false;
    const level = s?.langProofLevel || '';
    return level !== 'A2' && level !== 'B1';
  };
  const studentLangLabel = (id) => {
    const s = students.find((x) => x.id === id);
    const label = [s?.langProofType, s?.langProofLevel].filter(Boolean).join(' ');
    return label || '—';
  };
  // 編輯視窗裡「預估考試時間」顯示用，跟下面補跑考試時間預設值用的是同一套
  // 算法(第一次入台時間+90天)，沒有第一次入台時間就沒有預估值。
  const estimatedExamDateFor = (studentId) => {
    const visa = visaRecords.find((v) => v.studentId === studentId);
    return visa?.firstEntryDate ? addDays(visa.firstEntryDate, EXAM_DATE_DEFAULT_DAYS_AFTER_ENTRY) : '';
  };

  // 補跑：「學生資料」裡語文等級是 A1(含以下)或還沒填的學生，自動在這裡
  // 補一筆安排紀錄(初次只有 studentId，其餘欄位留白待填)。文件 ID 直接用
  // 學生ID(setDoc+merge)，不是隨機產生(addDoc)：即使 Firestore 的即時同步
  // 還沒回傳回來、這個 effect 在那之前又被觸發一次，也只會覆蓋寫入同一份
  // 文件，不會像用 addDoc 那樣重複建立好幾筆同一位學生的安排紀錄。
  useEffect(() => {
    if (!canEditPage) return;
    const existingStudentIds = new Set(rows.map((r) => r.studentId));
    students.forEach((s) => {
      if (existingStudentIds.has(s.id)) return;
      if (s.nationality === '菲律賓') return;
      const level = s.langProofLevel || '';
      if (level === 'A2' || level === 'B1') return;
      setDoc(doc(db, 'tsaipei_langExamArrangements', s.id), { studentId: s.id }, { merge: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, students, canEditPage]);

  // 一次性修正舊資料：先前用 addDoc 隨機 ID 建立安排紀錄時，可能因為上面那
  // 個補跑 effect 的競態而替同一位學生重複建立好幾筆。這裡把同一位學生的
  // 多筆紀錄合併成一筆(保留欄位填得最多的那筆為主，其餘筆有填但主紀錄沒填
  // 的欄位補進去)，再統一搬到以學生ID為文件ID的新文件，之後就不會再有同一
  // 位學生對到多筆紀錄的情形。
  useEffect(() => {
    if (!canEditPage) return;
    const byStudent = {};
    rows.forEach((r) => { (byStudent[r.studentId] ||= []).push(r); });
    const filledCount = (r) => Object.keys(r).filter((k) => k !== 'id' && k !== 'studentId' && r[k] !== undefined && r[k] !== '' && r[k] !== false).length;
    Object.entries(byStudent).forEach(([studentId, group]) => {
      if (group.length === 1 && group[0].id === studentId) return;
      const sorted = [...group].sort((a, b) => filledCount(b) - filledCount(a));
      const merged = { ...sorted[0] };
      sorted.slice(1).forEach((r) => {
        Object.keys(r).forEach((k) => {
          if (k === 'id') return;
          if (merged[k] === undefined || merged[k] === '') merged[k] = r[k];
        });
      });
      delete merged.id;
      setDoc(doc(db, 'tsaipei_langExamArrangements', studentId), merged, { merge: true });
      group.forEach((r) => { if (r.id !== studentId) deleteDoc(doc(db, 'tsaipei_langExamArrangements', r.id)); });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, canEditPage]);

  // 補跑：考試時間還空著、而且在台簽證追蹤已經填了第一次入台時間的學生，
  // 自動帶入「第一次入台時間 + 90 天」當考試時間預設值；已經填過(不論是
  // 這裡補的還是手動填的)不會被覆蓋，之後也可以在這裡手動改成別的日期。
  useEffect(() => {
    if (!canEditPage) return;
    rows.forEach((r) => {
      if (r.examDate) return;
      const visa = visaRecords.find((v) => v.studentId === r.studentId);
      if (!visa?.firstEntryDate) return;
      update(r.id, { examDate: addDays(visa.firstEntryDate, EXAM_DATE_DEFAULT_DAYS_AFTER_ENTRY) });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, visaRecords, canEditPage]);

  // 補跑：連動的日常支出申請一旦審核通過(狀態變成「已核准」或「已匯款」)，
  // 代表這筆費用真的有收/付清楚，自動把「是否繳費」勾起來，不用再手動勾選；
  // 請款人是「學生」時有兩筆連動紀錄(代墊支出+收回收入)，兩筆都審核通過才
  // 勾選。只會自動勾選，不會自動取消勾選，避免覆蓋使用者手動取消的設定。
  useEffect(() => {
    if (!canEditPage) return;
    const isBillable = (id) => {
      const app = dailyExpenseApplications.find((a) => a.id === id);
      return !!app && BILLABLE_STATUSES.includes(app.status);
    };
    rows.forEach((r) => {
      if (r.feePaid) return;
      const linkedIds = [r.dailyExpenseApplicationId, r.dailyExpenseExpenseApplicationId].filter(Boolean);
      if (linkedIds.length === 0) return;
      if (linkedIds.every(isBillable)) update(r.id, { feePaid: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, dailyExpenseApplications, canEditPage]);

  const searchQuery = q.trim().toLowerCase();
  const visible = rows.filter((r) => needsExam(r.studentId) && (!searchQuery || `${studentName(r.studentId)} ${studentCompanyLabel(r.studentId, ctx)}`.toLowerCase().includes(searchQuery)));

  const byCompany = {};
  visible.forEach((r) => {
    const company = studentCompanyLabel(r.studentId, ctx);
    (byCompany[company] ||= []).push(r);
  });
  const companies = Object.keys(byCompany).sort((a, b) => a.localeCompare(b));

  // 編輯視窗一次送出 FIELDS 的八個欄位，即使使用者只改了跟連動無關的欄位
  // (例如考試地點、報名帳號)，patch 裡還是會帶著 fee/examDate 這兩個鍵；
  // 只看鍵有沒有出現在 patch 裡會誤判成「費用/考試時間被改了」，每次存檔
  // 都重新觸發一次日常支出同步，白白多送出一次 Firestore 寫入。這裡改成
  // 比對值是否真的跟目前紀錄不同，只有真的改了才重新同步。
  function handleEdit(id, patch) {
    update(id, patch);
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    const feeChanged = 'fee' in patch && String(patch.fee || '') !== String(row.fee || '');
    const examDateChanged = 'examDate' in patch && String(patch.examDate || '') !== String(row.examDate || '');
    const billerOrPayerChanged = 'biller' in patch || 'payer' in patch;
    if (feeChanged || examDateChanged || billerOrPayerChanged) {
      syncDailyExpense({ ...row, ...patch }, ctx);
    }
  }

  // 編輯視窗按「儲存」：送出 FIELDS 的八個欄位；跟表格裡其他欄位的直接
  // 編輯共用同一個 handleEdit，費用/考試時間真的改了才會觸發連動的日常
  // 支出申請同步。
  function handleSaveFields(form) {
    const patch = {};
    FIELDS.forEach((f) => { patch[f.key] = form[f.key] || ''; });
    handleEdit(editingRow.id, patch);
    setEditingRow(null);
  }

  // 刪除整筆安排紀錄時，連動的日常支出申請(代墊費用/請款收入)也要一併清掉，
  // 不留孤兒紀錄。
  async function handleRemove(id) {
    const row = rows.find((r) => r.id === id);
    if (row?.dailyExpenseApplicationId) {
      await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', row.dailyExpenseApplicationId));
    }
    if (row?.dailyExpenseExpenseApplicationId) {
      await deleteDoc(doc(db, 'tsaipei_dailyExpenseApplications', row.dailyExpenseExpenseApplicationId));
    }
    await remove(id);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>語文測驗安排</h2>
          <div className="page-desc">依實習單位分類；「學生資料」語文能力證明等級 A1(含以下)或還沒填等級的學生會自動列入，改成 A2 以上代表已達標、自動從清單消失；菲律賓國籍學生一律不列入；飯店業實習單位的學生一律不列入；考試時間預設為第一次入台時間後 90 天，可自行修改；報名起/報名迄/考試時間/費用/考試地點/成績公告時間/報名帳號/密碼這幾個欄位要按「編輯」開啟視窗填寫，是否報考/是否繳費/付款人/請款人可以直接在表格裡編輯；請款人選擇「廠商」或「學生」時，費用會自動列入損益與對應的請款計算；請款人沒選、付款人選「鈞羽」時，費用直接列入公司損益；對應的日常支出申請審核通過後，這裡的「是否繳費」會自動勾選{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「學生ID」欄位）；上傳後會完全取代目前所有語文測驗安排資料，請先下載備份再匯入。</p>}
      <input placeholder="搜尋學生或實習單位" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16, width: 260 }} />
      {loading ? <p className="muted">載入中…</p> : (
        companies.length === 0 ? <p className="muted">目前沒有需要安排語文測驗的學生。</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {companies.map((company) => (
              <div className="card" key={company}>
                <h4 style={{ marginTop: 0 }}>{company} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{byCompany[company].length} 位學生</span></h4>
                <ArrangementTable
                  rows={byCompany[company]}
                  canEditPage={canEditPage}
                  studentName={studentName}
                  studentLangLabel={studentLangLabel}
                  onEdit={handleEdit}
                  onEditRow={setEditingRow}
                  onRemove={handleRemove}
                />
              </div>
            ))}
          </div>
        )
      )}
      {editingRow && (
        <ArrangementFieldsModal
          initial={editingRow}
          estimatedExamDate={estimatedExamDateFor(editingRow.studentId)}
          onCancel={() => setEditingRow(null)}
          onSave={handleSaveFields}
        />
      )}
    </div>
  );
}
