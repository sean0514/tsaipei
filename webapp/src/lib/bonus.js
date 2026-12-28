// Ported from apps-script/Index.html's real-time calc functions
// (monthRange, dateOverlapDays, studentDaysInTaiwanForMonth,
// computeInternalBonusForMonth, computeClientBillingForMonth, …).
// Nothing here is stored — every page calls these fresh off live collections,
// same "never persisted, always recomputed on render" behavior as the original.

export const BONUS_ROLE_KEYS = [
  'phoneVisit', 'fieldVisit', 'companySupervisor', 'overseasRep', 'serviceSupervisor', 'serviceSpecialist', 'serviceAssistant',
  'translationSupervisor', 'translationSpecialist', 'adminSupervisor', 'adminSpecialist', 'adminSpecialist2',
  'accountant', 'accountantAssistant', 'dormManager1', 'dormManager2',
];
export const BONUS_ROLE_LABELS = [
  '電訪', '拜訪', '主管(公司)', '國外代表', '服務主管', '服務專員', '服務助理',
  '翻譯主管', '翻譯專員', '行政主管', '行政專員', '行政專員2',
  '會計人員', '會計助理', '宿管人員', '宿管人員2',
];

// 宿管人員/宿管人員2 改成依「宿舍管理」設定的宿管1/宿管2計算（見
// computeDormManagerBonusForMonth），不再跟著學生的實習單位(專案+客戶)走；
// 國外代表改成依學生的「學生來源(國外供應商)」計算（見
// computeOverseasRepBonusForMonth），因為同一個職缺底下的學生可能來自
// 不同的國外供應商，不能整個職缺只算給職缺設定的單一「國外代表」。
// 這裡的主表（依實習單位分列）只保留其餘角色。
export const PROJECT_CLIENT_BONUS_ROLE_KEYS = BONUS_ROLE_KEYS.filter((k) => k !== 'dormManager1' && k !== 'dormManager2' && k !== 'overseasRep');
export const PROJECT_CLIENT_BONUS_ROLE_LABELS = PROJECT_CLIENT_BONUS_ROLE_KEYS.map((k) => BONUS_ROLE_LABELS[BONUS_ROLE_KEYS.indexOf(k)]);

// 宿舍損益依「宿舍管理」設定的「所屬單位」分類顯示/計算分紅時可選的
// 單位清單，DormManagementPage.jsx(宿舍管理的欄位下拉選單)、
// DormProfitLossPage.jsx(宿舍損益依單位分組)共用同一份，不會兩邊各自
// 維護一份名單卻漏改到不一致。
export const DORM_BRANCH_OPTIONS = ['台北總部', '台中分公司', '台南分公司', '宜蘭分公司'];

// 宿舍水電瓦斯費跟學生收取時的加收金額，StudentBillingPage.jsx(學生請款
// 計算的實際試算)、這裡的宿舍損益(computeDormProfitLossForYear 認列的
// 水電瓦斯費收入)共用同一份常數，不會兩邊各自維護一份卻改到不一致。
export const ELECTRICITY_FLAT_FEE_PER_HEAD = 200;
export const NANTOU_ZHUSHAN_DORM_NAME = '南投竹山';
export const NANTOU_ZHUSHAN_ELECTRICITY_SURCHARGE_PER_HEAD = 500;

// 南投竹山可能依樓層分成好幾間宿舍（例如「南投竹山(3樓)」），名稱不會跟
// NANTOU_ZHUSHAN_DORM_NAME 完全一樣，但一樣要加收電費——用開頭比對，不要
// 完全比對，不然樓層名稱一帶上去，500元加收就會悄悄失效。
export function isNantouZhushanDorm(dormName) {
  return (dormName || '').startsWith(NANTOU_ZHUSHAN_DORM_NAME);
}

// 水電瓦斯費分攤對象：這個月住過這間宿舍的所有住戶(排除已離宿歸檔
// h.completed、沒填入住日的紀錄)，連同各自這個月實際住的天數——
// StudentBillingPage.jsx(跟學生實際收費)、DormProfitLossPage.jsx(明細)、
// 這裡(宿舍損益收入加總)三邊共用同一個定義，不會各自維護一份篩選條件
// 卻不小心兜不起來。
export function utilityResidentsOf(dormName, range, housingRecords) {
  return (housingRecords || [])
    .filter((h) => h.type === dormName && !h.completed && h.checkIn)
    .map((h) => ({ h, days: dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut) }))
    .filter((e) => e.days > 0);
}

export function monthRange(monthStr) {
  const [y, m] = (monthStr || '').split('-').map(Number);
  if (!y || !m) return null;
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  return { start, end, daysInMonth: end.getDate() };
}

export function dateOverlapDays(rangeStart, rangeEnd, entryStr, exitStr) {
  if (!entryStr) return 0;
  const entry = new Date(entryStr + 'T00:00:00');
  if (Number.isNaN(entry.getTime())) return 0;
  const exit = exitStr ? new Date(exitStr + 'T00:00:00') : rangeEnd;
  const s = entry < rangeStart ? rangeStart : entry;
  const e = exit > rangeEnd ? rangeEnd : exit;
  if (e < s) return 0;
  return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
}

export function studentDaysInTaiwanForMonth(studentId, monthStr, inTaiwanVisaRecords) {
  const range = monthRange(monthStr);
  if (!range) return 0;
  const v = inTaiwanVisaRecords.find((x) => x.studentId === studentId);
  if (!v) return 0;
  return dateOverlapDays(range.start, range.end, v.firstEntryDate, v.firstExitDate)
    + dateOverlapDays(range.start, range.end, v.secondEntryDate, v.secondExitDate);
}

// 客戶請款計算專用的「在台天數」：起算日改用實習開始1/2(沒填的舊資料
// 退回對應那次入台時間)，跟 lib/clientInvoice.js computeClientInvoice
// 算單一學生請款明細的「任職天數」用同一套公式，客戶請款計算頁面上的
// 合計總額/在台總天數才會跟下載的請款單明細加總起來一致。只有客戶請款
// 計算用這個版本，內部獎金計算等其他用到 studentDaysInTaiwanForMonth
// 的地方維持原本以簽證入境日起算，不受影響。
export function studentBillableDaysInTaiwanForMonth(studentId, monthStr, inTaiwanVisaRecords) {
  const range = monthRange(monthStr);
  if (!range) return 0;
  const v = inTaiwanVisaRecords.find((x) => x.studentId === studentId);
  if (!v) return 0;
  return dateOverlapDays(range.start, range.end, v.internshipStartDate1 || v.firstEntryDate, v.firstExitDate)
    + dateOverlapDays(range.start, range.end, v.internshipStartDate2 || v.secondEntryDate, v.secondExitDate);
}

