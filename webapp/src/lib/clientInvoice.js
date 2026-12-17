// Ported from generateClientInvoice/buildInvoiceSummarySheet_/
// buildInvoiceDetailSheet_ in apps-script/Code.gs.

import {
  resolveFixedChargeMonth, studentAdmitDate, buildDailyExpenseChargeTotals, studentForeignPaidDormDaysForMonth,
  buildMonthlyProjectClientVendorOtherFeeTotals, buildMonthlyProjectClientVendorUtilityTotals, dormFeeCategoryForClient,
} from './bonus';

export const COMPANY_INFO = {
  name: '鈞羽有限公司',
  addressZh: '新北市板橋區文化路2段90號5樓',
  addressEn: '5F., No.90, Sec. 2, Wenhua Rd., Banqiao Dist., New Taipei City 220, Taiwan (R.O.C.)',
  bank: '玉山銀行 板橋分行 808-1171',
  account: '鈞羽有限公司',
  accountNumber: '1171-940-046586',
  contactName: '陳韋廷',
  tel: '0937460893 ; 02-6637-3899 # 79',
  email: 'wtaman1001@gmail.com、manatee@tsaipei.com',
};

function monthRangeYMD(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  return { start, end, daysInMonth: end.getDate(), year: y, month: m };
}

function dateOverlapDays(rangeStart, rangeEnd, entryStr, exitStr) {
  if (!entryStr) return 0;
  const entry = new Date(`${entryStr}T00:00:00`);
  if (Number.isNaN(entry.getTime())) return 0;
  const exit = exitStr ? new Date(`${exitStr}T00:00:00`) : rangeEnd;
  const s = entry < rangeStart ? rangeStart : entry;
  const e = exit > rangeEnd ? rangeEnd : exit;
  if (e < s) return 0;
  return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
}

// 任職天數起算日改用「實習開始1/2」(沒填的舊資料退回對應那次入台時間)，
// 不是簽證入境當天——入境到實際開始實習之間可能還有幾天(例如體檢/報到
// 流程)，這幾天不算任職天數，服務費/文件費依比例分攤時才不會多算。
function studentDaysInTaiwan(visaRecords, studentId, range) {
  const v = visaRecords.find((x) => x.studentId === studentId);
  if (!v) return 0;
  return dateOverlapDays(range.start, range.end, v.internshipStartDate1 || v.firstEntryDate, v.firstExitDate)
    + dateOverlapDays(range.start, range.end, v.internshipStartDate2 || v.secondEntryDate, v.secondExitDate);
}

// 到職日(start)固定用「實習開始1/2」(在台簽證追蹤填的，各自預設帶入
// 第一次/第二次入台時間、可手動改成跟簽證入境時間不同的實際到職日)，
// 依這個月請款落在第一次還是第二次在台期間決定用哪一個；還沒填實習
// 開始1/2 的舊資料退回用對應那次入境時間顯示。
function studentStintDates(visaRecords, studentId, range) {
  const v = visaRecords.find((x) => x.studentId === studentId);
  if (!v) return { start: '', end: '' };
  if (dateOverlapDays(range.start, range.end, v.internshipStartDate1 || v.firstEntryDate, v.firstExitDate) > 0) {
    return { start: v.internshipStartDate1 || v.firstEntryDate || '', end: v.firstExitDate || '' };
  }
  if (dateOverlapDays(range.start, range.end, v.internshipStartDate2 || v.secondEntryDate, v.secondExitDate) > 0) {
    return { start: v.internshipStartDate2 || v.secondEntryDate || '', end: v.secondExitDate || '' };
  }
  return { start: v.internshipStartDate1 || v.firstEntryDate || '', end: v.firstExitDate || '' };
}

function studentMatchFor(studentId, { matches, admittedList }) {
  const a = admittedList.find((x) => {
    const m = matches.find((mm) => mm.id === x.matchId);
    return m && m.studentId === studentId;
  });
  let m = a ? matches.find((mm) => mm.id === a.matchId) : null;
  if (!m) m = matches.find((mm) => mm.studentId === studentId);
  return m || null;
}

function studentPositionFor(studentId, ctx) {
  const m = studentMatchFor(studentId, ctx);
  if (!m) return null;
  return ctx.positions.find((pp) => pp.id === m.positionId) || null;
}

