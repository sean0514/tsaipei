import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import {
  computeDormProfitLossForYear, computeDormProfitLossByBranchForYear, sumDormProfitLossGroups, currentYear, DORM_EQUIPMENT_ITEM, DORM_PNL_BILLABLE_STATUSES,
  monthRange, dateOverlapDays, studentProjectClientPair,
  ELECTRICITY_FLAT_FEE_PER_HEAD, isNantouZhushanDorm, NANTOU_ZHUSHAN_ELECTRICITY_SURCHARGE_PER_HEAD, utilityResidentsOf,
} from '../../lib/bonus';
import { downloadXlsx, addTableSheet } from '../../lib/xlsxExport';

function parseOtherFees(json) {
  try { const arr = json ? JSON.parse(json) : []; return Array.isArray(arr) ? arr : []; } catch { return []; }
}

// 可以點數字看逐筆明細的細項——不含「宿舍設備收入/支出」(已經有自己的
// 「宿舍設備收支明細」按鈕)跟幾個合計列(income/cost/profit/bonus)。
const DETAILABLE_KEYS = ['housingIncome', 'dormManageFeeIncome', 'otherIncome', 'utilityIncome', 'evIncome', 'rentCost', 'agentFeeCost', 'depositLossCost', 'gasCylinderDepositLossCost', 'waterCost', 'electricityCost', 'gasCost', 'otherUtilityCost'];