// 學生這個月「廠商代付」住宿紀錄的天數——客戶請款計算的宿舍費/宿管費只能
// 跟學生實際住「廠商代付」宿舍的天數掛鉤。學生自己付宿舍費（payer 是
// 「學生自付」）的期間，公司沒有實際付出宿舍成本，不應該再跟客戶收這筆
// 錢，所以宿舍費/宿管費不能像文件費/服務費一樣直接用在台天數算。同一個
// 學生這個月如果有多筆廠商代付住宿紀錄（例如搬宿舍）天數直接加總。
export function studentForeignPaidDormDaysForMonth(studentId, monthStr, housingRecords) {
  const range = monthRange(monthStr);
  if (!range) return 0;
  return (housingRecords || [])
    .filter((h) => h.studentId === studentId && h.payer === '廠商代付')
    .reduce((sum, h) => sum + dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut), 0);
}

export function studentProjectClientPair(studentId, { admittedList, matches, positions }) {
  const admitted = admittedList.find((a) => {
    const m = matches.find((x) => x.id === a.matchId);
    return m && m.studentId === studentId;
  });
  let m = admitted ? matches.find((x) => x.id === admitted.matchId) : null;
  if (!m) {
    // 沒有錄取名單可以對照時，退回這個學生名下的媒合紀錄——要排除「取消」
    // 的媒合(已經作廢，不該再被當成現在的專案/客戶)，學生如果被重新媒合過
    // 有好幾筆紀錄，要取媒合日期最新的那一筆，不能隨便抓到陣列裡排序不定
    // 的第一筆舊紀錄(可能是後來才被取消或已經換過職缺的舊資料)。
    const candidates = matches.filter((x) => x.studentId === studentId && x.status !== '取消');
    m = candidates.sort((a, b) => (b.matchDate || '').localeCompare(a.matchDate || ''))[0] || null;
  }
  if (!m) return null;
  const p = positions.find((x) => x.id === m.positionId);
  if (!p || !p.company) return null;
  return { projectCode: p.projectCode || '', client: p.company };
}

export function studentAdmitDate(studentId, { admittedList, matches }) {
  const admitted = admittedList.find((a) => {
    const m = matches.find((x) => x.id === a.matchId);
    return m && m.studentId === studentId;
  });
  return admitted?.admitDate || '';
}

function addMonthsToYearMonth(dateStr, months) {
  if (!dateStr) return null;
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

const CHARGE_TIMING_SHIFT_MONTHS = { '入境3個月收取': 3, '入境6個月收取': 6, '入境9個月收取': 9, '入境12個月收取': 12 };

// 固定制的文件費分兩筆一次性款項，各自有收費時間規則（相對學生入境或錄取
// 時間點），不是按月比例分攤；回傳該規則落在哪個月份（YYYY-MM），沒有對應
// 日期或規則就回傳 null（該月不收取）。
export function resolveFixedChargeMonth(timing, { firstEntryDate, secondEntryDate, admitDate } = {}) {
  if (!timing) return null;
  if (timing === '第一次入境當月收取') return firstEntryDate ? firstEntryDate.slice(0, 7) : null;
  if (timing === '第二次入境當月收取') return secondEntryDate ? secondEntryDate.slice(0, 7) : null;
  if (timing === '確認錄取即收取') return admitDate ? admitDate.slice(0, 7) : null;
  if (CHARGE_TIMING_SHIFT_MONTHS[timing]) return addMonthsToYearMonth(firstEntryDate, CHARGE_TIMING_SHIFT_MONTHS[timing]);
  return null;
}

export function rolesForProjectClient(projectCode, client, positions) {
  const matching = positions.filter((p) => (p.projectCode || '') === projectCode && p.company === client);
  const roles = {};
  BONUS_ROLE_KEYS.forEach((k) => {
    roles[k] = [...new Set(matching.map((p) => p[k]).filter(Boolean))].join('、');
  });
  return roles;
}

export function buildMonthlyProjectClientDayTotals(monthStr, ctx, { billable = false } = {}) {
  const { students, inTaiwanVisaRecords } = ctx;
  const daysFn = billable ? studentBillableDaysInTaiwanForMonth : studentDaysInTaiwanForMonth;
  const groups = {};
  students.forEach((s) => {
    const pair = studentProjectClientPair(s.id, ctx);
    if (!pair) return;
    const days = daysFn(s.id, monthStr, inTaiwanVisaRecords);
    if (days <= 0) return;
    const key = `${pair.projectCode}||${pair.client}`;
    (groups[key] ||= { projectCode: pair.projectCode, client: pair.client, totalDays: 0 }).totalDays += days;
  });
  return groups;
}

export function computeInternalBonusForMonth(monthStr, ctx) {
  const range = monthRange(monthStr);
  if (!range) return [];
  const { positions, internalFeeSetupRecords } = ctx;
  const groups = buildMonthlyProjectClientDayTotals(monthStr, ctx);
  return Object.values(groups).map((g) => {
    const rate = internalFeeSetupRecords.find((r) => (r.projectCode || '') === g.projectCode && r.client === g.client);
    const roles = rolesForProjectClient(g.projectCode, g.client, positions);
    const amounts = {};
    PROJECT_CLIENT_BONUS_ROLE_KEYS.forEach((k) => {
      const rateVal = rate ? (Number(rate[k]) || 0) : 0;
      amounts[k] = rateVal ? Math.round((rateVal / range.daysInMonth) * g.totalDays) : 0;
    });
    return { projectCode: g.projectCode, client: g.client, totalDays: g.totalDays, roles, amounts };
  }).sort((a, b) => (a.client || '').localeCompare(b.client || ''));
}

// 宿管人員/宿管人員2 改成依「宿舍管理」設定的宿管1/宿管2計算：看這個月誰實際住在
// 哪間宿舍、住了幾天（跟住宿安排/學生請款計算同一套天數判斷，但宿管獎金
// 固定除以 30 天，不是當月實際天數），乘以該學生自己實習單位(專案+客戶)
// 內部費用建檔的「宿管人員/宿管人員2」月費率 ÷ 30，加總到宿舍設定的宿管
// 1/宿管2身上。
export function computeDormManagerBonusForMonth(monthStr, ctx) {
  const range = monthRange(monthStr);
  if (!range) return [];
  const { dormitories, housingRecords, internalFeeSetupRecords } = ctx;
  // 跟下面 computeDormProfitLossForYear 同一個理由：不能排除已經「結案」
  // 的宿舍——結案只是 DormManagementPage.jsx 自己清單畫面的歸檔標記，
  // 不代表宿舍關閉之前那幾個月的宿管獎金沒有真的發生過。一結案就整間
  // 從這裡的計算排除，會讓已經發生過的歷史月份宿管獎金憑空消失。
  return (dormitories || [])
    .filter((d) => d.manager1 || d.manager2)
    .map((d) => {
      let manager1Amount = 0;
      let manager2Amount = 0;
      let totalResidentDays = 0;
      (housingRecords || []).forEach((h) => {
        // h.completed 只是「住宿安排」頁面把已離宿的紀錄從作業清單隱藏掉的
        // 歸檔標記，不代表這筆住宿財務上沒發生過，不能排除，否則舊紀錄一被
        // 標記完成，宿管獎金就會從已經發生過的月份裡憑空消失。
        if (h.type !== d.name) return;
        const days = dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut);
        if (days <= 0) return;
        totalResidentDays += days;
        const pair = studentProjectClientPair(h.studentId, ctx);
        if (!pair) return;
        const rate = internalFeeSetupRecords.find((r) => (r.projectCode || '') === pair.projectCode && r.client === pair.client);
        if (!rate) return;
        if (d.manager1) manager1Amount += Math.round(((Number(rate.dormManager1) || 0) / 30) * days);
        if (d.manager2) manager2Amount += Math.round(((Number(rate.dormManager2) || 0) / 30) * days);
      });
      return { dormId: d.id, dormName: d.name, manager1: d.manager1 || '', manager2: d.manager2 || '', manager1Amount, manager2Amount, totalResidentDays };
    })
    .filter((r) => r.totalResidentDays > 0)
    .sort((a, b) => a.dormName.localeCompare(b.dormName));
}

