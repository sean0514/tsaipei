import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { addDoc, collection } from 'firebase/firestore';
import { db } from '../../firebase';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import ImportExportButtons from '../../components/ImportExportButtons';
import { useCsvOverwrite } from '../../lib/useCsvOverwrite';
import { exportEntityCSV } from '../../lib/csv';
import { NOT_BILLABLE, dailyExpenseAmountTwd } from '../../lib/bonus';
import { tsaipeiIdOf } from '../../lib/vietnamTsaipeiStudentSync';
import { t } from '../../lib/i18n';

function currentMonthStr() {
  return new Date().toISOString().slice(0, 7);
}

// 幣別不是台幣時，列表金額欄位額外顯示換算後的台幣金額，方便直接確認
// 同步到境外生系統那邊損益/請款計算會用到的數字對不對。
function amountDisplay(r) {
  if (!r.amount) return '—';
  const base = `${r.currency || CURRENCIES[0]} ${Number(r.amount).toLocaleString()}`;
  if (!r.currency || r.currency === CURRENCIES[0]) return base;
  return `${base}（台幣 ${dailyExpenseAmountTwd(r).toLocaleString()}）`;
}

const STATUSES = ['待審核', '已核准', '已匯款', '退回'];

// 項目名稱包含「押金」的支出類紀錄會自動列進「押金追蹤」頁面(境外生
// 實習系統才有這個頁面，越南系統目前沒有複製這一塊，這裡只是保留同一套
// 固定選項，避免工作人員自行輸入時打成不同的字串)。複製自
// systems/tsaipei/DailyExpenseApplicationPage.jsx，刻意不複製「在台簽證
// 追蹤」頁面學生第一次入境後自動帶入寢具費用/鑰匙費用/體檢費用這三筆
// 固定收入紀錄的機制——越南系統的入境日期是讀境外生系統的資料（見
// lib/vietnamTsaipeiStudentSync.js 的 vietnamInTaiwanVisaShim），這三筆
// 本來就已經會在境外生系統那邊自動建立，越南系統不用再重複建一次。
const ITEM_OPTIONS = ['體檢費', '機票費', '車資費用', '宿舍押金', '宿舍設備', '水費', '電費', '瓦斯費'];
const ITEM_CUSTOM = '__custom__';

// 比境外生系統多一個「越南盾」幣別選項。
const CURRENCIES = ['台幣', '美金', '越南盾'];

// 「鈞羽發票」改成「元凱發票」——鈞羽是境外生實習系統那邊的公司，這裡是
// 元凱（越南系統）自己開立的發票。
const INVOICE_OPTIONS = ['元凱發票', '供應商發票', '無須發票'];

// 是否收到發票：跟上面「是否開立發票」(誰開立)是不同的東西，這個是會計
// 實際有沒有收到那張發票(或確認根本不需要發票)，核准前一定要先勾選過，
// 避免已核准、甚至已匯款之後才發現發票沒收到，事後難以追查。
const INVOICE_RECEIVED_OPTIONS = ['是', '否', '無發票'];
// 類型=收入的申請(錢是公司收進來，不是公司花出去，不會有對應的發票可以
// 收)不用勾選這個欄位也能核准；支出類才需要。
function canApproveInvoice(r) { return r.type === '收入' || !!r.invoiceReceived; }

const TYPES = ['支出', '收入'];
const DORM_ITEM = '宿舍設備';

// 須請款的對象除了學生自己媒合的實習單位，另外多一個「鈞羽有限公司」
// 選項——境外生實習系統(tsaipei)自己的公司。選這個代表這筆費用要跟
// 境外生系統那邊請款，存檔時會同步在境外生系統的「日常支出申請」
// (tsaipei_dailyExpenseApplications) 建立一筆對應紀錄（見 handleSave 的
// syncToTsaipei），不用越南端的人員自己再手動登入境外生系統建一次。
const JUNYU_COMPANY = '鈞羽有限公司';