export function computeClientInvoice(projectCode, client, monthStr, ctx) {
  const { students, clientFeeSetupRecords, inTaiwanVisaRecords, housingRecords } = ctx;
  const range = monthRangeYMD(monthStr);
  const feeSetup = clientFeeSetupRecords.find((r) => (r.projectCode || '') === (projectCode || '') && r.client === client);

  const studentRows = [];
  let no = 1;
  let earliestDate = null;
  // 寒舍的宿舍費(monthlyDormFee)不留在學生自己的列裡，改併入「宿舍其他
  // 費用(廠商代付)」整間宿舍一筆的加總——跟 vendorOtherFeeCharges 來源不同
  // 筆錢，但最後顯示/計稅都在同一欄，所以這裡先各自學生累加起來，最後
  // 跟 vendorOtherFeeCharges 的金額加在一起。
  let dormFeeToOtherFeeTotal = 0;
  students.forEach((s) => {
    const p = studentPositionFor(s.id, ctx);
    if (!p || (p.projectCode || '') !== (projectCode || '') || p.company !== client) return;

    const v = inTaiwanVisaRecords.find((x) => x.studentId === s.id);
    if (v?.firstEntryDate) {
      const d = new Date(`${v.firstEntryDate}T00:00:00`);
      if (!Number.isNaN(d.getTime()) && (!earliestDate || d < earliestDate)) earliestDate = d;
    }

    const days = studentDaysInTaiwan(inTaiwanVisaRecords, s.id, range);

    // 固定制的文件費是一次性款項，依第一次/第二次收費時間規則各自落在某一
    // 個月整筆收取，不是按月比例分攤；這筆費用可能落在學生當月在台天數為
    // 0 的月份（例如確認錄取當月就先收第一筆款項），所以要獨立判斷是否要
    // 把這個學生留在這份請款明細裡。
    const isFixed = feeSetup?.billingType === '固定制';
    let fixedCharge = 0;
    if (isFixed) {
      const chargeCtx = { firstEntryDate: v?.firstEntryDate, secondEntryDate: v?.secondEntryDate, admitDate: studentAdmitDate(s.id, ctx) };
      if (resolveFixedChargeMonth(feeSetup.firstChargeDate, chargeCtx) === monthStr) fixedCharge += Number(feeSetup.firstChargeAmount) || 0;
      if (resolveFixedChargeMonth(feeSetup.secondChargeDate, chargeCtx) === monthStr) fixedCharge += Number(feeSetup.secondChargeAmount) || 0;
    }
    // 宿舍費/宿管費只能跟學生實際住「廠商代付」宿舍的天數掛鉤，不是在台
    // 天數——學生自己付宿舍費的期間，公司沒有實際付出宿舍成本，不應該再
    // 跟客戶收這筆錢，跟 computeClientBillingForMonth 一致。這裡要在判斷
    // 要不要把這個學生留在明細裡之前就先算出來：學生在台天數是0(例如
    // 在台簽證追蹤那邊剛好缺這個月的紀錄)、但這個月仍實際住在「廠商代付」
    // 宿舍的話，宿舍費/宿管費還是要照收，不能因為在台天數是0就連這個
    // 學生整列都跳過，不然這個月的宿舍費/宿管費收入會比
    // computeClientBillingForMonth(畫面上即時試算)算出來的少一大截。
    const dormDays = studentForeignPaidDormDaysForMonth(s.id, monthStr, housingRecords);
    if (days <= 0 && !fixedCharge && dormDays <= 0) return;
    const stint = days > 0
      ? studentStintDates(inTaiwanVisaRecords, s.id, range)
      : { start: v?.internshipStartDate1 || v?.firstEntryDate || '', end: v?.firstExitDate || '' };
    // 實習場域：這個學生媒合到的職缺底下實際指定的場域(matches.venue)，
    // 同一個統編底下如果有好幾個場域(例如同一間公司不同廠區)，合併帳單
    // 才能分辨每個學生是在哪個場域；沒有場域資料就留空。
    const venue = studentMatchFor(s.id, ctx)?.venue || '';
    const serviceFee = feeSetup?.monthlyServiceFee ? Math.round((Number(feeSetup.monthlyServiceFee) / range.daysInMonth) * days) : 0;
    const airfareFee = feeSetup?.monthlyAirfareFee ? Math.round((Number(feeSetup.monthlyAirfareFee) / range.daysInMonth) * days) : 0;
    const medicalCheckFee = feeSetup?.monthlyMedicalCheckFee ? Math.round((Number(feeSetup.monthlyMedicalCheckFee) / range.daysInMonth) * days) : 0;
    const dormManageFee = feeSetup?.monthlyDormManageFee ? Math.round((Number(feeSetup.monthlyDormManageFee) / range.daysInMonth) * dormDays) : 0;
    const rawDormFee = feeSetup?.monthlyDormFee ? Math.round((Number(feeSetup.monthlyDormFee) / range.daysInMonth) * dormDays) : 0;
    // 宿舍費依客戶分三種處理，跟 computeClientBillingForMonth 一致：預設
    // 代收代付性質(鈞羽原封不動轉付給宿舍、不計稅、不算進這個學生的「請款
    // 金額」小計，另外獨立一欄「代收宿舍費」)；鼎泰豐、金御賞、香繼光維持舊制(宿舍費仍
    // 計稅、算進請款金額)；寒舍改併入「宿舍其他費用(廠商代付)」整間宿舍
    // 一筆的加總，不留在這個學生自己的列裡。
    const dormFeeCategory = dormFeeCategoryForClient(client);
    const dormFee = dormFeeCategory === 'taxed' ? rawDormFee : 0;
    const collectedDormFee = dormFeeCategory === 'passThrough' ? rawDormFee : 0;
    if (dormFeeCategory === 'otherFee') dormFeeToOtherFeeTotal += rawDormFee;
    const processingFee = isFixed ? fixedCharge : (feeSetup?.monthlyProcessingFee ? Math.round((Number(feeSetup.monthlyProcessingFee) / range.daysInMonth) * days) : 0);

    studentRows.push({
      no: no++, name: s.originalName || s.chineseName || '', passport: s.passportNumber || '',
      startDate: stint.start, endDate: stint.end, days, serviceFee, dormManageFee, dormFee, processingFee, airfareFee, medicalCheckFee, venue, collectedDormFee,
      total: serviceFee + dormManageFee + dormFee + processingFee + airfareFee + medicalCheckFee,
    });
  });

  // 日常支出申請選了這個實習單位當「須請款」對象的，併入明細裡各成一列，
  // 跟學生明細分開放一個表格，姓名欄放學生＋項目名稱方便辨識；開「鈞羽
  // 發票」的要計稅，開「供應商發票」或「無須發票」的不計稅，邏輯跟
  // computeClientBillingForMonth 一致。
  const dailyExpenseCharges = buildDailyExpenseChargeTotals(monthStr, ctx);
  const expenseItems = dailyExpenseCharges[`${projectCode || ''}||${client}`]?.items || [];
  const expenseRows = expenseItems.map((it) => {
    const s = it.studentId ? students.find((x) => x.id === it.studentId) : null;
    const studentLabel = s ? (s.chineseName || s.originalName || '') : '';
    return {
      no: no++, name: [studentLabel, it.item].filter(Boolean).join(' - ') || it.item || '代墊費用', passport: '',
      startDate: it.date, endDate: it.date, days: '', serviceFee: 0, dormManageFee: 0, dormFee: 0, processingFee: 0,
      total: it.amount, item: it.item || '', invoiceType: it.invoiceType || '', taxable: it.taxable,
    };
  });

  // 宿舍其他費用(廠商代付)：跟學生明細/代墊費用明細分開，整間宿舍一筆
  // (不分攤到哪個學生身上)，列進明細表，稅金一起算 5%，邏輯跟
  // computeClientBillingForMonth 一致。
  const vendorOtherFeeCharges = buildMonthlyProjectClientVendorOtherFeeTotals(monthStr, ctx);
  const dormOtherFeeAmount = (vendorOtherFeeCharges[`${projectCode || ''}||${client}`] || 0) + dormFeeToOtherFeeTotal;
  const dormOtherFeeRows = dormOtherFeeAmount ? [{
    no: no++, name: '宿舍其他費用(廠商代付)', passport: '',
    startDate: '', endDate: '', days: '', serviceFee: 0, dormManageFee: 0, dormFee: 0, processingFee: 0,
    total: dormOtherFeeAmount, item: '宿舍其他費用', invoiceType: '', taxable: true,
  }] : [];

  // 代收代付(廠商代付的水電瓦斯費)：純代墊、不計稅，邏輯跟
  // computeClientBillingForMonth 一致。
  const vendorUtilityCharges = buildMonthlyProjectClientVendorUtilityTotals(monthStr, ctx);
  const dormUtilityAmount = vendorUtilityCharges[`${projectCode || ''}||${client}`] || 0;
  const dormUtilityRows = dormUtilityAmount ? [{
    no: no++, name: '代收代付(水電瓦斯)', passport: '',
    startDate: '', endDate: '', days: '', serviceFee: 0, dormManageFee: 0, dormFee: 0, processingFee: 0,
    total: dormUtilityAmount, item: '代收代付', invoiceType: '', taxable: false,
  }] : [];

  if (!studentRows.length && !expenseRows.length && !dormOtherFeeRows.length && !dormUtilityRows.length) return null;

  let periodNumber = 1;
  if (earliestDate) {
    periodNumber = (range.year - earliestDate.getFullYear()) * 12 + (range.month - (earliestDate.getMonth() + 1)) + 1;
    if (periodNumber < 1) periodNumber = 1;
  }
  const periodLabel = `第${periodNumber}期`;

  const categoryTotals = {
    processingFee: studentRows.reduce((sum, r) => sum + r.processingFee, 0),
    airfareFee: studentRows.reduce((sum, r) => sum + r.airfareFee, 0),
    medicalCheckFee: studentRows.reduce((sum, r) => sum + r.medicalCheckFee, 0),
    serviceFee: studentRows.reduce((sum, r) => sum + r.serviceFee, 0),
    dormFee: studentRows.reduce((sum, r) => sum + r.dormFee, 0),
    dormManageFee: studentRows.reduce((sum, r) => sum + r.dormManageFee, 0),
    dailyExpenseJunyu: expenseRows.filter((r) => r.taxable).reduce((sum, r) => sum + r.total, 0),
    dailyExpenseSupplier: expenseRows.filter((r) => !r.taxable).reduce((sum, r) => sum + r.total, 0),
    dormOtherFee: dormOtherFeeAmount,
    dormUtility: dormUtilityAmount,
    collectedDormFee: studentRows.reduce((sum, r) => sum + (r.collectedDormFee || 0), 0),
  };

  // 文件費/服務費/宿管費/宿舍費(鼎泰豐、金御賞、香繼光)/宿舍其他費用(廠商代付，含寒舍的
  // 宿舍費)、開鈞羽發票的代墊費用都是未稅金額，稅金算這些的 5%；代墊費用
  // (供應商發票/無須發票)、代收代付(水電瓦斯)、代收宿舍費不計稅。學生列的
  // total 不含代收宿舍費(宿舍費已經代收代付化的學生 dormFee=0)，所以小計
  // (subtotal)要另外把 collectedDormFee 加回來，請款總額＝小計＋稅金。
  const rows = [...studentRows, ...expenseRows, ...dormOtherFeeRows, ...dormUtilityRows];
  const subtotal = rows.reduce((sum, r) => sum + r.total, 0) + categoryTotals.collectedDormFee;
  const taxableSubtotal = categoryTotals.processingFee + categoryTotals.airfareFee + categoryTotals.medicalCheckFee
    + categoryTotals.serviceFee + categoryTotals.dormFee + categoryTotals.dormManageFee + categoryTotals.dormOtherFee + categoryTotals.dailyExpenseJunyu;
  const tax = Math.round(taxableSubtotal * 0.05);
  const grandTotal = subtotal + tax;

  return { rows, studentRows, expenseRows, categoryTotals, range, periodLabel, subtotal, tax, grandTotal, taxId: feeSetup?.taxId || '' };
}