// 國外代表獎金改成依學生自己的「學生來源(國外供應商)」分別計算，不再
// 用職缺設定的單一「國外代表」欄位——同一個職缺底下的學生可能來自不同
// 的國外供應商，應該各自算給各自的供應商，不是整個職缺的人都算給職缺
// 上設定的那一個人。費率仍然看該學生實習單位(專案+客戶)在「內部費用
// 建檔」設定的「國外代表」月費率，算法跟其他專案角色一樣：費率÷當月
// 天數×該供應商這個月名下所有學生的在台天數加總；沒有填學生來源的
// 歸到「(未填學生來源)」，方便看出哪些學生還沒補這個欄位。學生來源標
// 「TND」的不計算獎金(這些不是真的國外供應商介紹來的學生，不用付這筆
// 獎金)，整個排除在分組之外。
const OVERSEAS_REP_EXCLUDED_SOURCE = 'TND';
export function computeOverseasRepBonusForMonth(monthStr, ctx) {
  const range = monthRange(monthStr);
  if (!range) return [];
  const { students, inTaiwanVisaRecords, internalFeeSetupRecords } = ctx;
  const groups = {};
  (students || []).forEach((s) => {
    if ((s.sourceSupplier || '').trim() === OVERSEAS_REP_EXCLUDED_SOURCE) return;
    const pair = studentProjectClientPair(s.id, ctx);
    if (!pair) return;
    const days = studentDaysInTaiwanForMonth(s.id, monthStr, inTaiwanVisaRecords);
    if (days <= 0) return;
    const supplier = s.sourceSupplier || '(未填學生來源)';
    const key = `${pair.projectCode}||${pair.client}||${supplier}`;
    (groups[key] ||= { projectCode: pair.projectCode, client: pair.client, supplier, totalDays: 0 }).totalDays += days;
  });
  return Object.values(groups).map((g) => {
    const rate = internalFeeSetupRecords.find((r) => (r.projectCode || '') === g.projectCode && r.client === g.client);
    const rateVal = rate ? (Number(rate.overseasRep) || 0) : 0;
    const amount = rateVal ? Math.round((rateVal / range.daysInMonth) * g.totalDays) : 0;
    return { ...g, amount };
  }).sort((a, b) => a.supplier.localeCompare(b.supplier));
}

export function computeInternalBonusByPersonForMonth(monthStr, ctx) {
  const rows = computeInternalBonusForMonth(monthStr, ctx);
  const personTotals = {};
  rows.forEach((r) => {
    PROJECT_CLIENT_BONUS_ROLE_KEYS.forEach((k) => {
      const name = r.roles[k];
      const amt = r.amounts[k];
      if (!name || !amt) return;
      const entry = (personTotals[name] ||= { name, total: 0, breakdown: [] });
      entry.total += amt;
      entry.breakdown.push({ client: r.client, projectCode: r.projectCode, role: BONUS_ROLE_LABELS[BONUS_ROLE_KEYS.indexOf(k)], amount: amt });
    });
  });
  const dormRows = computeDormManagerBonusForMonth(monthStr, ctx);
  dormRows.forEach((d) => {
    [['manager1', d.manager1, d.manager1Amount, '宿管人員'], ['manager2', d.manager2, d.manager2Amount, '宿管人員2']].forEach(([, name, amt, roleLabel]) => {
      if (!name || !amt) return;
      const entry = (personTotals[name] ||= { name, total: 0, breakdown: [] });
      entry.total += amt;
      entry.breakdown.push({ client: d.dormName, projectCode: '', role: roleLabel, amount: amt });
    });
  });
  computeOverseasRepBonusForMonth(monthStr, ctx).forEach((r) => {
    if (!r.supplier || !r.amount) return;
    const entry = (personTotals[r.supplier] ||= { name: r.supplier, total: 0, breakdown: [] });
    entry.total += r.amount;
    entry.breakdown.push({ client: r.client, projectCode: r.projectCode, role: '國外代表', amount: r.amount });
  });
  return Object.values(personTotals).sort((a, b) => b.total - a.total);
}

const CLIENT_FEE_KEYS = ['monthlyProcessingFee', 'monthlyAirfareFee', 'monthlyMedicalCheckFee', 'monthlyServiceFee', 'monthlyDormFee', 'monthlyDormManageFee'];
const DORM_FEE_KEYS = ['monthlyDormFee', 'monthlyDormManageFee'];

// 宿舍費(monthlyDormFee)改成代收代付性質(鈞羽收到客戶這筆錢後原封不動付給
// 宿舍，不是公司服務收入，不計稅)，不再併入服務費/宿管費那些未稅項目算
// 稅——只有客戶名稱包含「鼎泰豐」「金御賞」「香繼光」維持舊制，宿舍費仍
// 照原本方式計稅；客戶名稱包含「寒舍」的話，宿舍費不走代收代付、也不留
// 在「宿舍費(未稅)」，改併入「宿舍其他費用(廠商代付未稅)」這個科目(一樣
// 要計稅，只是跟宿舍管理「填寫其他費用」廠商代付的雜支算在同一欄顯示/
// 請款)。
export function dormFeeCategoryForClient(client) {
  if ((client || '').includes('鼎泰豐') || (client || '').includes('金御賞') || (client || '').includes('香繼光')) return 'taxed';
  if ((client || '').includes('寒舍')) return 'otherFee';
  return 'passThrough';
}

// 日常支出申請選了「須請款(實習單位)」且已核准/已匯款的紀錄，不分「支出」
// 「收入」類型，都併入該實習單位當月的客戶請款裡：開「鈞羽發票」的要算稅
// (跟服務費/宿舍費/宿管費一起算5%)，開「供應商發票」或「無須發票」的不
// 計稅，直接加進合計總額。「須請款(實習單位)」沒有選企業(=不須請款)的
// 「收入」類型紀錄，才是真的要向學生收的錢，不計入客戶請款，改計入學生
// 請款計算(見 StudentBillingPage.jsx 的 studentIncomeTotal)。
export const NOT_BILLABLE = '不須請款';
const DAILY_EXPENSE_BILLABLE_STATUSES = ['已核准', '已匯款'];
const JUNYU_INVOICE_TYPE = '鈞羽發票';