// 已核准/已匯款之後，只有主管、會計人員（跟一律放行的系統管理員）能再改
// 狀態/編輯/刪除，避免已經核准過的申請被其他角色隨便改掉。
const LOCKED_STATUSES = ['已核准', '已匯款'];
const LOCKED_EDIT_ROLES = ['系統管理員', '主管', '會計人員'];
// 已匯款之後的「封存」比結案更進一步、通常代表這筆錢真的已經對過帳，
// 只開放財務人員（跟系統管理員）能按，比 LOCKED_EDIT_ROLES 更嚴格。
const ARCHIVE_ROLES = ['系統管理員', '財務人員'];

const FIELDS = [
  { key: 'applicant', label: '申請人' },
  { key: 'billToCompany', label: '須請款(實習單位)' },
  { key: 'studentId', label: '學生姓名' },
  { key: 'item', label: '項目' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'purpose', label: '用途說明', required: true },
  { key: 'amount', label: '金額', type: 'number' },
  { key: 'twdAmount', label: '台幣金額(幣別非台幣時填，損益/請款計算需要台幣金額才能算進去)', type: 'number' },
  { key: 'invoiceType', label: '是否開立發票' },
  { key: 'invoiceReceived', label: '是否收到發票' },
  { key: 'notes', label: '備註' },
];

const CSV_FIELDS = [
  { key: 'id', label: 'ID' }, { key: 'type', label: '類型' }, ...FIELDS, { key: 'dormId', label: '宿舍ID' },
  { key: 'currency', label: '幣別' }, { key: 'status', label: '審核狀態' }, { key: 'confirmedClosed', label: '結案' }, { key: 'archived', label: '封存' },
];

// 選了「須請款(實習單位)」是鈞羽有限公司，存檔時同步在境外生實習系統的
// 「日常支出申請」建一筆對應紀錄：這筆是越南端要跟境外生系統請款，到了
// 境外生系統那邊就只是一筆單純的支出，不用再對外請款一次，所以同步過去
// 的那筆「須請款(實習單位)」固定存「不須請款」；學生如果有對應的境外生
// 學生 id 就一併帶過去，沒有就留空（這筆紀錄本身還是看得到、對得到帳，
// 只是少了學生關聯）。
async function syncToTsaipei(payload, students) {
  const student = students.find((s) => s.id === payload.studentId);
  const tsaipeiStudentId = tsaipeiIdOf(student) || '';
  const ref = await addDoc(collection(db, 'tsaipei_dailyExpenseApplications'), {
    type: payload.type || '支出',
    applicant: payload.applicant || '',
    billToCompany: NOT_BILLABLE,
    studentId: tsaipeiStudentId,
    item: payload.item || '',
    date: payload.date || '',
    purpose: `${payload.purpose || ''}（越南系統同步建立）`,
    amount: Number(payload.amount) || 0,
    twdAmount: Number(payload.twdAmount) || 0,
    currency: payload.currency || CURRENCIES[0],
    invoiceType: payload.invoiceType || '',
    invoiceReceived: payload.invoiceReceived || '',
    notes: payload.notes || '',
    status: '待審核',
  });
  return ref.id;
}

