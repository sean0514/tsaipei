import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';

const PAYER_OPTIONS = ['', '廠商', '學生', '鈞羽'];
const BILLER_OPTIONS = ['', '廠商', '學生'];

// 直接編輯的欄位（日期/數字/文字），依序顯示；是否報考/是否繳費是勾選框、
// 付款人/請款人是下拉選單，各自另外處理。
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

function ArrangementTable({ rows, canEditPage, studentName, studentLangLabel, onEdit, onRemove }) {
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
                <td key={f.key}>
                  {canEditPage ? (
                    <input type={f.type} defaultValue={r[f.key] || ''} onBlur={(e) => onEdit(r.id, { [f.key]: e.target.value })} style={{ width: f.type === 'date' ? 130 : f.type === 'number' ? 80 : 110 }} />
                  ) : (r[f.key] || '—')}
                </td>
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
                  <button className="danger" onClick={() => onRemove(r.id)}>刪除</button>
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

export default function LangExamArrangementPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'langExamArrangement', role, overrides);
  const { rows, loading, update, remove } = useCollection('tsaipei_langExamArrangements');
  const { rows: students } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: positions } = useCollection('tsaipei_positions');
  const [q, setQ] = useState('');
  const { handleExport, handleImport } = useCsvOverwrite('tsaipei_langExamArrangements', CSV_FIELDS, { entityLabel: '語文測驗安排', requiredKeys: ['studentId'], canEdit: canEditPage });

  const ctx = { matches, admittedList, positions };
  const studentName = (id) => { const s = students.find((x) => x.id === id); return s?.chineseName || s?.originalName || '(未知)'; };
  // 語文等級(A1 含以下，或還沒填等級)才需要安排考試；一旦學生資料的等級
  // 改成 A2 以上，就代表語言能力已達標，自動從這個頁面消失，不用手動刪除。
  const needsExam = (id) => {
    const s = students.find((x) => x.id === id);
    const level = s?.langProofLevel || '';
    return level !== 'A2' && level !== 'B1';
  };
  const studentLangLabel = (id) => {
    const s = students.find((x) => x.id === id);
    const label = [s?.langProofType, s?.langProofLevel].filter(Boolean).join(' ');
    return label || '—';
  };

  // 補跑：「學生資料」裡語文等級是 A1(含以下)或還沒填的學生，自動在這裡
  // 補一筆安排紀錄(初次只有 studentId，其餘欄位留白待填)；不會重複建立。
  useEffect(() => {
    if (!canEditPage) return;
    const existingStudentIds = new Set(rows.map((r) => r.studentId));
    students.forEach((s) => {
      if (existingStudentIds.has(s.id)) return;
      const level = s.langProofLevel || '';
      if (level === 'A2' || level === 'B1') return;
      addDoc(collection(db, 'tsaipei_langExamArrangements'), { studentId: s.id });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, students, canEditPage]);

  const searchQuery = q.trim().toLowerCase();
  const visible = rows.filter((r) => needsExam(r.studentId) && (!searchQuery || `${studentName(r.studentId)} ${studentCompanyLabel(r.studentId, ctx)}`.toLowerCase().includes(searchQuery)));

  const byCompany = {};
  visible.forEach((r) => {
    const company = studentCompanyLabel(r.studentId, ctx);
    (byCompany[company] ||= []).push(r);
  });
  const companies = Object.keys(byCompany).sort((a, b) => a.localeCompare(b));

  function handleEdit(id, patch) {
    update(id, patch);
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>語文測驗安排</h2>
          <div className="page-desc">依實習單位分類；「學生資料」語文能力證明等級 A1(含以下)或還沒填等級的學生會自動列入，改成 A2 以上代表已達標、自動從清單消失；每一欄都可以直接編輯{!canEditPage && '（唯讀）'}</div>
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
                  onRemove={remove}
                />
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