// 日常支出申請的幣別不是台幣時(例如越南系統同步過來的越南盾紀錄)，所有
// 跟損益/請款有關的加總一律改用「台幣金額」欄位(twdAmount)換算後的金額，
// 不能直接拿 amount(原幣別金額)當台幣金額計算，不然金額會差好幾十倍。
// 跟 ForeignPaymentPage.jsx/ForeignSubsidyApplicationPage.jsx 美金換算台幣
// 同一套做法；沒有填 twdAmount 的話視為 0，不會把原幣別金額誤當台幣金額
// 算進去。
export function dailyExpenseAmountTwd(app) {
  if (app.currency && app.currency !== '台幣') return Number(app.twdAmount) || 0;
  return Number(app.amount) || 0;
}

// 「原始金額」(amount)是公司實際花費/收到的金額，用於公司自己的損益計算
// (CompanyProfitLossPage.jsx 的其他收支、宿舍損益等)；真正跟客戶/學生請款
// 時改用「請款金額」(billingAmount)，兩者預設相等，但請款金額可以另外
// 手動調整(例如加收服務費)，不影響公司自己認列的原始成本。billingAmount
// 沒填(例如還沒經過編輯視窗同步過的舊資料)就退回用 amount，維持舊資料
// 原本的行為不變。幣別非台幣的紀錄目前沒有另外的請款金額換算欄位，直接
// 沿用 twdAmount，跟 dailyExpenseAmountTwd 一致。
export function dailyExpenseBillingAmountTwd(app) {
  if (app.currency && app.currency !== '台幣') return dailyExpenseAmountTwd(app);
  return Number(app.billingAmount ?? app.amount) || 0;
}

export function buildDailyExpenseChargeTotals(monthStr, ctx) {
  const { dailyExpenseApplications, positions } = ctx;
  const totals = {};
  (dailyExpenseApplications || []).forEach((app) => {
    if (!app.billToCompany || app.billToCompany === NOT_BILLABLE) return;
    if (!DAILY_EXPENSE_BILLABLE_STATUSES.includes(app.status)) return;
    if ((app.date || '').slice(0, 7) !== monthStr) return;
    const amount = dailyExpenseBillingAmountTwd(app);
    if (!amount) return;
    let projectCode = '';
    if (app.studentId) {
      const pair = studentProjectClientPair(app.studentId, ctx);
      if (pair && pair.client === app.billToCompany) projectCode = pair.projectCode;
    }
    if (!projectCode) {
      const p = (positions || []).find((pp) => pp.company === app.billToCompany);
      projectCode = p?.projectCode || '';
    }
    const key = `${projectCode}||${app.billToCompany}`;
    const entry = (totals[key] ||= { junyuTotal: 0, supplierTotal: 0, items: [] });
    const taxable = app.invoiceType === JUNYU_INVOICE_TYPE;
    if (taxable) entry.junyuTotal += amount; else entry.supplierTotal += amount;
    entry.items.push({ studentId: app.studentId || '', item: app.item || '', amount, date: app.date || '', currency: app.currency || '台幣', invoiceType: app.invoiceType || '', taxable });
  });
  return totals;
}

// 國外補助申請「回款對象」選「實習單位」、已核准/已匯款的紀錄，直接算進
// 客戶請款計算(代墊費用供應商/免稅，跟供應商發票的日常支出申請同一類)，
// 不經過日常支出申請的核准流程(見 ForeignSubsidyApplicationPage.jsx 的
// syncForeignSubsidyRefund)——核准/已匯款當下就生效；也避免跟國外付款
// 紀錄的匯款支出(CompanyProfitLossPage.jsx foreignPaymentExpenseForMonth)
// 在公司損益上重複計入支出(日常支出申請的「支出」類型無論是否須請款都
// 會算進公司損益支出，這裡不走那條路就不會重複)。「回款對象」選「學生」
// 的紀錄跟之前一樣透過日常支出申請(收入)併入學生請款計算，不在這裡處理。
// 回款時間1/2/3是分期收回的日期(例如分三個月還，每期各一個日期)，不是
// 同一筆錢的三個候選日期——每個有填的日期都各自代表一期，每期都要用同一
// 個「回款金額」各收一次，不能只看回款時間1那一期，不然分三個月還只會
// 收到其中一個月、其他兩個月平白漏收。只有完全沒填回款時間1/2/3時才退回
// 用「匯款日期」當唯一的一期(維持加這幾個欄位之前的單期行為)。算某個
// 月份要收多少，就看這個月裡有幾個分期日期命中(正常情況下同一筆申請不會
// 同一個月出現兩個分期日期，但多算幾次也不會算錯，只是理論上的保險)。
export function foreignSubsidyRefundAmountForMonth(app, monthStr) {
  const installmentDates = [app.refundDate1, app.refundDate2, app.refundDate3].filter(Boolean);
  const dates = installmentDates.length ? installmentDates : [app.remittanceDate].filter(Boolean);
  const hits = dates.filter((d) => (d || '').slice(0, 7) === monthStr).length;
  if (!hits) return 0;
  const perInstallment = Number(app.refundAmount) || Number(app.amount) || 0;
  return perInstallment * hits;
}

export function buildForeignSubsidyClientChargeTotals(monthStr, ctx) {
  const { foreignSubsidyApplications, positions } = ctx;
  const totals = {};
  (foreignSubsidyApplications || []).forEach((app) => {
    if (app.refundTarget !== '實習單位') return;
    if (!DAILY_EXPENSE_BILLABLE_STATUSES.includes(app.status)) return;
    const amount = foreignSubsidyRefundAmountForMonth(app, monthStr);
    if (!amount) return;
    const date = [app.refundDate1, app.refundDate2, app.refundDate3].find((d) => d && d.slice(0, 7) === monthStr) || app.remittanceDate || '';
    const client = app.internshipCompany || studentProjectClientPair(app.studentId, ctx)?.client || '';
    if (!client) return;
    let projectCode = '';
    if (app.studentId) {
      const pair = studentProjectClientPair(app.studentId, ctx);
      if (pair && pair.client === client) projectCode = pair.projectCode;
    }
    if (!projectCode) {
      const p = (positions || []).find((pp) => pp.company === client);
      projectCode = p?.projectCode || '';
    }
    const key = `${projectCode}||${client}`;
    const entry = (totals[key] ||= { junyuTotal: 0, supplierTotal: 0, items: [] });
    entry.supplierTotal += amount;
    entry.items.push({ studentId: app.studentId || '', item: '國外補助款', amount, date, currency: app.currency || '台幣', invoiceType: '', taxable: false });
  });
  return totals;
}