// 各損益細項的逐筆明細：跟 lib/bonus.js computeDormProfitLossForYear 裡
// 同一套公式，只是這裡不加總、改成列出每一筆對應紀錄方便核對來源。
function detailEntriesFor(key, rawDorm, monthStr, ctx) {
  const { housingRecords, dormitoryUtilities, clientFeeSetupRecords, students } = ctx;
  const range = monthRange(monthStr);
  const studentName = (id) => { const s = (students || []).find((x) => x.id === id); return s?.chineseName || s?.originalName || '(未知學生)'; };
  const residentsOf = () => (housingRecords || []).filter((h) => h.type === rawDorm.name && dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut) > 0);
  const utilFor = () => (dormitoryUtilities || []).find((x) => x.dormitoryId === rawDorm.id && x.month === monthStr);

  if (key === 'housingIncome' || key === 'dormManageFeeIncome') {
    return residentsOf().map((h) => {
      const days = dateOverlapDays(range.start, range.end, h.checkIn, h.checkOut);
      if (h.payer === '廠商代付') {
        const pair = studentProjectClientPair(h.studentId, ctx);
        const rate = pair && (clientFeeSetupRecords || []).find((r) => (r.projectCode || '') === pair.projectCode && r.client === pair.client);
        if (!rate || rate.billDormFee === '否') return null;
        const rateAmount = key === 'housingIncome' ? (Number(rate.monthlyDormFee) || 0) : (Number(rate.monthlyDormManageFee) || 0);
        const amount = rateAmount ? Math.round((rateAmount / range.daysInMonth) * days) : 0;
        if (!amount) return null;
        return { desc: `${studentName(h.studentId)}（廠商代付，客戶費用建檔費率 ${rateAmount.toLocaleString()}/月 × ${days}/${range.daysInMonth}天）`, amount };
      }
      if (key === 'dormManageFeeIncome') return null;
      const amount = h.monthlyRent ? Math.round((Number(h.monthlyRent) / range.daysInMonth) * days) : 0;
      if (!amount) return null;
      return { desc: `${studentName(h.studentId)}（學生自付，租金 ${Number(h.monthlyRent).toLocaleString()}/月 × ${days}/${range.daysInMonth}天）`, amount };
    }).filter(Boolean);
  }

  if (key === 'evIncome') {
    return (housingRecords || [])
      .filter((h) => h.type === rawDorm.name && h.hasElectricVehicle)
      .map((h) => {
        const evStart = h.electricVehicleStartDate || h.checkIn;
        const evEnd = h.electricVehicleEndDate || h.checkOut;
        const evDays = dateOverlapDays(range.start, range.end, evStart, evEnd);
        if (evDays <= 0) return null;
        const amount = Math.round(((Number(h.electricVehicleMonthlyFee) || 0) / range.daysInMonth) * evDays);
        if (!amount) return null;
        return { desc: `${studentName(h.studentId)}（電動車租借 ${evStart || '—'}~${evEnd || '—'}，租借 ${evDays}/${range.daysInMonth}天）`, amount };
      })
      .filter(Boolean);
  }

  if (key === 'otherIncome' || key === 'otherUtilityCost') {
    const wantIncome = key === 'otherIncome';
    return parseOtherFees(utilFor()?.otherFees)
      .filter((f) => (f.type === '收入') === wantIncome)
      .map((f) => ({ desc: `${f.label || '未命名'}${!wantIncome ? `（${f.payer || '學生自付'}）` : ''}`, amount: Number(f.amount) || 0 }))
      .filter((e) => e.amount);
  }

  if (key === 'waterCost' || key === 'electricityCost' || key === 'gasCost') {
    const fieldMap = { waterCost: 'waterFee', electricityCost: 'electricityFee', gasCost: 'gasFee' };
    const amount = Number(utilFor()?.[fieldMap[key]]) || 0;
    return amount ? [{ desc: '宿舍管理當月填寫金額', amount }] : [];
  }

  if (key === 'utilityIncome') {
    const residents = utilityResidentsOf(rawDorm.name, range, housingRecords);
    if (residents.length === 0) return [];
    const u = utilFor();
    const residentDaysTotal = residents.reduce((sum, e) => sum + e.days, 0);
    const perDayShare = (amount, days) => Math.round(((Number(amount) || 0) * days) / residentDaysTotal);
    const flatFeeTotal = rawDorm.isVendorDorm ? 0 : ELECTRICITY_FLAT_FEE_PER_HEAD + (isNantouZhushanDorm(rawDorm.name) ? NANTOU_ZHUSHAN_ELECTRICITY_SURCHARGE_PER_HEAD : 0);
    return residents.map(({ h, days }) => {
      const waterShare = perDayShare(u?.waterFee, days);
      const electricityShare = perDayShare(u?.electricityFee, days) + (flatFeeTotal ? Math.round((flatFeeTotal / range.daysInMonth) * days) : 0);
      const gasShare = perDayShare(u?.gasFee, days);
      return {
        desc: `${studentName(h.studentId)}（水${waterShare}+電${electricityShare}+瓦斯${gasShare}，依住${days}/${residentDaysTotal}天比例分攤）`,
        amount: waterShare + electricityShare + gasShare,
      };
    });
  }

  if (key === 'rentCost') {
    const leaseDays = rawDorm.leaseStart ? dateOverlapDays(range.start, range.end, rawDorm.leaseStart, rawDorm.leaseEnd) : 0;
    if (leaseDays <= 0) return [];
    const amount = Math.round(((Number(rawDorm.rent) || 0) / range.daysInMonth) * leaseDays);
    return amount ? [{ desc: `租約生效 ${leaseDays}/${range.daysInMonth} 天 × 租金 ${Number(rawDorm.rent || 0).toLocaleString()}/月`, amount }] : [];
  }

  if (key === 'agentFeeCost') {
    const leaseStartMonth = rawDorm.leaseStart ? rawDorm.leaseStart.slice(0, 7) : '';
    if (leaseStartMonth !== monthStr) return [];
    const amount = Number(rawDorm.agentFee) || 0;
    return amount ? [{ desc: '起租月份房仲費', amount }] : [];
  }

  if (key === 'depositLossCost') {
    if (!rawDorm.depositRefundDate || rawDorm.depositRefundDate.slice(0, 7) !== monthStr) return [];
    const amount = (Number(rawDorm.deposit) || 0) - (Number(rawDorm.depositRefundAmount) || 0);
    return amount ? [{ desc: `押金 ${Number(rawDorm.deposit || 0).toLocaleString()} － 退還押金 ${Number(rawDorm.depositRefundAmount || 0).toLocaleString()}（退還日 ${rawDorm.depositRefundDate}）`, amount }] : [];
  }

  if (key === 'gasCylinderDepositLossCost') {
    if (!rawDorm.gasCylinderDepositRefundDate || rawDorm.gasCylinderDepositRefundDate.slice(0, 7) !== monthStr) return [];
    const amount = (Number(rawDorm.gasCylinderDeposit) || 0) - (Number(rawDorm.gasCylinderDepositRefundAmount) || 0);
    return amount ? [{ desc: `瓦斯空桶押金 ${Number(rawDorm.gasCylinderDeposit || 0).toLocaleString()} － 退還 ${Number(rawDorm.gasCylinderDepositRefundAmount || 0).toLocaleString()}（退還日 ${rawDorm.gasCylinderDepositRefundDate}）`, amount }] : [];
  }

  return [];
}