export default function DailyExpenseApplicationPage() {
  const { system, role, overrides, lang } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'dailyExpenseApplication', role, overrides);
  const { rows, loading, add, update, remove } = useCollection('vietnam_dailyExpenseApplications');
  const { rows: users } = useCollection('vietnam_users');
  const { rows: positions } = useCollection('vietnam_positions');
  const { rows: students } = useCollection('vietnam_students');
  const { rows: matches } = useCollection('vietnam_matches');
  const { rows: dormitories } = useCollection('vietnam_dormitories');
  const { rows: tsaipeiRows } = useCollection('tsaipei_dailyExpenseApplications');
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('全部');
  const [month, setMonth] = useState(currentMonthStr());
  const [showClosed, setShowClosed] = useState(false);
  const { handleExport, handleImport } = useCsvOverwrite('vietnam_dailyExpenseApplications', CSV_FIELDS, { entityLabel: '日常支出申請', requiredKeys: ['purpose'], canEdit: canEditPage });

  const studentName = (id) => { const s = students.find((x) => x.id === id); return s?.chineseName || s?.originalName || ''; };
  const dormName = (id) => dormitories.find((d) => d.id === id)?.name || '';
  const canModify = (r) => canEditPage && (!LOCKED_STATUSES.includes(r.status) || LOCKED_EDIT_ROLES.includes(role));
  const canArchive = () => canEditPage && ARCHIVE_ROLES.includes(role);

  function handleDownloadMonth() {
    const monthRows = rows.filter((r) => (r.date || '').slice(0, 7) === month);
    exportEntityCSV(monthRows, CSV_FIELDS, `日常支出申請_${month}`);
  }

  const searchQuery = q.trim().toLowerCase();
  const filtered = rows
    .filter((r) => !r.confirmedClosed && !r.archived)
    .filter((r) => typeFilter === '全部' || (r.type || '支出') === typeFilter)
    .filter((r) => !searchQuery || `${r.applicant || ''} ${r.item || ''} ${r.purpose || ''}`.toLowerCase().includes(searchQuery));
  const groups = { 待審核: [], 已核准: [], 已匯款: [], 退回: [] };
  filtered.forEach((r) => groups[STATUSES.includes(r.status) ? r.status : '待審核'].push(r));
  STATUSES.forEach((s) => groups[s].sort((a, b) => (b.date || '').localeCompare(a.date || '')));

  // 結案/封存後從上面分類清單隱藏，但不是完全查不到——「顯示已結案/封存」
  // 收合區塊點開才會渲染，不用下載完整資料 CSV 再自己篩選。
  const closedList = rows.filter((r) => r.confirmedClosed || r.archived).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  async function handleSave(data) {
    try {
      if (data.id) {
        const { id, ...rest } = data;
        Object.keys(rest).forEach((k) => { if (rest[k] === undefined) rest[k] = ''; });
        await update(id, rest);
      } else {
        const payload = { status: '待審核', currency: CURRENCIES[0], type: '支出', ...data };
        // 未操作過的下拉選單（例如使用者沒點「學生姓名」）在 form state 裡
        // 會停留在 undefined（value={form.x || ''} 只是顯示用的 fallback，
        // 不會寫回 state），Firestore 的 addDoc 不接受 undefined 欄位值，
        // 要在存檔前統一補成空字串。
        Object.keys(payload).forEach((k) => { if (payload[k] === undefined) payload[k] = ''; });
        const ref = await add(payload);
        if (payload.billToCompany === JUNYU_COMPANY) {
          const tsaipeiId = await syncToTsaipei(payload, students);
          // 記住對應的境外生系統紀錄 id，之後靠這個 id 自動比對、單向帶回
          // 境外生系統那邊的審核狀態（見下面的 useEffect）。
          await update(ref.id, { syncedTsaipeiExpenseId: tsaipeiId });
        }
      }
      setEditing(null);
    } catch (err) {
      alert(`${t('存檔失敗', lang)}：${err.message || err}`);
    }
  }

  // 建立時選「鈞羽有限公司」同步出去的紀錄，境外生系統那邊之後的審核/
  // 退回/匯款狀態單向帶回來這裡（不會反過來把這裡的狀態推過去），省得
  // 越南端的人要登入兩邊分別點狀態；一旦這裡的狀態被手動改過（跟境外生
  // 那邊的最新狀態不一樣），境外生那邊的狀態一變就會蓋過來，所以兩邊的
  // 狀態请以境外生系統那筆為準，越南這邊不用再手動調整。
  // canEditPage 剛載入時可能還沒算出最新值（role/overrides 稍後才到），
  // 一定要放進依賴陣列：不然 effect 只會用第一次 render 算出的舊值判斷，
  // 之後 canEditPage 變成 true 也不會重新執行，這筆同步就永遠卡住、要等
  // rows 或 tsaipeiRows 剛好再變一次才會補跑。
  useEffect(() => {
    if (!canEditPage) return;
    rows.forEach((r) => {
      if (!r.syncedTsaipeiExpenseId) return;
      const src = tsaipeiRows.find((tr) => tr.id === r.syncedTsaipeiExpenseId);
      if (src && src.status && src.status !== r.status) {
        update(r.id, { status: src.status }).catch((err) => console.error('同步境外生系統狀態失敗', r.id, err));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, tsaipeiRows, canEditPage]);

  function handleDuplicate(r) {
    const { id, status, ...rest } = r;
    setEditing({ ...rest });
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>{t('日常支出申請', lang)}</h2>
          <div className="page-desc">{t('依待審核／已核准／已匯款／退回分類；須請款(實習單位)選「鈞羽有限公司」存檔時會同步在境外生實習系統建立一筆對應紀錄，之後境外生系統那邊的審核狀態會單向自動帶回這裡（不會反過來同步過去，請以境外生系統那筆為準）；類型=支出的申請「是否收到發票」要先勾選(是/否/無發票)才能核准(類型=收入不用勾選)；已核准的申請可以按「結案」歸檔，已匯款的申請可以按「封存」歸檔（僅財務人員／系統管理員），結案或封存後從列表隱藏（資料還在，下載完整資料時仍會包含）', lang)}{!canEditPage && `（${t('唯讀', lang)}）`}</div>
        </div>
        <div className="row-actions">
          {canEditPage && <button className="primary" onClick={() => setEditing({})}>+ {t('新增申請', lang)}</button>}
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button onClick={handleDownloadMonth}>{t('下載此月份資料', lang)}</button>
          <ImportExportButtons rows={rows} onExport={handleExport} onImport={handleImport} canEdit={canEditPage} />
        </div>
      </div>
      {canEditPage && <p className="split-note">{t('「匯入資料」需使用「下載完整資料」產生的 CSV 檔案編輯；上傳後會完全取代目前所有日常支出申請紀錄，請先下載備份再匯入。「下載此月份資料」依「日期」篩選。', lang)}</p>}
      <div className="row-actions" style={{ marginBottom: 16 }}>
        <input placeholder={t('搜尋申請人、項目或用途說明', lang)} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="全部">{t('全部類型', lang)}</option>
          {TYPES.map((ty) => <option key={ty} value={ty}>{t(ty, lang)}</option>)}
        </select>
        <button onClick={() => setShowClosed(!showClosed)}>{showClosed ? t('隱藏', lang) : t('顯示', lang)}{t('已結案／已封存', lang)}（{closedList.length}）</button>
      </div>
      {loading ? <p className="muted">{t('載入中…', lang)}</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {STATUSES.map((status) => (
            <div className="card" key={status}>
              <h3 style={{ marginTop: 0 }}>{t(status, lang)}（{groups[status].length}）</h3>
              <div className="table-wrap sticky-header"><table>
                <thead><tr><th>{t('類型', lang)}</th><th>{t('申請人', lang)}</th><th>{t('須請款(實習單位)', lang)}</th><th>{t('學生姓名', lang)}</th><th>{t('項目', lang)}</th><th>{t('日期', lang)}</th><th>{t('用途說明', lang)}</th><th>{t('宿舍', lang)}</th><th>{t('金額', lang)}</th><th>{t('是否開立發票', lang)}</th><th>{t('是否收到發票', lang)}</th><th>{t('備註', lang)}</th>{canEditPage && <th></th>}</tr></thead>
                <tbody>
                  {groups[status].map((r) => (
                    <tr key={r.id}>
                      <td>{t(r.type || '支出', lang)}</td>
                      <td>{r.applicant || '—'}</td>
                      <td>{r.billToCompany ? t(r.billToCompany, lang) : '—'}</td>
                      <td>{studentName(r.studentId) || '—'}</td>
                      <td>{r.item || '—'}</td>
                      <td>{r.date || '—'}</td>
                      <td>{r.purpose || '—'}</td>
                      <td>{r.item === DORM_ITEM ? (dormName(r.dormId) || '—') : '—'}</td>
                      <td>{amountDisplay(r)}</td>
                      <td>{r.invoiceType || '—'}</td>
                      <td>
                        {r.type === '收入' ? `—（${t('收入免填', lang)}）` : canModify(r) ? (
                          <select value={r.invoiceReceived || ''} onChange={(e) => update(r.id, { invoiceReceived: e.target.value })}>
                            <option value="">{t('請選擇', lang)}</option>
                            {INVOICE_RECEIVED_OPTIONS.map((o) => <option key={o} value={o}>{t(o, lang)}</option>)}
                          </select>
                        ) : (r.invoiceReceived || '—')}
                      </td>
                      <td>{r.notes || '—'}</td>
                      {canEditPage && (
                        <td className="row-actions">
                          {status === '待審核' && canModify(r) && (
                            <>
                              <button disabled={!canApproveInvoice(r)} title={!canApproveInvoice(r) ? t('請先勾選「是否收到發票」才能核准', lang) : undefined} onClick={() => update(r.id, { status: '已核准' })}>{t('已核准', lang)}</button>
                              <button disabled={!canApproveInvoice(r)} title={!canApproveInvoice(r) ? t('請先勾選「是否收到發票」才能核准', lang) : undefined} onClick={() => update(r.id, { status: '已匯款' })}>{t('已匯款', lang)}</button>
                              <button onClick={() => update(r.id, { status: '退回' })}>{t('退回', lang)}</button>
                            </>
                          )}
                          {status === '已核准' && canModify(r) && (
                            <>
                              <button onClick={() => update(r.id, { status: '已匯款' })}>{t('已匯款', lang)}</button>
                              <button onClick={() => update(r.id, { status: '待審核' })}>{t('退回(回到待審核)', lang)}</button>
                            </>
                          )}
                          {status === '已匯款' && canModify(r) && (
                            <button onClick={() => update(r.id, { status: '已核准' })}>{t('退回(回到已核准)', lang)}</button>
                          )}
                          {status === '退回' && canModify(r) && STATUSES.filter((s) => s !== status).map((s) => (
                            <button
                              key={s}
                              disabled={(s === '已核准' || s === '已匯款') && !canApproveInvoice(r)}
                              title={(s === '已核准' || s === '已匯款') && !canApproveInvoice(r) ? t('請先勾選「是否收到發票」才能核准', lang) : undefined}
                              onClick={() => update(r.id, { status: s })}
                            >{t(s, lang)}</button>
                          ))}
                          {canModify(r) && <button onClick={() => setEditing(r)}>{t('編輯', lang)}</button>}
                          {status === '待審核' && canModify(r) && <button onClick={() => handleDuplicate(r)}>{t('複製', lang)}</button>}
                          {status === '退回' && canModify(r) && <button onClick={() => handleDuplicate(r)}>{t('複製', lang)}</button>}
                          {status === '已核准' && canModify(r) && <button onClick={() => update(r.id, { confirmedClosed: true })}>{t('結案', lang)}</button>}
                          {status === '已匯款' && canArchive() && <button onClick={() => update(r.id, { archived: true })}>{t('封存', lang)}</button>}
                          {canModify(r) && <button className="danger" onClick={() => remove(r.id)}>{t('刪除', lang)}</button>}
                        </td>
                      )}
                    </tr>
                  ))}
                  {groups[status].length === 0 && <tr><td colSpan={canEditPage ? 13 : 12} className="muted">{t('沒有資料', lang)}</td></tr>}
                </tbody>
              </table></div>
            </div>
          ))}
        </div>
      )}
      {!loading && showClosed && (
        <div className="card" style={{ marginTop: 16, overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>{t('已結案／已封存', lang)} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{closedList.length} {t('筆', lang)}</span></h3>
          <div className="table-wrap sticky-header"><table>
            <thead><tr><th>{t('類型', lang)}</th><th>{t('申請人', lang)}</th><th>{t('須請款(實習單位)', lang)}</th><th>{t('學生姓名', lang)}</th><th>{t('項目', lang)}</th><th>{t('日期', lang)}</th><th>{t('用途說明', lang)}</th><th>{t('金額', lang)}</th><th>{t('狀態', lang)}</th>{canEditPage && <th></th>}</tr></thead>
            <tbody>
              {closedList.map((r) => (
                <tr key={r.id}>
                  <td>{t(r.type || '支出', lang)}</td>
                  <td>{r.applicant || '—'}</td>
                  <td>{r.billToCompany ? t(r.billToCompany, lang) : '—'}</td>
                  <td>{studentName(r.studentId) || '—'}</td>
                  <td>{r.item || '—'}</td>
                  <td>{r.date || '—'}</td>
                  <td>{r.purpose || '—'}</td>
                  <td>{amountDisplay(r)}</td>
                  <td>{r.archived ? t('已封存', lang) : t('已結案', lang)}</td>
                  {canEditPage && (
                    <td className="row-actions">
                      {r.confirmedClosed && canModify(r) && <button onClick={() => update(r.id, { confirmedClosed: false })}>{t('取消結案', lang)}</button>}
                      {r.archived && canArchive() && <button onClick={() => update(r.id, { archived: false })}>{t('取消封存', lang)}</button>}
                      {canModify(r) && <button className="danger" onClick={() => remove(r.id)}>{t('刪除', lang)}</button>}
                    </td>
                  )}
                </tr>
              ))}
              {closedList.length === 0 && <tr><td colSpan={canEditPage ? 10 : 9} className="muted">{t('沒有資料', lang)}</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}
      {editing && <DailyExpenseFormModal initial={editing} users={users} positions={positions} students={students} matches={matches} dormitories={dormitories} onCancel={() => setEditing(null)} onSave={handleSave} lang={lang} />}
    </div>
  );
}

function DailyExpenseFormModal({ initial, users, positions, students, matches, dormitories, onCancel, onSave, lang }) {
  const [form, setForm] = useState({ type: '支出', ...initial });
  const [itemCustom, setItemCustom] = useState(initial.item && !ITEM_OPTIONS.includes(initial.item));
  const isIncome = form.type === '收入';
  const applicantLabel = isIncome ? '填表人' : '申請人';
  const applicantOptions = [...new Set(users.map((u) => u.displayName || u.email).filter(Boolean))].sort();
  const companies = [...new Set(positions.map((p) => p.company).filter(Boolean))].sort();

  function companyForStudent(studentId) {
    const m = matches.find((mm) => mm.studentId === studentId);
    return m ? positions.find((p) => p.id === m.positionId)?.company || '' : '';
  }

  // 選了須請款的實習單位(或鈞羽有限公司)，學生姓名下拉就只顯示該廠商底下
  // 的學生，方便直接選取；選「不須請款」時不篩選，顯示全部學生；選「鈞羽
  // 有限公司」也不篩選(這不是學生媒合的實習單位，沒有對應的學生名單可以
  // 篩)。既有選的學生跟新選的公司對不上時就清掉，避免下拉選單卡在一個
  // 清單裡看不到的選項上。
  const billableCompany = form.billToCompany && form.billToCompany !== NOT_BILLABLE && form.billToCompany !== JUNYU_COMPANY ? form.billToCompany : '';
  const matchingStudents = students.filter((s) => s.id === form.studentId || !billableCompany || companyForStudent(s.id) === billableCompany);

  function handleBillToCompanyChange(company) {
    const billable = company && company !== NOT_BILLABLE && company !== JUNYU_COMPANY ? company : '';
    const stillMatches = !billable || companyForStudent(form.studentId) === billable;
    setForm({ ...form, billToCompany: company, studentId: stillMatches ? form.studentId : '' });
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? t('編輯申請', lang) : t('新增申請', lang)}</h3>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
          <div className="form-grid">
            <label>
              {t('類型', lang)}
              <select value={form.type || '支出'} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map((ty) => <option key={ty} value={ty}>{t(ty, lang)}</option>)}
              </select>
            </label>
            {FIELDS.filter((f) => f.key !== 'invoiceReceived' || !isIncome).filter((f) => f.key !== 'twdAmount' || (form.currency || CURRENCIES[0]) !== CURRENCIES[0]).map((f) => (
              <label key={f.key}>
                {t(f.key === 'applicant' ? applicantLabel : f.label, lang)}
                {f.key === 'applicant' ? (
                  <select value={form.applicant || ''} onChange={(e) => setForm({ ...form, applicant: e.target.value })}>
                    <option value="">{t('請選擇', lang)}</option>
                    {applicantOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : f.key === 'billToCompany' ? (
                  <select value={form.billToCompany || NOT_BILLABLE} onChange={(e) => handleBillToCompanyChange(e.target.value)}>
                    <option value={NOT_BILLABLE}>{t(NOT_BILLABLE, lang)}</option>
                    <option value={JUNYU_COMPANY}>{t(JUNYU_COMPANY, lang)}</option>
                    {companies.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                ) : f.key === 'studentId' ? (
                  <select value={form.studentId || ''} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                    <option value="">{t('（不限）', lang)}</option>
                    {matchingStudents.map((s) => <option key={s.id} value={s.id}>{s.chineseName || s.originalName}</option>)}
                  </select>
                ) : f.key === 'item' ? (
                  <>
                    <select
                      value={itemCustom ? ITEM_CUSTOM : (form.item || '')}
                      onChange={(e) => {
                        if (e.target.value === ITEM_CUSTOM) { setItemCustom(true); setForm({ ...form, item: '' }); }
                        else { setItemCustom(false); setForm({ ...form, item: e.target.value }); }
                      }}
                    >
                      <option value="">{t('請選擇', lang)}</option>
                      {ITEM_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                      <option value={ITEM_CUSTOM}>{t('自行輸入…', lang)}</option>
                    </select>
                    {itemCustom && (
                      <input style={{ marginTop: 6 }} placeholder={t('自行輸入項目名稱', lang)} value={form.item || ''} onChange={(e) => setForm({ ...form, item: e.target.value })} />
                    )}
                    {form.item === DORM_ITEM && (
                      <select style={{ marginTop: 6 }} value={form.dormId || ''} onChange={(e) => setForm({ ...form, dormId: e.target.value })}>
                        <option value="">{t('請選擇宿舍', lang)}</option>
                        {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    )}
                  </>
                ) : f.key === 'amount' ? (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select style={{ width: 90 }} value={form.currency || CURRENCIES[0]} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                      {CURRENCIES.map((c) => <option key={c} value={c}>{t(c, lang)}</option>)}
                    </select>
                    <input type="number" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                  </div>
                ) : f.key === 'invoiceType' ? (
                  <select value={form.invoiceType || ''} onChange={(e) => setForm({ ...form, invoiceType: e.target.value })}>
                    <option value="">{t('請選擇', lang)}</option>
                    {INVOICE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : f.key === 'invoiceReceived' ? (
                  <select value={form.invoiceReceived || ''} onChange={(e) => setForm({ ...form, invoiceReceived: e.target.value })}>
                    <option value="">{t('請選擇', lang)}</option>
                    {INVOICE_RECEIVED_OPTIONS.map((o) => <option key={o} value={o}>{t(o, lang)}</option>)}
                  </select>
                ) : (
                  <input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} required={f.required} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                )}
              </label>
            ))}
            {initial.id && (
              <label>
                {t('審核狀態', lang)}
                <select value={form.status || '待審核'} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {STATUSES.map((s) => <option key={s} value={s}>{t(s, lang)}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="row-actions">
            <button type="submit" className="primary">{t('儲存', lang)}</button>
            <button type="button" onClick={onCancel}>{t('取消', lang)}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