// 固定制的文件費不是按月比例分攤，是依「第一次收費時間／第二次收費時間」
// 規則各自落在某一個月整筆收取（預設是第一次入境當月、第二次入境當月，
// 也可以設定成入境滿 3/6/9/12 個月或確認錄取即收取）；這裡把每個學生自己
// 符合這個月份的那一筆（或兩筆）固定收費加總進對應的實習單位群組，跟服務
// 費/宿舍費/宿管費那種每月比例分攤的費用分開算，最後合併顯示在同一個
// 「文件費」欄位（amounts.monthlyProcessingFee）。
function buildFixedChargeTotals(monthStr, ctx) {
  const { students, inTaiwanVisaRecords, clientFeeSetupRecords } = ctx;
  const totals = {};
  students.forEach((s) => {
    const pair = studentProjectClientPair(s.id, ctx);
    if (!pair) return;
    const rate = clientFeeSetupRecords.find((r) => (r.projectCode || '') === pair.projectCode && r.client === pair.client);
    if (!rate || rate.billingType !== '固定制') return;
    const visa = inTaiwanVisaRecords.find((v) => v.studentId === s.id) || {};
    const admitDate = studentAdmitDate(s.id, ctx);
    let charge = 0;
    if (resolveFixedChargeMonth(rate.firstChargeDate, { ...visa, admitDate }) === monthStr) charge += Number(rate.firstChargeAmount) || 0;
    if (resolveFixedChargeMonth(rate.secondChargeDate, { ...visa, admitDate }) === monthStr) charge += Number(rate.secondChargeAmount) || 0;
    if (!charge) return;
    const key = `${pair.projectCode}||${pair.client}`;
    totals[key] = (totals[key] || 0) + charge;
  });
  return totals;
}