const MONTH_LABELS = Array.from({ length: 12 }, (_, i) => `${i + 1}月`);

const LINE_ITEMS = [
  { key: 'housingIncome', label: '住宿費收入' },
  { key: 'dormManageFeeIncome', label: '宿管費收入' },
  { key: 'dormItemIncome', label: '宿舍設備收入(日常支出申請)' },
  { key: 'otherIncome', label: '其他收入(宿舍管理自訂項目)' },
  { key: 'utilityIncome', label: '水電瓦斯費收入(學生請款計算)' },
  { key: 'evIncome', label: '電動車月租金收入' },
  { key: 'income', label: '收入合計', bold: true },
  { key: 'rentCost', label: '租金' },
  { key: 'agentFeeCost', label: '房仲費' },
  { key: 'depositLossCost', label: '押金損失(押金-退還押金)' },
  { key: 'gasCylinderDepositLossCost', label: '瓦斯空桶押金損失(押金-退還押金)' },
  { key: 'waterCost', label: '水費' },
  { key: 'electricityCost', label: '電費' },
  { key: 'gasCost', label: '瓦斯費' },
  { key: 'otherUtilityCost', label: '其他費用' },
  { key: 'dormItemCost', label: '宿舍設備支出(日常支出申請)' },
  { key: 'cost', label: '成本合計', bold: true },
  { key: 'profit', label: '利潤', bold: true, signed: true },
  { key: 'bonus', label: '分紅(利潤×20%)', bold: true, signed: true },
];

function fmt(n) {
  return (n || 0).toLocaleString();
}

// 可選年份＝實際有資料的年份（住宿紀錄入住/退房、宿舍管理填寫的水電瓦斯其他費用、
// 日常支出申請、宿舍租約起始/押金退還日），而不是讓使用者輸入任何數字卻看到空表。
function availableYears(ctx) {
  const years = new Set([currentYear()]);
  const addYearFromDate = (dateStr) => {
    const y = parseInt((dateStr || '').slice(0, 4), 10);
    if (y) years.add(y);
  };
  (ctx.housingRecords || []).forEach((h) => { addYearFromDate(h.checkIn); addYearFromDate(h.checkOut); });
  (ctx.dormitoryUtilities || []).forEach((u) => { addYearFromDate(u.month); });
  (ctx.dailyExpenseApplications || []).forEach((app) => { addYearFromDate(app.date); });
  (ctx.dormitories || []).forEach((d) => { addYearFromDate(d.leaseStart); addYearFromDate(d.depositRefundDate); });
  return Array.from(years).sort((a, b) => b - a);
}

