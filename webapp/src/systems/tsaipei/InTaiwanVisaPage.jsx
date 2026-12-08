import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection, getDocs, query, updateDoc, doc, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { hasActiveHousingRecord } from '../../lib/housingRecords';

async function existsForStudent(collectionName, studentId) {
  const snap = await getDocs(query(collection(db, collectionName), where('studentId', '==', studentId)));
  return !snap.empty;
}

// 學生第一次入境後固定要收的三筆費用，自動帶入日常支出申請待審核清單，
// 不用每次手動新增。依項目名稱比對是否已經存在來避免每次存檔都重複建立。
const FIRST_ENTRY_EXPENSE_ITEMS = [
  { item: '寢具費用', amount: 480 },
  { item: '鑰匙費用', amount: 300 },
  { item: '體檢費用', amount: 300 },
];

// 回傳這次實際新增了幾筆，給「補建立入境費用」按鈕統計用。
async function ensureFirstEntryExpenses(studentId, firstEntryDate) {
  if (!studentId || !firstEntryDate) return 0;
  const snap = await getDocs(query(collection(db, 'tsaipei_dailyExpenseApplications'), where('studentId', '==', studentId)));
  const existingItems = new Set(snap.docs.map((d) => d.data().item));
  let created = 0;
  for (const { item, amount } of FIRST_ENTRY_EXPENSE_ITEMS) {
    if (existingItems.has(item)) continue;
    // eslint-disable-next-line no-await-in-loop
    await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), {
      studentId, item, amount, type: '收入', status: '待審核', date: firstEntryDate, currency: '台幣',
    });
    created += 1;
  }
  return created;
}

// Ported from addInTaiwanVisa/updateInTaiwanVisa/syncStudentDatesFromVisa_ in
// apps-script/Code.gs: every save also makes sure the student has an
// InTaiwanCare and HousingRecords row, and pushes the entry/exit dates back
// onto the student record (the Students list/dashboard read from there).
async function afterVisaSave(studentId, row) {
  if (!studentId) return;
  if (!(await existsForStudent('tsaipei_inTaiwanCare', studentId))) {
    await addDoc(collection(db, 'tsaipei_inTaiwanCare'), { studentId, status: '良好' });
  }
  if (!(await hasActiveHousingRecord(studentId))) {
    await addDoc(collection(db, 'tsaipei_housingRecords'), { studentId });
  }
  if (row.firstEntryDate) {
    await ensureFirstEntryExpenses(studentId, row.firstEntryDate);
  }
  await updateDoc(doc(db, 'tsaipei_students', studentId), {
    firstEntryDate: row.firstEntryDate || '',
    firstExitDate: row.firstExitDate || '',
    secondEntryDate: row.secondEntryDate || '',
    secondExitDate: row.secondExitDate || '',
  });
}

// 體檢/送工地點/航班等欄位已經移到「預計入台/離台」頁各自的編輯視窗維護
// （同一個 tsaipei_inTaiwanVisa 集合，只是那邊欄位名稱是 ARRIVAL_EXTRA_FIELDS/
// DEPARTURE_EXTRA_FIELDS），這裡的簽證追蹤列表/編輯視窗不用重複顯示。
const FIELDS = [
  { key: 'firstEntryDate', label: '第一次入台時間', type: 'date' },
  // 自動帶入對應那次的入台時間，但允許手動改成不同的日期(例如入境後過了
  // 幾天才實際到職)；客戶請款計算的「到職日」改用這兩個欄位計算，跟實際
  // 簽證入境時間脫鉤。
  { key: 'internshipStartDate1', label: '實習開始1', type: 'date' },
  { key: 'firstExitDate', label: '第一次離台時間', type: 'date' },
  { key: 'visaRenewalDate', label: '在台換發簽證', type: 'date' },
  { key: 'secondEntryDate', label: '第二次入台時間', type: 'date' },
  { key: 'internshipStartDate2', label: '實習開始2', type: 'date' },
  { key: 'secondExitDate', label: '第二次離台時間', type: 'date' },
  { key: 'visaRenewalDate2', label: '在台換發簽證2', type: 'date' },
];
const CSV_FIELDS = [{ key: 'id', label: 'ID' }, { key: 'studentId', label: '學生ID' }, ...FIELDS, { key: 'confirmedDeparture', label: '確認離台' }];

// 在台換發簽證/在台換發簽證2 是否已完成(visaRenewalDone/visaRenewalDone2)
// 在「客服未完成事項」頁面勾選，這裡只依完成狀態把日期標色：已完成綠色、
// 未完成黃色提醒要注意，沒填日期就不標色；不在這裡的編輯表單重複開放
// 勾選，跟「已體檢/已送工」欄位移到「預計入台/離台」頁維護同一套做法。
const RENEWAL_DONE_FIELD = { visaRenewalDate: 'visaRenewalDone', visaRenewalDate2: 'visaRenewalDone2' };