function parseOtherFeesJson(json) {
  try {
    const arr = json ? JSON.parse(json) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

// 宿舍管理「填寫其他費用」自訂項目可以各自標「廠商代付」或「學生自付」：
// 廠商代付的項目公司要跟客戶收回來，併入客戶請款計算，不能再跟學生收
// (見 StudentBillingPage 的 otherFeesTotal 排除同一批項目)；學生自付的
// 項目維持原本行為，只從學生請款計算收取，不跟客戶收。這裡平分到這個月
// 該宿舍所有「廠商代付」住戶身上(依人頭，跟學生請款計算水電瓦斯的分攤
// 方式一致)，再依各自的實習單位(專案+客戶)加總。
export function buildMonthlyProjectClientVendorOtherFeeTotals(monthStr, ctx) {
  const { dormitories, housingRecords, dormitoryUtilities } = ctx;
  const range = monthRange(monthStr);
  if (!range) return {};
  // 先加總每個客戶分攤到的「未四捨五入」金額，最後才四捨五入一次——不能
  // 像之前那樣先算出每人應攤的四捨五入金額(perHead)、再把這個已經四捨
  // 五入過的數字逐一加到同一個客戶身上：同一個客戶在同一間宿舍如果有
  // 好幾個學生，先四捨五入再加總會跟「先加總、最後才四捨五入一次」算出
  // 不一樣(通常更少)的金額。
  const rawTotals = {};
  (dormitories || []).forEach((d) => {
    const u = (dormitoryUtilities || []).find((x) => x.dormitoryId === d.id && x.month === monthStr);
    if (!u) return;
    const vendorPaidTotal = parseOtherFeesJson(u.otherFees)
      .filter((f) => f.payer === '廠商代付' && (f.type || '支出') === '支出')
      .reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
    if (!vendorPaidTotal) return;
    const residents = (housingRecords || []).filter((h) =>
      h.type === d.name && h.payer === '廠商代付' && dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut) > 0);
    if (!residents.length) return;
    const rawPerHead = vendorPaidTotal / residents.length;
    residents.forEach((h) => {
      const pair = studentProjectClientPair(h.studentId, ctx);
      if (!pair) return;
      const key = `${pair.projectCode}||${pair.client}`;
      rawTotals[key] = (rawTotals[key] || 0) + rawPerHead;
    });
  });
  const totals = {};
  Object.keys(rawTotals).forEach((key) => { totals[key] = Math.round(rawTotals[key]); });
  return totals;
}

// 水電瓦斯費一律由住這間宿舍的學生平分負擔(見 StudentBillingPage 的
// perHead)，不論這筆住宿紀錄的付款方式(學生自付/廠商代付)——不會因為標
// 「廠商代付」就改跟這個學生的實習單位(專案+客戶)請款。這個函式保留只是
// 讓「客戶請款計算」「代收代付(水電瓦斯)」這個欄位繼續存在(可以手動填
// 其他代墊項目)，但水電瓦斯費本身不會再自動算出任何金額到這裡。
export function buildMonthlyProjectClientVendorUtilityTotals() {
  return {};
}

// 宿舍費/宿管費的請款天數跟文件費/服務費的「在台天數」脫鉤——只計算學生
// 這個月「廠商代付」住宿紀錄的天數（見 studentForeignPaidDormDaysForMonth），
// 學生自己付宿舍費的期間不跟客戶收這筆錢。
function buildMonthlyProjectClientDormDayTotals(monthStr, ctx) {
  const { students, housingRecords } = ctx;
  const groups = {};
  (students || []).forEach((s) => {
    const pair = studentProjectClientPair(s.id, ctx);
    if (!pair) return;
    const days = studentForeignPaidDormDaysForMonth(s.id, monthStr, housingRecords);
    if (days <= 0) return;
    const key = `${pair.projectCode}||${pair.client}`;
    (groups[key] ||= { totalDays: 0 }).totalDays += days;
  });
  return groups;
}

export function computeClientBillingForMonth(monthStr, ctx) {
  const range = monthRange(monthStr);
  if (!range) return [];
  const { clientFeeSetupRecords } = ctx;
  const groups = buildMonthlyProjectClientDayTotals(monthStr, ctx, { billable: true });
  const dormDayGroups = buildMonthlyProjectClientDormDayTotals(monthStr, ctx);
  const fixedCharges = buildFixedChargeTotals(monthStr, ctx);
  const dailyExpenseCharges = buildDailyExpenseChargeTotals(monthStr, ctx);
  // 國外補助申請「回款對象=實習單位」的代墊費用直接併入同一筆「代墊費用
  // (供應商)」裡(跟日常支出申請那邊算的是同一個欄位，只是來源不同)，不
  // 需要另外開一個欄位。
  const foreignSubsidyClientCharges = buildForeignSubsidyClientChargeTotals(monthStr, ctx);
  Object.keys(foreignSubsidyClientCharges).forEach((key) => {
    const src = foreignSubsidyClientCharges[key];
    const entry = (dailyExpenseCharges[key] ||= { junyuTotal: 0, supplierTotal: 0, items: [] });
    entry.supplierTotal += src.supplierTotal;
    entry.items = entry.items.concat(src.items);
  });
  const vendorOtherFeeCharges = buildMonthlyProjectClientVendorOtherFeeTotals(monthStr, ctx);
  const vendorUtilityCharges = buildMonthlyProjectClientVendorUtilityTotals(monthStr, ctx);
  // 固定制學生的固定收費、須請款的日常支出申請、廠商代付住宿天數、宿舍
  // 其他費用/水電瓦斯費(廠商代付)都可能落在沒有當月在台天數的月份，這種
  // 情況也要補一個群組才能顯示這筆費用。
  [fixedCharges, dailyExpenseCharges, dormDayGroups, vendorOtherFeeCharges, vendorUtilityCharges].forEach((charges) => {
    Object.keys(charges).forEach((key) => {
      if (groups[key]) return;
      const [projectCode, client] = key.split('||');
      groups[key] = { projectCode, client, totalDays: 0 };
    });
  });
  return Object.values(groups).map((g) => {
    const key = `${g.projectCode}||${g.client}`;
    const rate = clientFeeSetupRecords.find((r) => (r.projectCode || '') === g.projectCode && r.client === g.client);
    const isFixed = rate?.billingType === '固定制';
    const billDorm = !rate || rate.billDormFee !== '否';
    const dormDays = dormDayGroups[key]?.totalDays || 0;
    const amounts = {};
    CLIENT_FEE_KEYS.forEach((k) => {
      if (!billDorm && DORM_FEE_KEYS.includes(k)) { amounts[k] = 0; return; }
      if (k === 'monthlyProcessingFee' && isFixed) { amounts[k] = fixedCharges[key] || 0; return; }
      const rateVal = rate ? (Number(rate[k]) || 0) : 0;
      const days = DORM_FEE_KEYS.includes(k) ? dormDays : g.totalDays;
      amounts[k] = rateVal ? Math.round((rateVal / range.daysInMonth) * days) : 0;
    });
    const dailyExpenseJunyu = dailyExpenseCharges[key]?.junyuTotal || 0;
    const dailyExpenseSupplier = dailyExpenseCharges[key]?.supplierTotal || 0;
    amounts.dailyExpenseChargeJunyu = dailyExpenseJunyu;
    amounts.dailyExpenseChargeSupplier = dailyExpenseSupplier;
    // 宿舍其他費用(廠商代付)：跟宿舍費/宿管費一樣未稅、要計稅，不受
    // billDorm='否' 影響(那個設定只管「不跟這個客戶收宿舍費/宿管費月費
    // 率」，不影響實際發生的廠商代付雜支代墊)。
    let dormOtherFeeCharge = vendorOtherFeeCharges[key] || 0;
    // 代收代付(廠商代付的水電瓦斯費)：純粹代墊，沒有公司服務在裡面，
    // 比照代墊費用(供應商)不計稅，直接算進合計總額。
    const dormUtilityPassThrough = vendorUtilityCharges[key] || 0;
    amounts.dormUtilityPassThrough = dormUtilityPassThrough;
    // 宿舍費(monthlyDormFee)依客戶分三種處理：預設代收代付(鈞羽原封不動
    // 轉付給宿舍、不計稅)；鼎泰豐、金御賞、香繼光維持舊制(留在 amounts.monthlyDormFee 照
    // 原本方式計稅)；寒舍改併入「宿舍其他費用(廠商代付未稅)」(一樣計稅，
    // 只是不要單獨列「宿舍費(未稅)」這一項)。
    const dormFeeCategory = dormFeeCategoryForClient(g.client);
    let collectedDormFee = 0;
    if (dormFeeCategory === 'passThrough') {
      collectedDormFee = amounts.monthlyDormFee;
      amounts.monthlyDormFee = 0;
    } else if (dormFeeCategory === 'otherFee') {
      dormOtherFeeCharge += amounts.monthlyDormFee;
      amounts.monthlyDormFee = 0;
    }
    amounts.dormOtherFeeCharge = dormOtherFeeCharge;
    amounts.collectedDormFee = collectedDormFee;
    // 文件費/機票費/體檢費/服務費/宿舍費(鼎泰豐、金御賞、香繼光)/宿管費/宿舍其他費用(廠商
    // 代付，含寒舍的宿舍費)都是未稅金額，稅金算這些加上「代墊費用(鈞羽
    // 未稅)」的 5%；「代墊費用(供應商)」「代收代付」「代收宿舍費」不計稅。
    // 合計＝以上未稅項目加總 + 稅金 + 代墊費用(供應商) + 代收代付 + 代收
    // 宿舍費。
    const taxableAmount = amounts.monthlyProcessingFee + amounts.monthlyAirfareFee + amounts.monthlyMedicalCheckFee
      + amounts.monthlyServiceFee + amounts.monthlyDormFee + amounts.monthlyDormManageFee + dormOtherFeeCharge + dailyExpenseJunyu;
    const tax = Math.round(taxableAmount * 0.05);
    const total = taxableAmount + tax + dailyExpenseSupplier + dormUtilityPassThrough + collectedDormFee;
    return { projectCode: g.projectCode, client: g.client, totalDays: g.totalDays, amounts, tax, total, dailyExpenseItems: dailyExpenseCharges[key]?.items || [] };
  }).sort((a, b) => (a.client || '').localeCompare(b.client || ''));
}

export function currentMonthStr() {
  return new Date().toISOString().slice(0, 7);
}

export function currentYear() {
  return new Date().getFullYear();
}

export const DORM_EQUIPMENT_ITEM = '宿舍設備';
export const DORM_PNL_BILLABLE_STATUSES = ['已核准', '已匯款'];
const DORM_PROFIT_SHARE_RATE = 0.2;

// 損益細項欄位：收入(住宿費收入、宿舍設備收入、宿舍管理自訂其他收入)、
// 成本(租金、房仲費、水費、電費、瓦斯費、其他費用、宿舍設備支出)——
// 月/宿舍/宿管1/全部宿舍這幾層加總都用同一組欄位，避免每層各寫一次
// 加總邏輯。
const DORM_PNL_INCOME_KEYS = ['housingIncome', 'dormManageFeeIncome', 'dormItemIncome', 'otherIncome', 'utilityIncome', 'evIncome'];
const DORM_PNL_COST_KEYS = ['rentCost', 'agentFeeCost', 'depositLossCost', 'gasCylinderDepositLossCost', 'waterCost', 'electricityCost', 'gasCost', 'otherUtilityCost', 'dormItemCost'];

function sumDormPnlEntries(entries) {
  const sum = {};
  [...DORM_PNL_INCOME_KEYS, ...DORM_PNL_COST_KEYS].forEach((k) => {
    sum[k] = entries.reduce((acc, e) => acc + (e[k] || 0), 0);
  });
  const income = DORM_PNL_INCOME_KEYS.reduce((acc, k) => acc + sum[k], 0);
  const cost = DORM_PNL_COST_KEYS.reduce((acc, k) => acc + sum[k], 0);
  const profit = income - cost;
  return { ...sum, income, cost, profit, bonus: Math.round(profit * DORM_PROFIT_SHARE_RATE) };
}

// 宿舍損益：收入＝住宿費收入(這個月住過這間宿舍的所有紀錄，依付款方式分流：
// 學生自付用住宿紀錄的每月租金(學生實際付的錢)；廠商代付改用該學生實習單位
// (專案+客戶)在「客戶費用建檔」設定的宿舍費費率(公司跟客戶實際收的錢)，不是
// 住宿紀錄上填的租金，兩者都 ÷ 當月天數 × 住在這間宿舍的天數；廠商代付的
// 住戶另外加計「客戶費用建檔」設定的宿管費費率，同樣 ÷ 當月天數 × 住在這
// 間宿舍的天數) + 日常支出申請(項目=宿舍設備、綁定這間宿舍、類型=收入、
// 已核准/已匯款) + 宿舍管理「填寫其他費用」自訂項目標類型=收入的金額
// + 水電瓦斯費收入(這個月住過這間宿舍的所有人依實際住宿天數比例分攤
// 水電瓦斯費、電費另外每人每月固定加收200元(南投竹山再加500元，這筆
// 固定加收也依天數比例收取)，不論付款方式，這是實際跟學生收到的錢，
// 不是只算在成本面) + 電動車月租金收入(住宿紀錄勾選
// 「是否借用電動車」的住戶，依開始租借日~結束租借日跟當月重疊的天數
// 比例計算，跟「學生請款計算」頁面的算法一致)；
// 成本＝租金
// (依租約在當月生效天數 ÷ 當月天數比例計算，起租/退租當月只算部分月份)
// + 房仲費(只算在起租月份) + 押金損失(押金金額－退還押金金額，算
// 在退還押金日期那個月) + 瓦斯空桶押金損失(同一套邏輯，算在退還瓦斯
// 空桶押金日期那個月) + 水費/電費/瓦斯費/其他費用(宿舍管理當月填寫、
// 自訂項目標類型=支出的金額)
// + 日常支出申請(項目=宿舍設備、綁定這間宿舍、類型=支出、已核准/已匯款)；
// 利潤＝收入－成本；分紅＝利潤×20%。最後依宿舍在「宿舍管理」設定的宿管1
// 分類呈現。
//
// 不能排除已經「結案」的宿舍：confirmedClosed 只是 DormManagementPage.jsx
// 自己清單畫面用來把退租後的宿舍歸檔隱藏的標記，不代表這間宿舍結案之前
// 那幾個月的收入/成本沒有真的發生過——跟同一份檔案裡 housingRecords.completed
// 的處理原則一樣(見下面 housingIncome 迴圈的註解)。如果在這裡把整間宿舍
// 濾掉，宿舍一結案，過去已經發生、甚至已經對外請款/發獎金過的月份就會
// 從宿舍損益、公司損益裡憑空消失。
function computeDormResultsForYear(year, ctx) {
  const { dormitories, housingRecords, dormitoryUtilities, dailyExpenseApplications, clientFeeSetupRecords } = ctx;
  const dormResults = (dormitories || []).map((d) => {
    const monthly = [];
    for (let m = 1; m <= 12; m++) {
      const monthStr = `${year}-${String(m).padStart(2, '0')}`;
      const range = monthRange(monthStr);

      let housingIncome = 0;
      let dormManageFeeIncome = 0;
      let evIncome = 0;
      (housingRecords || []).forEach((h) => {
        // h.completed 只是「住宿安排」頁面把已離宿的紀錄從作業清單隱藏掉的
        // 歸檔標記，不代表這筆住宿財務上沒發生過，不能排除，否則舊紀錄一被
        // 標記完成，住宿費/宿管費收入就會從已經發生過的月份裡憑空消失。
        if (h.type !== d.name) return;
        // 電動車月租金：跟 StudentBillingPage.jsx 的 billingFor 同一套規則，
        // 依「開始租借日~結束租借日」(沒填就退回入住日/退宿日)跟當月重疊
        // 的天數比例收取，獨立於下面的住宿費/宿管費天數判斷之外計算，
        // 不會因為住宿天數剛好是0(例如還了車但住宿資料還沒更新)就漏算。
        if (h.hasElectricVehicle) {
          const evStart = h.electricVehicleStartDate || h.checkIn;
          const evEnd = h.electricVehicleEndDate || h.checkOut;
          const evDays = dateOverlapDays(range.start, range.end, evStart, evEnd);
          if (evDays > 0) evIncome += Math.round(((Number(h.electricVehicleMonthlyFee) || 0) / range.daysInMonth) * evDays);
        }
        const days = dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut);
        if (days <= 0) return;
        if (h.payer === '廠商代付') {
          const pair = studentProjectClientPair(h.studentId, ctx);
          const rate = pair && (clientFeeSetupRecords || []).find((r) => (r.projectCode || '') === pair.projectCode && r.client === pair.client);
          if (!rate || rate.billDormFee === '否') return;
          const dormFeeRate = Number(rate.monthlyDormFee) || 0;
          housingIncome += dormFeeRate ? Math.round((dormFeeRate / range.daysInMonth) * days) : 0;
          const dormManageFeeRate = Number(rate.monthlyDormManageFee) || 0;
          dormManageFeeIncome += dormManageFeeRate ? Math.round((dormManageFeeRate / range.daysInMonth) * days) : 0;
        } else {
          housingIncome += h.monthlyRent ? Math.round((Number(h.monthlyRent) / range.daysInMonth) * days) : 0;
        }
      });

      let dormItemIncome = 0;
      let dormItemCost = 0;
      (dailyExpenseApplications || []).forEach((app) => {
        if (app.item !== DORM_EQUIPMENT_ITEM || app.dormId !== d.id) return;
        if ((app.date || '').slice(0, 7) !== monthStr) return;
        if (!DORM_PNL_BILLABLE_STATUSES.includes(app.status)) return;
        const amount = dailyExpenseAmountTwd(app);
        if (!amount) return;
        if ((app.type || '支出') === '收入') dormItemIncome += amount; else dormItemCost += amount;
      });

      // 租金按租約在這個月實際生效的天數比例計算（起租/退租當月只算部分
      // 月份的租金，不是整月租金），沒填起租日就不計租金；沒填退租日視為
      // 租約還沒結束，跟 dateOverlapDays 預設行為一致。
      const leaseDays = d.leaseStart ? dateOverlapDays(range.start, range.end, d.leaseStart, d.leaseEnd) : 0;
      const rentCost = leaseDays > 0 ? Math.round(((Number(d.rent) || 0) / range.daysInMonth) * leaseDays) : 0;
      const leaseStartMonth = d.leaseStart ? d.leaseStart.slice(0, 7) : '';
      const agentFeeCost = (leaseStartMonth === monthStr) ? (Number(d.agentFee) || 0) : 0;
      // 押金損失＝押金金額－退還押金金額，算在退還押金日期那個月（真正確
      // 認損失的時間點）；沒有填退還押金日期就還不算損失，不計入。
      const depositLossCost = (d.depositRefundDate && d.depositRefundDate.slice(0, 7) === monthStr)
        ? (Number(d.deposit) || 0) - (Number(d.depositRefundAmount) || 0) : 0;
      // 瓦斯空桶押金損失：跟房屋押金同一套邏輯，支付押金當下不計成本，退還
      // 押金時才認列「押金－退還金額」的損失，算在退還瓦斯空桶押金日期
      // 那個月。
      const gasCylinderDepositLossCost = (d.gasCylinderDepositRefundDate && d.gasCylinderDepositRefundDate.slice(0, 7) === monthStr)
        ? (Number(d.gasCylinderDeposit) || 0) - (Number(d.gasCylinderDepositRefundAmount) || 0) : 0;
      const u = (dormitoryUtilities || []).find((x) => x.dormitoryId === d.id && x.month === monthStr);
      const waterCost = Number(u?.waterFee) || 0;
      const electricityCost = Number(u?.electricityFee) || 0;
      const gasCost = Number(u?.gasFee) || 0;
      // 宿舍管理「填寫其他費用」自訂項目各自標類型=支出/收入：支出項目照
      // 原本邏輯算進成本，收入項目(例如設備出租收入、回收押金)算進收入，
      // 不會互相混在同一個數字裡。
      const feeEntries = parseOtherFeesJson(u?.otherFees);
      const otherUtilityCost = feeEntries.filter((f) => (f.type || '支出') !== '收入').reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
      const otherIncome = feeEntries.filter((f) => f.type === '收入').reduce((sum, f) => sum + (Number(f.amount) || 0), 0);

      // 水電瓦斯費收入：跟學生請款計算(StudentBillingPage.jsx billingFor)
      // 同一套公式——不論住宿紀錄的付款方式(學生自付/廠商代付)，水電瓦斯費
      // 改成依「這個月實際住的天數」比例分攤(總金額 × 自己天數 ÷ 全部住戶
      // 天數總和)，不是單純依人頭平分，不然只住幾天的學生會跟住滿月的學生
      // 收一樣的錢；電費另外每人每月固定加收 ELECTRICITY_FLAT_FEE_PER_HEAD
      // 元(南投竹山宿舍再加 NANTOU_ZHUSHAN_ELECTRICITY_SURCHARGE_PER_HEAD
      // 元)，這筆固定加收也一併改成依天數比例(住幾天收幾天的比例，不是
      // 不論住幾天都收全額)。這些都是實際跟學生收到的錢，要算成宿舍損益的
      // 收入——不然水電瓦斯費成本面有算，收入面卻完全沒認列，加收的部分
      // 更是整筆漏算。宿舍管理標「廠商宿舍」(d.isVendorDorm)的宿舍不加收
      // 這兩筆固定費用，水電瓦斯其他費用仍照常分攤。
      // 因為每個住戶的分攤金額加總起來本來就等於總金額(除了四捨五入誤差)，
      // 這裡不用像 StudentBillingPage.jsx 那樣逐一算出每個住戶的金額再加總，
      // 直接用宿舍管理當月填寫的金額本身就是水電瓦斯費收入的加總。
      const utilityResidents = utilityResidentsOf(d.name, range, housingRecords);
      const utilityResidentDaysTotal = utilityResidents.reduce((sum, e) => sum + e.days, 0);
      const utilityFlatFeePerDay = d.isVendorDorm ? 0 : ELECTRICITY_FLAT_FEE_PER_HEAD + (isNantouZhushanDorm(d.name) ? NANTOU_ZHUSHAN_ELECTRICITY_SURCHARGE_PER_HEAD : 0);
      const utilityFlatFeeIncome = utilityFlatFeePerDay && range.daysInMonth > 0
        ? Math.round((utilityFlatFeePerDay * utilityResidentDaysTotal) / range.daysInMonth) : 0;
      const utilityIncome = utilityResidentDaysTotal > 0
        ? (Number(u?.waterFee) || 0) + (Number(u?.electricityFee) || 0) + (Number(u?.gasFee) || 0) + utilityFlatFeeIncome
        : 0;

      monthly.push({
        month: m,
        ...sumDormPnlEntries([{ housingIncome, dormManageFeeIncome, dormItemIncome, otherIncome, utilityIncome, evIncome, rentCost, agentFeeCost, depositLossCost, gasCylinderDepositLossCost, waterCost, electricityCost, gasCost, otherUtilityCost, dormItemCost }]),
      });
    }
    const yearTotal = sumDormPnlEntries(monthly);
    return { dormId: d.id, dormName: d.name, manager1: d.manager1 || '未指定宿管1', branch: d.branch || '未指定單位', monthly, yearTotal };
  });

  return dormResults;
}