// 合併帳單：同一個統一編號可能底下有好幾個專案／客戶名稱(不同實習單位
// 分開簽約)，但開給客戶的請款單是以「統編」為單位，要合併成一張。學生
// 明細/代墊費用明細把每個專案的列表接起來、重新編號(不要每個專案各自
// 從1開始)；學生列的「實習場域」(site)優先用這個學生自己媒合到的實習
// 單位場域(studentRows 的 venue，同一個統編底下可能好幾個場域)，沒有
// 場域資料才退回顯示客戶名稱；代墊費用明細不是個別學生的場域資訊，一律
// 顯示客戶名稱。各分類金額/未稅小計/稅金/請款總額都是直接加總每個專案
// 的數字(稅金用各自專案已經四捨五入過的值加總，不重新對合併後的課稅
// 基礎算一次，跟各專案自己的請款單金額才會對得起來)；期數不同就用「、」
// 接起來顯示，年月區間預期同一個月所以直接沿用第一筆。
export function mergeClientInvoices(entries) {
  if (!entries.length) return null;
  let no = 1;
  const studentRows = entries.flatMap(({ client, invoice }) => invoice.studentRows.map((r) => ({ ...r, no: no++, site: r.venue || client })));
  const expenseRows = entries.flatMap(({ client, invoice }) => invoice.expenseRows.map((r) => ({ ...r, no: no++, site: client })));
  const invoices = entries.map((e) => e.invoice);
  const categoryTotals = {};
  Object.keys(invoices[0].categoryTotals).forEach((k) => {
    categoryTotals[k] = invoices.reduce((sum, inv) => sum + (inv.categoryTotals[k] || 0), 0);
  });
  const periodLabel = [...new Set(invoices.map((inv) => inv.periodLabel))].join('、');
  return {
    rows: [...studentRows, ...expenseRows],
    studentRows,
    expenseRows,
    categoryTotals,
    range: invoices[0].range,
    periodLabel,
    subtotal: invoices.reduce((sum, inv) => sum + inv.subtotal, 0),
    tax: invoices.reduce((sum, inv) => sum + inv.tax, 0),
    grandTotal: invoices.reduce((sum, inv) => sum + inv.grandTotal, 0),
    taxId: invoices[0].taxId,
  };
}
