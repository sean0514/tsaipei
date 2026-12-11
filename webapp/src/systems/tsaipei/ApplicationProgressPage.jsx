import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { hasActiveHousingRecord } from '../../lib/housingRecords';
import { isAllowedSourceStudent, isAllowedSourceStudentIndonesia } from '../../lib/tsaipeiSourceFilter';
import { ensureVietnamStudentForTsaipeiStudent } from '../../lib/vietnamTsaipeiStudentSync';
import { ensureIndonesiaStudentForTsaipeiStudent } from '../../lib/indonesiaTsaipeiStudentSync';

async function existsForStudent(collectionName, studentId) {
  const snap = await getDocs(query(collection(db, collectionName), where('studentId', '==', studentId)));
  return !snap.empty;
}

// 比照聿見國際申辦進度追蹤系統的模式：原本只有單一「目前進度」下拉選單，
// 改成每個關卡都各自有一個日期欄位（填了日期代表這關已完成）＋備註，跟
// 進度圖示一起顯示，才看得出每個關卡實際完成的時間點。
export const MILESTONES = [
  { key: 'admittedDate', label: '學生錄取' },
  { key: 'mouSchoolDate', label: 'MOU簽署-學校端用印' },
  { key: 'mouCompanyDate', label: 'MOU簽署-企業端用印' },
  { key: 'studentDocsDate', label: '收集學生資料' },
  { key: 'companyDocsDate', label: '收集企業資料' },
  { key: 'proposalDate', label: '撰寫計劃書' },
  { key: 'companySealDate', label: '企業用印' },
  { key: 'ministryReviewDate', label: '經濟部/交通部審核' },
  { key: 'sentAbroadDate', label: '發函後寄國外' },
  { key: 'visaDate', label: '辦理簽證' },
  { key: 'housingArrangedDate', label: '住宿安排' },
  { key: 'healthCheckDate', label: '預約體檢公司' },
  { key: 'arrivalDate', label: '入台' },
];

export function milestoneNoteKey(key) {
  return `${key}Note`;
}

// 依日期回推「目前進度」：抓最後一個已經到期（日期 <= 今天）的關卡；還沒有
// 任何關卡完成就回傳 null。跟 ProgressPipeline 用同一套判斷，未來/預約日期
// 不算已完成。
export function lastCompletedMilestone(r) {
  const today = new Date().toISOString().slice(0, 10);
  let last = null;
  MILESTONES.forEach((m) => { if (r?.[m.key] && r[m.key] <= today) last = m; });
  return last;
}

const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'studentId', label: '學生ID' },
  ...MILESTONES.flatMap((m) => [m, { key: milestoneNoteKey(m.key), label: `${m.label}備註` }]),
  { key: 'notes', label: '備註' }, { key: 'confirmedClosed', label: '結案' },
];

function studentFullLabel(s) {
  if (!s) return '(已刪除)';
  if (s.chineseName && s.originalName) return `${s.chineseName}（${s.originalName}）`;
  return s.chineseName || s.originalName || '(未命名)';
}

// Ported from studentCompanyName/matchPositionLabel in apps-script/Index.html —
// used both as the group header and each row's position sub-label.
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
  const parts = [p.projectCode, p.company, m.venue].filter(Boolean);
  return parts.join(' ') || '未指定客戶';
}

// 進度圖示：只保留「最近完成的一步」到「入台」之間的步驟；都還沒開始就整條
// 鏈完整顯示。如果先把日期填成未來的時間（預約/預計日期），時間還沒到之前
// 不算「已完成」，不會影響進度顯示。
export function ProgressPipeline({ p }) {
  const today = new Date().toISOString().slice(0, 10);
  let lastDoneIdx = -1;
  MILESTONES.forEach((m, i) => { if (p?.[m.key] && p[m.key] <= today) lastDoneIdx = i; });
  const visible = lastDoneIdx === -1 ? MILESTONES : MILESTONES.slice(lastDoneIdx);
  return (
    <div className="pipeline">
      {visible.map((m, i) => (
        <span key={m.key} className={`pip-step${lastDoneIdx !== -1 && i === 0 ? ' done' : ''}`}>{m.label}</span>
      ))}
    </div>
  );
}