// 依宿舍在「宿舍管理」設定的宿管1分類呈現。
export function computeDormProfitLossForYear(year, ctx) {
  const dormResults = computeDormResultsForYear(year, ctx);
  const byManager = {};
  dormResults.forEach((d) => { (byManager[d.manager1] ||= []).push(d); });
  return Object.keys(byManager).sort((a, b) => a.localeCompare(b)).map((manager1) => {
    const dorms = byManager[manager1].sort((a, b) => a.dormName.localeCompare(b.dormName));
    const managerMonthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ...sumDormPnlEntries(dorms.map((d) => d.monthly[i])) }));
    const managerYearTotal = sumDormPnlEntries(managerMonthly);
    return { manager1, dorms, managerMonthly, managerYearTotal };
  });
}

// 依宿舍在「宿舍管理」設定的「所屬單位」(台北總部/台中分公司/台南分公司/
// 宜蘭分公司)分類呈現——跟依宿管1分組是互相獨立的兩種分類方式，共用同一批
// 逐月損益明細(computeDormResultsForYear)，不會算出兩種不同的數字，只是
// 分組依據不同。
export function computeDormProfitLossByBranchForYear(year, ctx) {
  const dormResults = computeDormResultsForYear(year, ctx);
  const byBranch = {};
  dormResults.forEach((d) => { (byBranch[d.branch] ||= []).push(d); });
  return Object.keys(byBranch).sort((a, b) => a.localeCompare(b)).map((branch) => {
    const dorms = byBranch[branch].sort((a, b) => a.dormName.localeCompare(b.dormName));
    const branchMonthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ...sumDormPnlEntries(dorms.map((d) => d.monthly[i])) }));
    const branchYearTotal = sumDormPnlEntries(branchMonthly);
    return { branch, dorms, branchMonthly, branchYearTotal };
  });
}

// 全部宿舍（跨所有宿管1）合計，供頁面上方的總覽表使用。
export function sumDormProfitLossGroups(managerGroups) {
  const grandMonthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ...sumDormPnlEntries(managerGroups.map((g) => g.managerMonthly[i])) }));
  const grandTotal = sumDormPnlEntries(grandMonthly);
  return { grandMonthly, grandTotal };
}