function PnlTable({ monthly, yearTotal, onDetail }) {
  return (
    <div className="table-wrap sticky-header">
      <table>
        <thead>
          <tr><th>損益細項</th>{MONTH_LABELS.map((l) => <th key={l}>{l}</th>)}<th>合計</th></tr>
        </thead>
        <tbody>
          {LINE_ITEMS.map((item) => {
            const canDetail = onDetail && DETAILABLE_KEYS.includes(item.key);
            return (
              <tr key={item.key}>
                <td style={{ fontWeight: item.bold ? 600 : 400 }}>{item.label}</td>
                {monthly.map((m) => (
                  <td key={m.month} style={{ fontWeight: item.bold ? 600 : 400, color: item.signed && m[item.key] < 0 ? 'var(--danger)' : undefined }}>
                    {canDetail && m[item.key] ? (
                      <button type="button" className="link-button" onClick={() => onDetail(item.key, m.month)}>{fmt(m[item.key])}</button>
                    ) : fmt(m[item.key])}
                  </td>
                ))}
                <td style={{ fontWeight: 600, color: item.signed && yearTotal[item.key] < 0 ? 'var(--danger)' : undefined }}>{fmt(yearTotal[item.key])}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// 宿舍損益：收入=住宿費收入(不分付款方式)+日常支出申請(宿舍設備收入)；
// 成本=租金/房仲費/水費/電費/瓦斯費/其他費用+日常支出申請(宿舍設備支出)；
// 利潤=收入-成本；分紅=利潤×20%；最後依宿舍管理設定的宿管1分類顯示 1-12 月。
export default function DormProfitLossPage() {
  useOutletContext();
  const { rows: dormitories, loading: loadingDorms } = useCollection('tsaipei_dormitories');
  const { rows: housingRecords, loading: loadingHousing } = useCollection('tsaipei_housingRecords');
  const { rows: dormitoryUtilities, loading: loadingUtilities } = useCollection('tsaipei_dormitoryUtilities');
  const { rows: dailyExpenseApplications, loading: loadingApps } = useCollection('tsaipei_dailyExpenseApplications');
  const { rows: students } = useCollection('tsaipei_students');
  const { rows: matches } = useCollection('tsaipei_matches');
  const { rows: positions } = useCollection('tsaipei_positions');
  const { rows: admittedList } = useCollection('tsaipei_admittedList');
  const { rows: clientFeeSetupRecords } = useCollection('tsaipei_clientFeeSetup');
  const [year, setYear] = useState(currentYear());
  const [detailDorm, setDetailDorm] = useState(null);
  const [lineDetail, setLineDetail] = useState(null); // { dormId, dormName, key, label, month } or null

  // 「宿舍設備支出(日常支出申請)」這一項的明細：跟 bonus.js 算 dormItemCost/
  // dormItemIncome 用同一套篩選條件（項目=宿舍設備、綁定這間宿舍、已核准/
  // 已匯款），只是這裡列出單筆紀錄而不是加總。periodPrefix 傳年份(4字元)
  // 就是整年明細按鈕用的範圍，傳月份(7字元 YYYY-MM)就是下載報表單月分頁用的範圍。
  function dormItemEntriesFor(dormId, periodPrefix = String(year)) {
    return dailyExpenseApplications
      .filter((app) => app.item === DORM_EQUIPMENT_ITEM && app.dormId === dormId)
      .filter((app) => (app.date || '').startsWith(periodPrefix))
      .filter((app) => DORM_PNL_BILLABLE_STATUSES.includes(app.status))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  const ctx = {
    dormitories, housingRecords, dormitoryUtilities, dailyExpenseApplications,
    students, matches, positions, admittedList, clientFeeSetupRecords,
  };
  const years = availableYears(ctx);
  const managerGroups = computeDormProfitLossForYear(year, ctx);
  const branchGroups = computeDormProfitLossByBranchForYear(year, ctx);
  const { grandMonthly, grandTotal } = sumDormProfitLossGroups(managerGroups);
  const loading = loadingDorms || loadingHousing || loadingUtilities || loadingApps;

  // 下載報表：依月份分頁(一個月一個工作表)，每個分頁列出全部宿舍總計、
  // 各宿管1小計、每間宿舍的每一項損益細項金額，細項下面再列出逐筆明細
  // (跟畫面上點數字看明細、「宿舍設備收支明細」按鈕同一套資料來源)，
  // 方便離線核對每一筆金額是怎麼算出來的。
  async function handleDownload() {
    const header = ['宿管1', '宿舍', '損益細項', '明細說明', '金額'];
    await downloadXlsx(`宿舍損益_${year}.xlsx`, (workbook) => {
      for (let m = 1; m <= 12; m++) {
        const monthStr = `${year}-${String(m).padStart(2, '0')}`;
        const rows = [];
        LINE_ITEMS.forEach((item) => rows.push(['全部宿舍', '全部宿舍', item.label, '', grandMonthly[m - 1][item.key] || 0]));
        managerGroups.forEach((g) => {
          LINE_ITEMS.forEach((item) => rows.push([g.manager1, '(小計)', item.label, '', g.managerMonthly[m - 1][item.key] || 0]));
          g.dorms.forEach((d) => {
            const rawDorm = dormitories.find((r) => r.id === d.dormId) || { name: d.dormName };
            LINE_ITEMS.forEach((item) => {
              const amount = d.monthly[m - 1][item.key] || 0;
              rows.push([g.manager1, d.dormName, item.label, '', amount]);
              let entries = [];
              if (item.key === 'dormItemIncome' || item.key === 'dormItemCost') {
                const wantIncome = item.key === 'dormItemIncome';
                entries = dormItemEntriesFor(d.dormId, monthStr)
                  .filter((e) => ((e.type || '支出') === '收入') === wantIncome)
                  .map((e) => ({ desc: `${e.date || ''} ${e.applicant || '—'} ${e.purpose || ''}`.trim(), amount: Number(e.amount) || 0 }));
              } else if (DETAILABLE_KEYS.includes(item.key)) {
                entries = detailEntriesFor(item.key, rawDorm, monthStr, ctx);
              }
              entries.forEach((en) => rows.push([g.manager1, d.dormName, '', en.desc, en.amount]));
            });
          });
        });
        addTableSheet(workbook, `${m}月`, header, rows);
      }
    });
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>宿舍損益</h2>
          <div className="page-desc">收入＝住宿費收入(學生自付用住宿紀錄租金；廠商代付改用客戶費用建檔的宿舍費費率，即實際收到的錢)＋宿管費收入(廠商代付住戶依客戶費用建檔的宿管費費率)＋日常支出申請(宿舍設備收入)＋宿舍管理「填寫其他費用」自訂項目標類型=收入的金額＋水電瓦斯費收入(跟學生請款計算同一套公式，不論付款方式由當月所有住戶依實際住宿天數比例分攤，不是單純依人頭平分，電費另外每人每月固定加收200元、南投竹山再加500元，這筆固定加收也依天數比例收取，宿舍管理標「廠商宿舍」的宿舍不加收這兩筆)＋電動車月租金收入(住宿紀錄勾選「是否借用電動車」的住戶，依開始租借日~結束租借日跟當月重疊的天數比例計算，跟學生請款計算同一套算法)；成本＝租金(依租約當月生效天數比例計算)/房仲費/押金損失/瓦斯空桶押金損失(支付押金當下不計成本，退還時才計「押金-退還金額」的損失，算在退還日期那個月)/水費/電費/瓦斯費/其他費用(自訂項目標類型=支出的金額)＋日常支出申請(宿舍設備支出)；利潤＝收入－成本；分紅＝利潤×20%；依宿舍管理設定的宿管1分類；另外也依宿舍管理設定的「所屬單位」(台北總部/台中分公司/台南分公司/宜蘭分公司)列出各單位各自的利潤/分紅，是跟宿管1互相獨立的另一種分類方式，數字來源相同；每間宿舍可以到「宿舍管理」的「項目選項」自行維護常用的收入/支出項目名稱</div>
        </div>
        <div className="row-actions">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}年</option>)}
          </select>
          <button onClick={handleDownload}>下載報表</button>
        </div>
      </div>
      {loading ? <p className="muted">載入中…</p> : (
        managerGroups.length === 0 ? <p className="muted">目前沒有資料。</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div className="card" style={{ overflowX: 'auto' }}>
              <h3 style={{ marginTop: 0 }}>
                全部宿舍總計
                <span className="muted" style={{ fontWeight: 400, fontSize: 13, marginLeft: 10 }}>
                  {year}年合計 利潤 {fmt(grandTotal.profit)}／分紅 {fmt(grandTotal.bonus)}
                </span>
              </h3>
              <PnlTable monthly={grandMonthly} yearTotal={grandTotal} />
            </div>
            <div className="card" style={{ overflowX: 'auto' }}>
              <h3 style={{ marginTop: 0 }}>依單位分紅</h3>
              <p className="muted" style={{ marginTop: 0 }}>依宿舍在「宿舍管理」設定的「所屬單位」分類，跟上面依宿管1分組是互相獨立的兩種分類方式，數字來源都是同一批逐月損益明細</p>
              <div className="table-wrap sticky-header"><table>
                <thead><tr><th>單位</th><th>宿舍數</th><th>{year}年利潤</th><th>{year}年分紅</th></tr></thead>
                <tbody>
                  {branchGroups.map((g) => (
                    <tr key={g.branch}>
                      <td>{g.branch}</td>
                      <td>{g.dorms.length}</td>
                      <td style={{ color: g.branchYearTotal.profit < 0 ? 'var(--danger)' : undefined }}>{fmt(g.branchYearTotal.profit)}</td>
                      <td style={{ fontWeight: 600, color: g.branchYearTotal.bonus < 0 ? 'var(--danger)' : undefined }}>{fmt(g.branchYearTotal.bonus)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
            {managerGroups.map((g) => (
              <div key={g.manager1}>
                <h3 style={{ margin: '0 0 12px' }}>
                  宿管1：{g.manager1}
                  <span className="muted" style={{ fontWeight: 400, fontSize: 13, marginLeft: 10 }}>
                    {year}年合計 利潤 {fmt(g.managerYearTotal.profit)}／分紅 {fmt(g.managerYearTotal.bonus)}
                  </span>
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {g.dorms.map((d) => (
                    <div className="card" key={d.dormId} style={{ overflowX: 'auto' }}>
                      <h4 style={{ marginTop: 0 }}>
                        {d.dormName} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>年合計 利潤 {fmt(d.yearTotal.profit)}／分紅 {fmt(d.yearTotal.bonus)}</span>
                        <button style={{ marginLeft: 10 }} onClick={() => setDetailDorm(d)}>宿舍設備收支明細</button>
                      </h4>
                      <PnlTable
                        monthly={d.monthly}
                        yearTotal={d.yearTotal}
                        onDetail={(key, month) => {
                          const item = LINE_ITEMS.find((it) => it.key === key);
                          setLineDetail({ dormId: d.dormId, dormName: d.dormName, key, label: item?.label || key, month });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}
      {detailDorm && (
        <DormItemDetailModal
          dorm={detailDorm}
          year={year}
          entries={dormItemEntriesFor(detailDorm.dormId)}
          onClose={() => setDetailDorm(null)}
        />
      )}
      {lineDetail && (
        <LineDetailModal
          detail={lineDetail}
          entries={detailEntriesFor(lineDetail.key, dormitories.find((r) => r.id === lineDetail.dormId) || {}, `${year}-${String(lineDetail.month).padStart(2, '0')}`, ctx)}
          onClose={() => setLineDetail(null)}
        />
      )}
    </div>
  );
}

function LineDetailModal({ detail, entries, onClose }) {
  const total = entries.reduce((sum, e) => sum + (e.amount || 0), 0);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{detail.dormName} · {detail.month}月 {detail.label}</h3>
        <p className="muted">合計 {fmt(total)}</p>
        <div className="table-wrap"><table>
          <thead><tr><th>說明</th><th>金額</th></tr></thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={i}>
                <td>{e.desc}</td>
                <td>{fmt(e.amount)}</td>
              </tr>
            ))}
            {entries.length === 0 && <tr><td colSpan={2} className="muted">沒有符合條件的紀錄。</td></tr>}
          </tbody>
        </table></div>
        <div className="row-actions" style={{ marginTop: 16 }}>
          <button type="button" onClick={onClose}>關閉</button>
        </div>
      </div>
    </div>
  );
}

function DormItemDetailModal({ dorm, year, entries, onClose }) {
  const incomeTotal = entries.filter((e) => (e.type || '支出') === '收入').reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const costTotal = entries.filter((e) => (e.type || '支出') !== '收入').reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{dorm.dormName} · {year}年 宿舍設備收支明細</h3>
        <p className="muted">日常支出申請裡項目＝宿舍設備、綁定這間宿舍、審核狀態＝已核准/已匯款的紀錄（跟損益表「宿舍設備收入/支出」的加總是同一批）。收入合計 {fmt(incomeTotal)}，支出合計 {fmt(costTotal)}。</p>
        <div className="table-wrap"><table>
          <thead><tr><th>日期</th><th>類型</th><th>金額</th><th>申請人</th><th>用途說明</th><th>審核狀態</th></tr></thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{e.date || '—'}</td>
                <td>{(e.type || '支出') === '收入' ? '收入' : '支出'}</td>
                <td>{e.amount ? `${e.currency || '台幣'} ${Number(e.amount).toLocaleString()}` : '—'}</td>
                <td>{e.applicant || '—'}</td>
                <td>{e.purpose || '—'}</td>
                <td>{e.status || '—'}</td>
              </tr>
            ))}
            {entries.length === 0 && <tr><td colSpan={6} className="muted">這一年沒有符合條件的紀錄。</td></tr>}
          </tbody>
        </table></div>
        <div className="row-actions" style={{ marginTop: 16 }}>
          <button type="button" onClick={onClose}>關閉</button>
        </div>
      </div>
    </div>
  );
}