export default function ApplicationProgressPage() {
  const { system, role, overrides } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'applicationProgress', role, overrides);
  const { rows, loading, add, update, remove } = useCollection('tsaipei_applicationProgress');
  const { rows: students } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: positions } = useCollection('tsaipei_positions');
  const { handleExport, handleImport } = useCsvOverwrite('tsaipei_applicationProgress', CSV_FIELDS, { entityLabel: '申辦進度追蹤', requiredKeys: ['studentId'], canEdit: canEditPage });
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const [checkingHousing, setCheckingHousing] = useState(false);

  const ctx = { matches, admittedList, positions };
  const studentById = (id) => students.find((s) => s.id === id);
  const searchQuery = q.trim().toLowerCase();

  // 按過「結案」的紀錄從清單消失（資料還在，下載完整資料時仍會包含）。
  const filteredRows = rows
    .filter((r) => !r.confirmedClosed)
    .filter((r) => !searchQuery || `${studentFullLabel(studentById(r.studentId))} ${studentCompanyLabel(r.studentId, ctx)}`.toLowerCase().includes(searchQuery));
  // 先分成已入台／未入台兩大類，再各自依客戶/專案分組（跟原本一致）；入台
  // 日期如果先填成未來的日期，時間還沒到之前仍算「未入台」。
  const today = new Date().toISOString().slice(0, 10);
  const arrived = filteredRows.filter((r) => r.arrivalDate && r.arrivalDate <= today);
  const notArrived = filteredRows.filter((r) => !(r.arrivalDate && r.arrivalDate <= today));

  function groupByCompany(items) {
    const byCompany = {};
    items.forEach((r) => {
      const company = studentCompanyLabel(r.studentId, ctx);
      (byCompany[company] ||= []).push(r);
    });
    return Object.keys(byCompany).sort((a, b) => a.localeCompare(b)).map((company) => ({
      company,
      items: byCompany[company].slice().sort((a, b) =>
        studentFullLabel(studentById(a.studentId)).localeCompare(studentFullLabel(studentById(b.studentId)))
      ),
    }));
  }

  // 「學生錄取」日期異動時，同步回寫到對應的錄取名單（tsaipei_admittedList）
  // 的「錄取日期」，兩邊看到的日期才會一致（透過媒合紀錄關聯，跟
  // studentCompanyLabel 找客戶資料同一套關聯方式）。
  async function syncAdmittedDate(studentId, admittedDate) {
    const match = matches.find((m) => m.studentId === studentId);
    if (!match) return;
    const admitted = admittedList.find((a) => a.matchId === match.id);
    if (!admitted || admitted.admitDate === admittedDate) return;
    await updateDoc(doc(db, 'tsaipei_admittedList', admitted.id), { admitDate: admittedDate });
  }

  // 「辦理簽證」日期第一次填入時就先建立住宿安排空白紀錄（未安排），讓宿舍
  // 安排提早準備，不用等到學生實際入台；「入台」日期填入或改動時自動建立
  // （或更新）在台簽證追蹤的第一次入境時間、在台關懷紀錄空白紀錄，跟原本
  // Apps Script 版的 ensureInTaiwanVisaForStudent 一致，不用兩邊分別填一次。
  // 住宿安排另外也會在「新增/更新在台簽證追蹤」那一步補建一次（見
  // InTaiwanVisaPage.jsx 的 afterVisaSave），兩處都用
  // existsForStudent/hasActiveHousingRecord 檢查避免重複建立。
  // 每個連動步驟各自包一層 try/catch：任何一步失敗（例如權限、網路問題）都
  // 只在主控台記錄、彈窗提醒，不會讓後面幾個獨立的連動步驟被跳過——之前
  // 寫成一串沒有隔開的 await，只要住宿安排那步丟出例外，後面在台簽證追蹤
  // 的建立就整個不會執行，畫面上完全看不出來（沒有任何錯誤訊息），跟「編輯
  // 進度紀錄存檔後，在台簽證追蹤卻沒有顯示」的回報症狀吻合。
  async function runCascadeStep(label, fn) {
    try {
      await fn();
    } catch (err) {
      console.error(`申辦進度追蹤：${label}失敗`, err);
      alert(`${label}失敗：${err.message || err}（其他項目仍會繼續處理，請稍後手動確認或使用「核對辦理簽證學生的住宿安排/簽證追蹤」按鈕補救）`);
    }
  }

  async function handleSave(data) {
    const prevAdmittedDate = editing?.admittedDate || '';
    try {
      if (data.id) {
        const { id, ...rest } = data;
        await update(id, rest);
      } else {
        await add(data);
      }
    } catch (err) {
      alert(`存檔失敗：${err.message || err}`);
      return;
    }
    if ((data.admittedDate || '') !== prevAdmittedDate) {
      await runCascadeStep('同步錄取名單的錄取日期', () => syncAdmittedDate(data.studentId, data.admittedDate || ''));
    }
    // 下面兩段原本都加了「這次存檔有沒有改這個日期」的判斷(!prevVisaDate /
    // !== prevArrivalDate)，只在第一次填入當下觸發一次；但如果這個學生的
    // 進度紀錄是別的管道寫入已經帶有這個日期(例如元凱/印尼系統同步、CSV
    // 匯入，都不會經過這裡的 handleSave)，使用者在這個頁面打開編輯、重新
    // 存檔時，日期沒有變動，這段串連就永遠不會被觸發，造成「明明填了入台
    // 日期，在台簽證追蹤卻看不到」。改成只要這個日期有值就檢查/補齊，不
    // 要求一定要是這次存檔才改的——裡面本來就有判斷「已經有資料就不重複
    // 建立/不覆蓋已填的值」，不會因為拿掉這個條件而重複建立或洗掉既有資料。
    if (data.visaDate) {
      await runCascadeStep('建立住宿安排紀錄', async () => {
        if (!(await hasActiveHousingRecord(data.studentId))) {
          await addDoc(collection(db, 'tsaipei_housingRecords'), { studentId: data.studentId });
        }
      });
      // 進度到「辦理簽證」就先建立在台簽證追蹤空白紀錄，不用等到實際入台，
      // 讓在台簽證追蹤頁面提早看得到這位學生（見 InTaiwanVisaPage.jsx）。
      await runCascadeStep('建立在台簽證追蹤紀錄', async () => {
        if (!(await existsForStudent('tsaipei_inTaiwanVisa', data.studentId))) {
          await addDoc(collection(db, 'tsaipei_inTaiwanVisa'), { studentId: data.studentId });
        }
      });
    }
    if (data.arrivalDate) {
      // 入台日期有值就一併帶入在台簽證追蹤的「第一次入境時間」，不用兩邊
      // 分別填一次；如果在台簽證追蹤那邊已經填過第一次入境時間（可能跟
      // 這裡的入台日期不同，例如中途改簽證），就不覆蓋，尊重那邊手動填的值。
      await runCascadeStep('建立/更新在台簽證追蹤紀錄', async () => {
        const snap = await getDocs(query(collection(db, 'tsaipei_inTaiwanVisa'), where('studentId', '==', data.studentId)));
        if (snap.empty) {
          await addDoc(collection(db, 'tsaipei_inTaiwanVisa'), { studentId: data.studentId, firstEntryDate: data.arrivalDate });
        } else if (!snap.docs[0].data().firstEntryDate) {
          await updateDoc(doc(db, 'tsaipei_inTaiwanVisa', snap.docs[0].id), { firstEntryDate: data.arrivalDate });
        }
      });
      await runCascadeStep('建立在台關懷紀錄', async () => {
        if (!(await existsForStudent('tsaipei_inTaiwanCare', data.studentId))) {
          await addDoc(collection(db, 'tsaipei_inTaiwanCare'), { studentId: data.studentId, status: '良好' });
        }
      });
    }
    // 「經濟部/交通部審核」或「發函後寄國外」只要任一關有填日期（不限第一次
    // 填入——這筆進度紀錄可能是這個連動功能上線前就已經填過的舊資料，這裡
    // 刻意不比較跟存檔前的差異，每次存檔都檢查），如果學生來源(國外供應商)
    // 是元凱移工事業部/越南實習生系統那幾個 ALLOWED_SOURCE_SUPPLIERS，就
    // 自動在越南系統的「越南簽證辦理」建立一筆「辦理中」的紀錄，不用越南
    // 端的人員自己盯著這裡的進度手動建立；辦理簽證時間/簽證完成時間留給
    // 越南端的人員自己在那個頁面填寫，這裡不自動帶日期。existsForStudent
    // 檢查避免重複建立，所以每次存檔都檢查是安全的，不會建出重複紀錄。
    // 如果這兩關的日期是被改回空白（修正輸入錯誤，不是本來就沒填），對應
    // 已連動建立的「越南簽證辦理」紀錄也要移除，不留著一筆不該存在的紀錄。
    if (data.ministryReviewDate || data.sentAbroadDate) {
      await runCascadeStep('建立越南簽證辦理紀錄', async () => {
        const student = students.find((s) => s.id === data.studentId);
        if (!isAllowedSourceStudent(student)) return;
        if (!(await existsForStudent('vietnam_visaProcessing', data.studentId))) {
          await addDoc(collection(db, 'vietnam_visaProcessing'), { studentId: data.studentId, status: '辦理中' });
        }
        // 同步確保越南系統（vietnam_students）也有這位學生的對應紀錄、
        // 「越南送機行程」也有這位學生的空白紀錄（見
        // lib/vietnamTsaipeiStudentSync.js 的 ensureVietnamStudentForTsaipeiStudent）。
        await ensureVietnamStudentForTsaipeiStudent(data.studentId, student);
      });
      // 跟上面越南系統的連動是兩條各自獨立的路徑：學生來源(國外供應商)是
      // 越南那幾個 supplier 才會建越南簽證辦理紀錄，是印尼那個 supplier
      // （見 lib/tsaipeiSourceFilter.js 的 ALLOWED_SOURCE_SUPPLIERS_INDONESIA）
      // 才會建印尼辦理簽證紀錄，一個學生只會命中其中一邊，不會兩邊都連動。
      await runCascadeStep('建立印尼辦理簽證紀錄', async () => {
        const student = students.find((s) => s.id === data.studentId);
        if (!isAllowedSourceStudentIndonesia(student)) return;
        if (!(await existsForStudent('indonesia_visaProcessing', data.studentId))) {
          await addDoc(collection(db, 'indonesia_visaProcessing'), { studentId: data.studentId, status: '辦理中' });
        }
        // 同步確保印尼系統（indonesia_students）也有這位學生的對應紀錄、
        // 「印尼送機行程」也有這位學生的空白紀錄（見
        // lib/indonesiaTsaipeiStudentSync.js 的 ensureIndonesiaStudentForTsaipeiStudent）。
        await ensureIndonesiaStudentForTsaipeiStudent(data.studentId, student);
      });
    } else {
      const student = students.find((s) => s.id === data.studentId);
      if (isAllowedSourceStudent(student)) {
        await runCascadeStep('移除越南簽證辦理紀錄', () => removeLinkedVisaProcessing(
          data.studentId,
          '越南系統「越南簽證辦理」已經有這位學生的辦理簽證時間/簽證完成時間紀錄，把經濟部/交通部審核、發函後寄國外的日期都清空會連同刪除越南端的紀錄，確定要清空嗎？'
        ));
      }
      if (isAllowedSourceStudentIndonesia(student)) {
        await runCascadeStep('移除印尼辦理簽證紀錄', () => removeLinkedIndonesiaVisaProcessing(
          data.studentId,
          '印尼系統「印尼辦理簽證」已經有這位學生的辦理簽證時間/簽證完成時間紀錄，把經濟部/交通部審核、發函後寄國外的日期都清空會連同刪除印尼端的紀錄，確定要清空嗎？'
        ));
      }
    }
    setEditing(null);
  }

  // 共用：移除某位學生連動建立的「越南簽證辦理」紀錄——申辦進度整筆被
  // 刪除、或「經濟部/交通部審核」「發函後寄國外」兩關的日期都被改回空白
  // （修正輸入錯誤）時都會用到。越南端如果已經手動填了辦理簽證時間/簽證
  // 完成時間，刪除前用 confirm 提醒一次，避免誤刪越南端已經在處理中的
  // 紀錄；使用者取消就不刪除，回傳 false 讓呼叫端知道要中止後續動作。
  async function removeLinkedVisaProcessing(studentId, confirmMessage) {
    const snap = await getDocs(query(collection(db, 'vietnam_visaProcessing'), where('studentId', '==', studentId)));
    if (snap.empty) return true;
    const hasVietnamProgress = snap.docs.some((d) => d.data().visaStartDate || d.data().visaCompleteDate);
    const confirmed = !hasVietnamProgress || window.confirm(confirmMessage);
    if (!confirmed) return false;
    await runCascadeStep('刪除越南簽證辦理紀錄', async () => {
      await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, 'vietnam_visaProcessing', d.id))));
    });
    return true;
  }

  // 跟 removeLinkedVisaProcessing 是同樣邏輯的印尼版本，操作 indonesia_
  // visaProcessing，兩邊各自獨立、互不影響。
  async function removeLinkedIndonesiaVisaProcessing(studentId, confirmMessage) {
    const snap = await getDocs(query(collection(db, 'indonesia_visaProcessing'), where('studentId', '==', studentId)));
    if (snap.empty) return true;
    const hasIndonesiaProgress = snap.docs.some((d) => d.data().visaStartDate || d.data().visaCompleteDate);
    const confirmed = !hasIndonesiaProgress || window.confirm(confirmMessage);
    if (!confirmed) return false;
    await runCascadeStep('刪除印尼辦理簽證紀錄', async () => {
      await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, 'indonesia_visaProcessing', d.id))));
    });
    return true;
  }

  // 刪除這筆申辦進度紀錄時，如果曾經連動建立過「越南簽證辦理」或「印尼
  // 辦理簽證」紀錄（這個學生來源是元凱移工事業部/越南實習生系統，或印尼
  // 實習生系統），對應那筆紀錄也要一併刪除，不留著一筆對應不到進度紀錄的
  // 孤兒資料。
  async function handleDelete(id) {
    const row = rows.find((r) => r.id === id);
    const student = row && students.find((s) => s.id === row.studentId);
    if (isAllowedSourceStudent(student)) {
      const confirmed = await removeLinkedVisaProcessing(
        row.studentId,
        '越南系統「越南簽證辦理」已經有這位學生的辦理簽證時間/簽證完成時間紀錄，刪除這筆申辦進度紀錄會連同刪除越南端的紀錄，確定要刪除嗎？'
      );
      if (!confirmed) return;
    }
    if (isAllowedSourceStudentIndonesia(student)) {
      const confirmed = await removeLinkedIndonesiaVisaProcessing(
        row.studentId,
        '印尼系統「印尼辦理簽證」已經有這位學生的辦理簽證時間/簽證完成時間紀錄，刪除這筆申辦進度紀錄會連同刪除印尼端的紀錄，確定要刪除嗎？'
      );
      if (!confirmed) return;
    }
    await remove(id);
  }

  // 補救用：把目前所有「辦理簽證」日期已填的學生都檢查一次，缺住宿安排紀錄、
  // 缺在台簽證追蹤紀錄的都補上。用來修正這兩個自動連動邏輯修好之前，就已經
  // 卡在辦理簽證但沒被補到的學生（例如當時該學生已有一筆「已完成」的舊住宿
  // 紀錄被誤判為已處理）。
  async function reconcileHousingForVisaStage() {
    setCheckingHousing(true);
    try {
      const visaRows = rows.filter((r) => r.visaDate);
      let housingFixed = 0;
      let visaTrackingFixed = 0;
      // 每位學生兩個檢查各自獨立 try/catch，其中一項失敗（例如某筆資料
      // 異常）不會連累其他學生或另一項檢查被中途跳過。
      for (const r of visaRows) {
        try {
          if (!(await hasActiveHousingRecord(r.studentId))) {
            await addDoc(collection(db, 'tsaipei_housingRecords'), { studentId: r.studentId });
            housingFixed++;
          }
        } catch (err) {
          console.error('核對住宿安排失敗:', r.studentId, err);
        }
        try {
          if (!(await existsForStudent('tsaipei_inTaiwanVisa', r.studentId))) {
            await addDoc(collection(db, 'tsaipei_inTaiwanVisa'), { studentId: r.studentId });
            visaTrackingFixed++;
          }
        } catch (err) {
          console.error('核對在台簽證追蹤失敗:', r.studentId, err);
        }
      }
      alert(`檢查完成：目前共 ${visaRows.length} 位學生已填入「辦理簽證」日期，其中補上了 ${housingFixed} 筆缺少的住宿安排紀錄、${visaTrackingFixed} 筆缺少的在台簽證追蹤紀錄。`);
    } finally {
      setCheckingHousing(false);
    }
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>申辦進度追蹤</h2>
          <div className="page-desc">依客戶分類，追蹤每位學生從錄取到入台的整體申辦流程{!canEditPage && '（唯讀）'}</div>
        </div>
        <div className="row-actions">
          {canEditPage && <button className="primary" onClick={() => setEditing({})}>+ 新增進度紀錄</button>}
          {canEditPage && (
            <button onClick={reconcileHousingForVisaStage} disabled={checkingHousing}>
              {checkingHousing ? '檢查中…' : '核對辦理簽證學生的住宿安排/簽證追蹤'}
            </button>
          )}
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯（保留「學生ID」欄位）；上傳後會完全取代目前所有進度紀錄，請先下載備份再匯入。</p>}
      <input placeholder="搜尋學生或客戶" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16, width: 260 }} />
      {loading ? <p className="muted">載入中…</p> : (
        filteredRows.length === 0 ? <p className="muted">尚無進度紀錄。學生「確認錄取」後會自動建立，也可以點選「新增進度紀錄」手動加入。</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <ArrivalSection
              title="未入台"
              groups={groupByCompany(notArrived)}
              canEditPage={canEditPage}
              ctx={ctx}
              studentById={studentById}
              onEdit={setEditing}
              onRemove={handleDelete}
              onClose={(id) => update(id, { confirmedClosed: true })}
            />
            <ArrivalSection
              title="已入台"
              groups={groupByCompany(arrived)}
              canEditPage={canEditPage}
              ctx={ctx}
              studentById={studentById}
              onEdit={setEditing}
              onRemove={handleDelete}
              onClose={(id) => update(id, { confirmedClosed: true })}
            />
          </div>
        )
      )}
      {editing && (
        <ProgressFormModal
          initial={editing}
          students={students}
          onCancel={() => setEditing(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}

function ArrivalSection({ title, groups, canEditPage, ctx, studentById, onEdit, onRemove, onClose }) {
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  return (
    <div>
      <h3 style={{ margin: '0 0 12px' }}>{title} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>共 {total} 位學生</span></h3>
      {groups.length === 0 ? (
        <p className="muted">目前沒有符合的學生。</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {groups.map(({ company, items }) => (
            <div className="card" key={company}>
              <h4 style={{ marginTop: 0 }}>{company} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{items.length} 位學生</span></h4>
              {items.map((r) => (
                <div key={r.id} className="progress-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{studentFullLabel(studentById(r.studentId))}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{studentCompanyLabel(r.studentId, ctx)}</div>
                    </div>
                    {canEditPage && (
                      <div className="row-actions">
                        <button onClick={() => onEdit(r)}>編輯</button>
                        <button className="danger" onClick={() => onRemove(r.id)}>刪除</button>
                        <button onClick={() => onClose(r.id)}>結案</button>
                      </div>
                    )}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <ProgressPipeline p={r} />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ProgressFormModal({ initial, students, onCancel, onSave }) {
  const [form, setForm] = useState(initial);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? '編輯進度紀錄' : '新增進度紀錄'}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <label>
            學生
            <select required disabled={!!initial.id} value={form.studentId || ''} onChange={(e) => setForm({ ...form, studentId: e.target.value })} style={{ marginBottom: 16 }}>
              <option value="" disabled>請選擇學生</option>
              {students.map((s) => <option key={s.id} value={s.id}>{studentFullLabel(s)}</option>)}
            </select>
          </label>

          <h4 style={{ marginTop: 0 }}>申辦流程</h4>
          <div className="form-grid">
            {MILESTONES.map((m) => (
              <div key={m.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label>
                  {m.label}
                  <input type="date" value={form[m.key] || ''} onChange={(e) => setForm({ ...form, [m.key]: e.target.value })} />
                </label>
                <input placeholder="備註" value={form[milestoneNoteKey(m.key)] || ''} onChange={(e) => setForm({ ...form, [milestoneNoteKey(m.key)]: e.target.value })} />
              </div>
            ))}
          </div>

          <h4 style={{ marginTop: 20 }}>進度圖示</h4>
          <ProgressPipeline p={form} />

          <label>
            備註
            <textarea rows={3} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} style={{ marginTop: 16, marginBottom: 16 }} />
          </label>
          <div className="row-actions">
            <button type="submit" className="primary">儲存</button>
            <button type="button" onClick={onCancel}>取消</button>
          </div>
        </form>
      </div>
    </div>
  );
}