// Ported from studentProjectCompanyKey/matchPositionLabel in apps-script/Index.html.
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

const LANG_PAYER_OPTIONS = ['', '學生', '廠商', '鈞羽'];

function VisaTable({ rows, canEditPage, studentName, studentLangLevel, onEdit, onRemove, onToggleDeparture, onEditLang }) {
  return (
    <div className="table-wrap sticky-header">
      <table>
        <thead>
          <tr>
            <th>學生</th><th>語言等級</th><th>報考時間</th><th>費用</th><th>付款人</th><th>請款人</th><th>成績公告時間</th>
            {FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}<th>確認離台</th>{canEditPage && <th></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const lang = studentLangLevel(r.studentId);
            const langEditable = canEditPage && lang.needsExam;
            return (
              <tr key={r.id}>
                <td>{studentName(r.studentId)}</td>
                <td>{lang.label ? <span className={`tag ${lang.cls}`}>{lang.label}</span> : '—'}</td>
                <td>
                  {langEditable ? (
                    <input type="date" defaultValue={lang.examDate} onBlur={(e) => onEditLang(r.studentId, 'langProofExamDate', e.target.value)} style={{ width: 130 }} />
                  ) : (lang.needsExam ? (lang.examDate || '—') : '')}
                </td>
                <td>
                  {langEditable ? (
                    <input type="number" defaultValue={lang.fee} onBlur={(e) => onEditLang(r.studentId, 'langProofFee', e.target.value)} style={{ width: 80 }} />
                  ) : (lang.needsExam ? (lang.fee ? Number(lang.fee).toLocaleString() : '—') : '')}
                </td>
                <td>
                  {langEditable ? (
                    <select defaultValue={lang.payer} onBlur={(e) => onEditLang(r.studentId, 'langProofFeePayer', e.target.value)}>
                      {LANG_PAYER_OPTIONS.map((o) => <option key={o} value={o}>{o || '請選擇'}</option>)}
                    </select>
                  ) : (lang.needsExam ? (lang.payer || '—') : '')}
                </td>
                <td>
                  {langEditable ? (
                    <input type="text" defaultValue={lang.biller} onBlur={(e) => onEditLang(r.studentId, 'langProofFeeBiller', e.target.value)} style={{ width: 90 }} />
                  ) : (lang.needsExam ? (lang.biller || '—') : '')}
                </td>
                <td>
                  {langEditable ? (
                    <input type="date" defaultValue={lang.resultDate} onBlur={(e) => onEditLang(r.studentId, 'langProofResultDate', e.target.value)} style={{ width: 130 }} />
                  ) : (lang.needsExam ? (lang.resultDate || '—') : '')}
                </td>
                {FIELDS.map((f) => {
                  const doneField = RENEWAL_DONE_FIELD[f.key];
                  if (doneField && r[f.key]) {
                    return <td key={f.key}><span className={`tag ${r[doneField] ? 'tag-green' : 'tag-amber'}`}>{r[f.key]}</span></td>;
                  }
                  return <td key={f.key}>{r[f.key] || '—'}</td>;
                })}
                <td>
                  {canEditPage ? (
                    <input type="checkbox" checked={!!r.confirmedDeparture} onChange={(e) => onToggleDeparture(r.id, e.target.checked)} />
                  ) : (r.confirmedDeparture ? '是' : '否')}
                </td>
                {canEditPage && (
                  <td>
                    <div className="row-actions">
                      <button onClick={() => onEdit(r)}>編輯</button>
                      <button className="danger" onClick={() => onRemove(r.id)}>刪除</button>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
          {rows.length === 0 && <tr><td colSpan={FIELDS.length + 7 + (canEditPage ? 2 : 1)} className="muted">沒有資料</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function InTaiwanVisaPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'inTaiwanVisa', role, overrides);
  const { rows, loading, update, remove } = useCollection('tsaipei_inTaiwanVisa');
  const { rows: students, update: updateStudent } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: positions } = useCollection('tsaipei_positions');
  const [editing, setEditing] = useState(null);
  const [showDeparted, setShowDeparted] = useState(false);
  const [q, setQ] = useState('');
  const [backfilling, setBackfilling] = useState(false);
  const { handleExport, handleImport } = useCsvOverwrite('tsaipei_inTaiwanVisa', CSV_FIELDS, { entityLabel: '在台簽證追蹤', requiredKeys: ['studentId'], canEdit: canEditPage });

  const ctx = { matches, admittedList, positions };
  const studentName = (id) => { const s = students.find((x) => x.id === id); return s?.chineseName || s?.originalName || '(未知)'; };
  // 語言等級取自「學生資料」的語言能力證明類別+等級(例如「華語 B1」)，
  // 不另外在這裡重複維護一份——學生資料改了，這裡自動跟著變。A1(含)以下
  // 標黃色提醒要注意，A2(含)以上標淺綠色；報考時間/費用/成績公告時間
  // 只有A1(含)以下(含還沒填等級)才需要顯示，A2以上代表語言能力證明已經
  // 達標，不用再管報考這件事，欄位就不顯示。
  const studentLangLevel = (id) => {
    const s = students.find((x) => x.id === id);
    const level = s?.langProofLevel || '';
    const label = [s?.langProofType, level].filter(Boolean).join(' ');
    const cls = level === 'A1' ? 'tag-amber' : (level === 'A2' || level === 'B1') ? 'tag-green' : '';
    const needsExam = level !== 'A2' && level !== 'B1';
    return {
      label, cls, needsExam,
      examDate: s?.langProofExamDate || '',
      fee: s?.langProofFee || '',
      payer: s?.langProofFeePayer || '',
      biller: s?.langProofFeeBiller || '',
      resultDate: s?.langProofResultDate || '',
    };
  };
  const searchQuery = q.trim().toLowerCase();
  const visible = rows.filter((r) => (showDeparted || r.confirmedDeparture !== true) && (!searchQuery || `${studentName(r.studentId)} ${studentCompanyLabel(r.studentId, ctx)}`.toLowerCase().includes(searchQuery)));

  // 已離台：第二次離台時間已到期（今天或之前）就自動歸類，不用手動維護；
  // 在台中：其餘的，依客戶分類顯示。
  const today = new Date().toISOString().slice(0, 10);
  const departed = visible.filter((r) => r.secondExitDate && r.secondExitDate <= today);
  const inTaiwan = visible.filter((r) => !(r.secondExitDate && r.secondExitDate <= today));

  const byCompany = {};
  inTaiwan.forEach((r) => {
    const company = studentCompanyLabel(r.studentId, ctx);
    (byCompany[company] ||= []).push(r);
  });
  const companies = Object.keys(byCompany).sort((a, b) => a.localeCompare(b));

  // 實習開始1/2 各自對應第一次/第二次入台時間，分開帶各自的預設值，不像
  // 之前單一欄位互相退回。舊欄位 internshipStartDate(改版前的單一「實習
  // 開始日期」)如果已經有值，優先拿來當實習開始1的預設值，保留改版前
  // 手動填過的資料，而不是被第一次入台時間蓋掉。
  function defaultDatesFor(row) {
    return {
      internshipStartDate1: row.internshipStartDate || row.firstEntryDate || '',
      internshipStartDate2: row.secondEntryDate || '',
    };
  }

  // 報考時間/費用/付款人/請款人/成績公告時間在這個頁面直接編輯，實際存放
  // 在「學生資料」對應欄位上（這裡只是依簽證追蹤分組顯示），存檔時直接寫回
  // 學生資料，兩邊自動同步，不用另外跑一次「學生資料」頁面維護。
  function handleEditLang(studentId, field, value) {
    if (!studentId) return;
    updateStudent(studentId, { [field]: value });
  }

  // 補跑：實習開始1/2 這兩個欄位是後來才加的(原本只有單一「實習開始
  // 日期」)，每次打開這個頁面，對還空著的紀錄自動補上對應的預設值；
  // 已經手動填過的欄位不會被覆蓋。
  useEffect(() => {
    if (!canEditPage) return;
    rows.forEach((r) => {
      const defaults = defaultDatesFor(r);
      const patch = {};
      if (defaults.internshipStartDate1 && !r.internshipStartDate1) patch.internshipStartDate1 = defaults.internshipStartDate1;
      if (defaults.internshipStartDate2 && !r.internshipStartDate2) patch.internshipStartDate2 = defaults.internshipStartDate2;
      if (Object.keys(patch).length) update(r.id, patch);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, canEditPage]);

  async function handleSave(data) {
    const { id, ...rest } = data;
    const defaults = defaultDatesFor(rest);
    if (defaults.internshipStartDate1 && !rest.internshipStartDate1) rest.internshipStartDate1 = defaults.internshipStartDate1;
    if (defaults.internshipStartDate2 && !rest.internshipStartDate2) rest.internshipStartDate2 = defaults.internshipStartDate2;
    await update(id, rest);
    await afterVisaSave(rest.studentId, rest);
    setEditing(null);
  }

  // 補建立入境費用：掃過所有已經有「第一次入台時間」的學生，把先前（這個
  // 功能上線以前）就已經入境、所以沒有自動帶入過的三筆費用一次補齊。
  async function handleBackfillFirstEntryExpenses() {
    const targets = rows.filter((r) => r.studentId && r.firstEntryDate);
    if (!targets.length) { alert('目前沒有已填寫第一次入台時間的學生。'); return; }
    if (!window.confirm(`即將檢查 ${targets.length} 位已填第一次入台時間的學生，幫還沒有寢具/鑰匙/體檢費用紀錄的人補上，確定要繼續嗎？`)) return;
    setBackfilling(true);
    try {
      let studentsCreated = 0;
      let itemsCreated = 0;
      for (const r of targets) {
        // eslint-disable-next-line no-await-in-loop
        const created = await ensureFirstEntryExpenses(r.studentId, r.firstEntryDate);
        if (created > 0) { studentsCreated += 1; itemsCreated += created; }
      }
      alert(studentsCreated > 0 ? `已幫 ${studentsCreated} 位學生補上共 ${itemsCreated} 筆費用。` : '所有學生都已經有這三筆費用了，沒有需要補的。');
    } catch (err) {
      alert(`補建立失敗：${err.message || err}`);
    } finally {
      setBackfilling(false);
    }
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>在台簽證追蹤</h2>
          <div className="page-desc">依在台中／已離台分類，在台中的學生再依客戶分組；「已離台」在第二次離台時間到期後自動列入；「確認離台」改回手動勾選(勾選後預設從清單隱藏，可用「顯示已確認離台」切換看回來)；填寫第一次入台時間後會自動帶入「實習開始1」、填寫第二次入台時間後會自動帶入「實習開始2」(都可手動改)，並在日常支出申請待審核清單帶入寢具費用480/鑰匙費用300/體檢費用300（類型=收入）；「語言等級」直接帶入「學生資料」的語言能力證明類別+等級，不用在這裡重複填(A1以下標黃色、A2以上標淺綠色)；「報考時間/費用/付款人/請款人/成績公告時間」也是帶入學生資料的對應欄位、可在這裡直接編輯，存檔後會同步寫回「學生資料」，只有A1(含)以下或還沒填等級的學生才會顯示，A2以上代表語言能力已達標，這五欄就不顯示；「在台換發簽證/在台換發簽證2」是否完成要到「客服未完成事項」頁面勾選，完成顯示綠色、未完成顯示黃色提醒要注意，沒填日期不標色{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          <label className="muted"><input type="checkbox" checked={showDeparted} onChange={(e) => setShowDeparted(e.target.checked)} /> 顯示已確認離台</label>
          {canEditPage && <button disabled={backfilling} onClick={handleBackfillFirstEntryExpenses}>{backfilling ? '補建立中…' : '補建立入境費用'}</button>}
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「學生ID」欄位）；上傳後會完全取代目前所有在台簽證追蹤資料，請先下載備份再匯入。</p>}
      <input placeholder="搜尋學生或客戶" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16, width: 260 }} />
      {loading ? <p className="muted">載入中…</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div>
            <h3 style={{ margin: '0 0 12px' }}>在台中 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {inTaiwan.length} 位學生</span></h3>
            {companies.length === 0 ? <p className="muted">目前沒有在台中的學生。</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {companies.map((company) => (
                  <div className="card" key={company}>
                    <h4 style={{ marginTop: 0 }}>{company} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{byCompany[company].length} 位學生</span></h4>
                    <VisaTable
                      rows={byCompany[company]}
                      canEditPage={canEditPage}
                      studentName={studentName}
                      studentLangLevel={studentLangLevel}
                      onEdit={setEditing}
                      onRemove={remove}
                      onToggleDeparture={(id, checked) => update(id, { confirmedDeparture: checked })}
                      onEditLang={handleEditLang}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <h3 style={{ margin: '0 0 12px' }}>已離台 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {departed.length} 位學生</span></h3>
            <div className="card">
              <VisaTable
                rows={departed}
                canEditPage={canEditPage}
                studentName={studentName}
                studentLangLevel={studentLangLevel}
                onEdit={setEditing}
                onRemove={remove}
                onToggleDeparture={(id, checked) => update(id, { confirmedDeparture: checked })}
                onEditLang={handleEditLang}
              />
            </div>
          </div>
        </div>
      )}
      {editing && <VisaFormModal initial={editing} onCancel={() => setEditing(null)} onSave={handleSave} />}
    </div>
  );
}

function VisaFormModal({ initial, onCancel, onSave }) {
  const [form, setForm] = useState(initial);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>編輯在台簽證追蹤</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <label key={f.key}>
                {f.label}
                {f.options ? (
                  <select value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                    {f.options.map((o) => <option key={o} value={o}>{o || '請選擇'}</option>)}
                  </select>
                ) : (
                  <input type={f.type} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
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
