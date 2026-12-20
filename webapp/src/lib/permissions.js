// Mirrors the role/permission model from each system's original Apps Script
// backend (ROLES + DEFAULT_PERMISSIONS in Code.gs). Levels are 'edit' | 'view' | 'none'.
// 系統管理員 (admin) is always 'edit' on every module — enforced both here and
// in firestore.rules, never trust the stored role-permission doc for admins.

export const SYSTEMS = {
  tsaipei: {
    label: '境外實習生管理系統',
    roles: ['系統管理員', '主管', '業務人員', '服務人員', '翻譯人員', '國外供應', '行政人員', '會計人員', '財務人員', '宿管人員'],
    // Key order here drives the sidebar order (Layout.jsx), matching
    // NAV_STRUCTURE in apps-script/Index.html: dashboard, students, 職缺媒合
    // group, internshipDocs, applicationProgress, 實習在台追蹤 group,
    // managerReport, housing, dormManagement, meetings, then the
    // 會計專用/資料建檔 group, then users.
    // 職缺媒合/實習在台追蹤/會計專用/資料建檔/申請表格這幾組原本共用一個
    // 權限模組，依需求改成每個分頁各自独立設定權限；側邊欄的分組標題還是用
    // GROUP_SECTIONS（純視覺分組，見 Layout.jsx）顯示，不影響這裡的權限粒度。
    modules: {
      dashboard: '儀表板',
      unmatchedStudents: '學生尚未安排',
      students: '學生資料',
      positions: '實習單位',
      matches: '媒合紀錄',
      secondInterview: '二面進度',
      admitted: '錄取名單',
      visaReminder: '辦理簽證提醒',
      internshipDocs: '實習文件追蹤',
      applicationProgress: '申辦進度追蹤',
      inTaiwanVisa: '在台簽證追蹤',
      langExamArrangement: '語文測驗安排',
      inTaiwanCare: '在台關懷紀錄',
      expectedArrival: '預計入台/離台',
      bankAccountProgress: '開戶進度追蹤',
      vehiclePickup: '接送車輛安排',
      managerReport: '主管報表',
      housing: '住宿安排',
      dormManagement: '宿舍管理',
      customerServicePending: '客服未完成事項',
      adminPending: '行政未完成事項',
      translatorContacts: '各區翻譯資訊',
      dormManagerContacts: '各區宿管資訊',
      benefits: '實習單位福利',
      meetings: '會議記錄',
      closedCases: '已結案名單',
      foreignSubsidyApplication: '國外補助申請',
      dailyExpenseApplication: '日常支出申請',
      postageFee: '郵資費用紀錄',
      clientBilling: '客戶請款計算',
      studentBilling: '學生請款計算',
      studentSelfPayHousing: '學生自付宿舍',
      depositTracking: '押金追蹤',
      studentMasterSheet: '學生資料總檔',
      foreignPayment: '國外付款紀錄',
      dormProfitLoss: '宿舍損益',
      companyProfitLoss: '公司損益',
      clientList: '客戶列表',
      clientFeeSetup: '客戶費用建檔',
      internalFeeSetup: '內部費用建檔',
      bonus: '內部獎金計算',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'view', 翻譯人員: 'view', 國外供應: 'view', 行政人員: 'view', 會計人員: 'view', 財務人員: 'view', 宿管人員: 'view' },
      unmatchedStudents: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'view', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      students: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'view', 行政人員: 'edit', 會計人員: 'view', 財務人員: 'view', 宿管人員: 'view' },
      positions: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      matches: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      secondInterview: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      admitted: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      visaReminder: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      applicationProgress: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      inTaiwanVisa: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      langExamArrangement: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      inTaiwanCare: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      expectedArrival: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      bankAccountProgress: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      vehiclePickup: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      internshipDocs: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      housing: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      dormManagement: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'view', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'view', 財務人員: 'view', 宿管人員: 'edit' },
      // 這頁只是彙整預計入台/離台、開戶進度追蹤、住宿安排三頁「未完成」的
      // 名單，方便客服一次看完；實際打勾寫入還是各自沿用原本那頁的權限
      // （expectedArrival/bankAccountProgress），這裡的權限只決定看不看得到
      // 這個彙整頁本身。
      customerServicePending: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      // 行政未完成事項：自由新增的代辦事項清單，不綁定其他集合，這裡的
      // 權限直接控制這份清單本身的新增/編輯/刪除。
      adminPending: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      // 聯絡資訊：各區翻譯資訊/各區宿管資訊是外部配合資源的聯絡清單（跟
      // 「翻譯人員」「宿管人員」這兩個系統角色是不同的東西），業務/服務/
      // 行政人員安排翻譯或住宿時查詢用，翻譯人員/宿管人員對自己對應的那份
      // 清單有編輯權限。
      translatorContacts: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'edit', 翻譯人員: 'edit', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'view' },
      dormManagerContacts: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'edit' },
      benefits: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 服務人員: 'view', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'view', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      meetings: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'view', 會計人員: 'view', 財務人員: 'view', 宿管人員: 'view' },
      closedCases: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      foreignSubsidyApplication: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      dailyExpenseApplication: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      postageFee: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'edit', 翻譯人員: 'view', 國外供應: 'none', 行政人員: 'edit', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      clientBilling: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      studentBilling: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      studentSelfPayHousing: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      depositTracking: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      studentMasterSheet: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      foreignPayment: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      dormProfitLoss: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      companyProfitLoss: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      // 客戶基本資料名冊，業務人員跟會計/財務人員都有維護需求（業務談定
      // 產業別/福利，會計/財務需要統一編號/收費類型），行政人員只需查詢。
      clientList: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'view', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      clientFeeSetup: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      internalFeeSetup: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      bonus: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'edit', 財務人員: 'edit', 宿管人員: 'none' },
      users: { 系統管理員: 'edit', 主管: 'view', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
      managerReport: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 財務人員: 'none', 宿管人員: 'none' },
    },
  },
  // 越南實習生系統：複製 tsaipei 的架構(模組/預設權限完全一樣)，差別只在
  // Firestore collection 字首改成 vietnam_、多了 bilingual 旗標讓介面可以
  // 切換中文/越南文（只翻譯選單/按鈕/欄位標籤，使用者輸入的實際資料不翻譯，
  // 見 lib/i18n.js）。頁面元件依 tsaipei 的分批複製進度逐步補齊。
  // 依需求從側邊欄移除：實習單位/在台關懷紀錄/開戶進度追蹤/接送車輛安排/
  // 住宿安排/宿舍管理/客服未完成事項/行政未完成事項/學生請款計算/學生自付
  // 宿舍/宿舍損益——只是從這裡的 modules 拿掉（側邊欄、使用人員權限表都
  // 跟著這份清單），頁面元件、對應的 vietnam_* collection 與資料都還在，
  // App.jsx 的路由也沒拿掉，日後要恢復只要把這些 key 加回來即可；其他保留
  // 頁面（客戶請款計算/主管報表/已結案名單/儀表板等）仍會讀取 vietnam_positions/
  // vietnam_housingRecords 既有資料，不受影響。
  vietnam: {
    label: '越南實習生管理系統',
    bilingual: true,
    roles: ['系統管理員', '主管', '業務人員', '服務人員', '翻譯人員', '國外供應', '行政人員', '會計人員', '宿管人員'],
    modules: {
      dashboard: '儀表板',
      unmatchedStudents: '學生尚未安排',
      students: '學生資料',
      resumeLinks: '履歷表連結',
      matches: '媒合紀錄',
      secondInterview: '二面進度',
      admitted: '錄取名單',
      visaReminder: '辦理簽證提醒',
      visaProcessing: '越南簽證辦理',
      internshipDocs: '實習文件追蹤',
      applicationProgress: '申辦進度追蹤',
      expectedArrival: '預計入台/離台',
      departureTransport: '越南送機行程',
      managerReport: '主管報表',
      benefits: '實習單位福利',
      companyNameTranslations: '客戶名稱翻譯',
      meetings: '會議記錄',
      closedCases: '已結案名單',
      studentMasterSheet: '學生資料總檔',
      schoolSetup: '學校費用設定',
      bonus: '內部獎金計算',
      internalBonusRateSetup: '內部獎金設定',
      scholarships: '獎學金紀錄',
      dailyExpenseApplication: '日常支出申請',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      unmatchedStudents: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      students: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      resumeLinks: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      positions: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      matches: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      secondInterview: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      admitted: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      visaReminder: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      visaProcessing: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      applicationProgress: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      inTaiwanCare: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      expectedArrival: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      departureTransport: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      bankAccountProgress: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      vehiclePickup: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      internshipDocs: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      housing: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      dormManagement: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      customerServicePending: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      adminPending: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      benefits: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      companyNameTranslations: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      meetings: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      closedCases: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      studentBilling: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      studentSelfPayHousing: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      studentMasterSheet: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      dormProfitLoss: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      schoolSetup: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      internalBonusRateSetup: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      bonus: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      scholarships: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      dailyExpenseApplication: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      users: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      managerReport: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
    },
  },
  // 印尼實習生系統：複製越南實習生系統(vietnam)的架構，模組/預設權限
  // 完全一樣，差別只在 Firestore collection 字首改成 indonesia_、多了
  // bilingual 旗標讓介面可以切換中文/印尼文（只翻譯選單/按鈕/欄位標籤，
  // 使用者輸入的實際資料不翻譯，見 lib/i18n.js）。沒有越南系統的
  // 「漢越音」姓名建議功能（印尼文姓名沒有對應的漢字音韻字典），學生
  // 資料不保留 vietnameseName 對應欄位。
  indonesia: {
    label: '印尼實習生管理系統',
    bilingual: true,
    roles: ['系統管理員', '主管', '業務人員', '服務人員', '翻譯人員', '國外供應', '行政人員', '會計人員', '宿管人員'],
    modules: {
      dashboard: '儀表板',
      unmatchedStudents: '學生尚未安排',
      students: '學生資料',
      resumeLinks: '履歷表連結',
      matches: '媒合紀錄',
      secondInterview: '二面進度',
      admitted: '錄取名單',
      visaReminder: '辦理簽證提醒',
      visaProcessing: '印尼簽證辦理',
      internshipDocs: '實習文件追蹤',
      applicationProgress: '申辦進度追蹤',
      expectedArrival: '預計入台/離台',
      departureTransport: '印尼送機行程',
      managerReport: '主管報表',
      benefits: '實習單位福利',
      companyNameTranslations: '客戶名稱翻譯',
      meetings: '會議記錄',
      closedCases: '已結案名單',
      studentMasterSheet: '學生資料總檔',
      schoolSetup: '學校費用設定',
      bonus: '內部獎金計算',
      internalBonusRateSetup: '內部獎金設定',
      scholarships: '獎學金紀錄',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      unmatchedStudents: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      students: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      resumeLinks: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      positions: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      matches: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      secondInterview: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      admitted: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      visaReminder: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      visaProcessing: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      applicationProgress: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      inTaiwanCare: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      expectedArrival: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      departureTransport: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      bankAccountProgress: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      vehiclePickup: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      internshipDocs: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      housing: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      dormManagement: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      customerServicePending: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      adminPending: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      benefits: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      companyNameTranslations: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      meetings: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      closedCases: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      studentBilling: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      studentSelfPayHousing: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      studentMasterSheet: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      dormProfitLoss: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      schoolSetup: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      internalBonusRateSetup: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      bonus: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      scholarships: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      users: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
      managerReport: { 系統管理員: 'edit', 主管: 'none', 業務人員: 'none', 服務人員: 'none', 翻譯人員: 'none', 國外供應: 'none', 行政人員: 'none', 會計人員: 'none', 宿管人員: 'none' },
    },
  },
  dispatch: {
    label: '宸暐企業\n派遣公司專用系統',
    roles: ['系統管理員', '主管', '業務人員', '行政人員', '會計人員'],
    // 比照鈞羽 tsaipei 系統的模式建置：儀表板、求職者資訊、面試概況、
    // 在職/離職概況、主管報表、會議記錄、申請表格（日常支出申請）、
    // 會計專用/資料建檔（都掛在 'bonus' 權限下，跟 tsaipei 一樣）、使用人員。
    modules: {
      dashboard: '儀表板',
      jobSeekers: '求職者資訊',
      interviews: '面試概況',
      employmentStatus: '在職/離職概況',
      managerReport: '主管報表',
      meetings: '會議記錄',
      applicationForms: '申請表格',
      bonus: '會計專用 / 資料建檔',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'view', 會計人員: 'view' },
      jobSeekers: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit', 會計人員: 'view' },
      interviews: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'none' },
      employmentStatus: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'edit', 會計人員: 'view' },
      managerReport: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'none', 會計人員: 'none' },
      meetings: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'view' },
      applicationForms: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit', 會計人員: 'edit' },
      bonus: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'none', 會計人員: 'edit' },
      users: { 系統管理員: 'edit', 主管: 'view', 業務人員: 'none', 行政人員: 'none', 會計人員: 'none' },
    },
  },
  yujian: {
    label: '外勞仲介管理系統',
    // 新增「會計人員」角色：只能編輯「安置人員請款」「請款紀錄」這兩個
    // 會計專用頁面，其他分頁預設都是 'none'（下面每個模組明確列出，跟其他
    // 角色一致）；只有儀表板、安置中名單給 'view'，方便會計對照是哪些工人
    // 要請款。
    roles: ['系統管理員', '主管', '業務人員', '行政人員', '會計人員'],
    // 媒合紀錄/二面進度/錄取名單/安置中名單、日常支出申請/郵資費用紀錄，
    // 原本各自掛在 'matching'/'applicationForms' 共用權限下，現在改成每個
    // 分頁各自独立設定權限（側邊欄的分組標題改用 Layout.jsx 的 GROUP_SECTIONS
    // 純視覺分組維持，不影響權限本身）。
    modules: {
      dashboard: '儀表板',
      workers: '看護/家事人員資料',
      employers: '雇主家庭/需求單',
      matches: '媒合紀錄',
      secondInterview: '二面進度',
      admitted: '錄取名單',
      placementList: '安置中名單',
      applicationProgress: '申辦進度追蹤',
      expectedArrival: '預計入台名單',
      arrivedList: '已入台名單',
      arrivedSummary: '下載總表',
      closedCases: '已結案名單',
      meetings: '會議記錄',
      dailyExpenseApplication: '日常支出申請',
      postageFee: '郵資費用紀錄',
      placementFeeBilling: '安置人員請款',
      monthlyBilling: '收款紀錄',
      monthlyFeeReport: '每月應收報表',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'view', 會計人員: 'view' },
      workers: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit', 會計人員: 'none' },
      employers: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit', 會計人員: 'none' },
      matches: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'none' },
      secondInterview: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'none' },
      admitted: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'none' },
      placementList: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'view' },
      applicationProgress: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'edit', 會計人員: 'none' },
      expectedArrival: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'edit', 會計人員: 'none' },
      arrivedList: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'edit', 會計人員: 'none' },
      arrivedSummary: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'edit', 會計人員: 'none' },
      closedCases: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'none' },
      meetings: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view', 會計人員: 'none' },
      dailyExpenseApplication: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit', 會計人員: 'none' },
      postageFee: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit', 會計人員: 'none' },
      placementFeeBilling: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'none', 會計人員: 'edit' },
      monthlyBilling: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'none', 會計人員: 'edit' },
      monthlyFeeReport: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'none', 會計人員: 'view' },
      users: { 系統管理員: 'edit', 主管: 'view', 業務人員: 'none', 行政人員: 'none', 會計人員: 'none' },
    },
  },
  // 元凱移工事業部：獨立的越南外勞仲介引進系統，跟 yujian（看護/家事人員）
  // 是分開的業務線，不共用資料——這裡的工種涵蓋製造業/營造業/農漁業等
  // 產業類移工，不只是家事類。案件用單一「目前階段」欄位＋看板呈現進度
  // （面試甄選→雇主確認→申請許可→簽證辦理→行前訓練→入境接機→體檢居留→
  // 在職追蹤），比照使用者提供的參考雛型（移工案件管理）設計。
  laborAgency: {
    label: '元凱移工事業部',
    logo: '/brand-logos/nguyen-khai.png',
    bilingual: true,
    roles: ['系統管理員', '主管', '業務人員', '行政人員'],
    modules: {
      dashboard: '儀表板',
      resumeLinks: '履歷表連結',
      workerRoster: '移工名冊',
      employers: '雇主需求單',
      employerSummary: '招募函文彙總',
      workers: '移工管理',
      docsChecklist: '文件追蹤',
      visaProcessing: '辦理簽證',
      departure: '出境辦理',
      arrivalNotice: '入境通知',
      feeSetup: '費用計算',
      chargeRecords: '收費紀錄',
      paymentRecords: '支付紀錄',
      bonus: '內部獎金',
      bonusRateSetup: '內部獎金編輯',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'view' },
      resumeLinks: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view' },
      // 移工名冊只看基本資料（姓名/性別/省份/工種/護照效期/備註），跳過
      // 案件階段與雇主配對，所有角色都開放編輯。
      workerRoster: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit' },
      workers: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit' },
      employers: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'view' },
      employerSummary: { 系統管理員: 'view', 主管: 'view', 業務人員: 'view', 行政人員: 'view' },
      docsChecklist: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit', 行政人員: 'edit' },
      visaProcessing: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'edit' },
      departure: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'edit' },
      arrivalNotice: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view', 行政人員: 'edit' },
      // 財務相關頁面一律不開放業務人員，行政人員負責實際記帳，開放編輯。
      feeSetup: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'edit' },
      chargeRecords: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'edit' },
      paymentRecords: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'edit' },
      bonus: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'view' },
      bonusRateSetup: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'none', 行政人員: 'none' },
      users: { 系統管理員: 'edit', 主管: 'view', 業務人員: 'none', 行政人員: 'none' },
    },
  },
  dormMgmt: {
    label: '宿舍管理系統',
    roles: ['系統管理員', '主管', '行政人員', '會計人員'],
    modules: {
      dashboard: '儀表板',
      leases: '宿舍租賃主檔',
      remittance: '宿舍匯款',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'edit', 行政人員: 'view', 會計人員: 'view' },
      leases: { 系統管理員: 'edit', 主管: 'edit', 行政人員: 'edit', 會計人員: 'view' },
      remittance: { 系統管理員: 'edit', 主管: 'edit', 行政人員: 'view', 會計人員: 'edit' },
      users: { 系統管理員: 'edit', 主管: 'view', 行政人員: 'none', 會計人員: 'none' },
    },
  },
  // 祥舜移工：業務客戶進度追蹤系統，依照舊版 Apps Script 程式包（業務客戶
  // 進度追蹤系統）的客戶資料/階段追蹤/服務事件/內部會議紀錄搬過來。角色
  // 對應舊系統的 admin/manager/sales 三種帳號。
  clientTracking: {
    label: '業務客戶進度追蹤系統',
    roles: ['系統管理員', '主管', '業務人員'],
    modules: {
      dashboard: '儀表板',
      clients: '客戶清單',
      serviceTracking: '服務追蹤',
      serviceRecords: '服務紀錄',
      meetings: '會議紀錄',
      dailyExpenseApplication: '日常支出申請',
      users: '使用人員',
    },
    defaultPermissions: {
      dashboard: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'view' },
      clients: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit' },
      serviceTracking: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit' },
      serviceRecords: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit' },
      meetings: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit' },
      dailyExpenseApplication: { 系統管理員: 'edit', 主管: 'edit', 業務人員: 'edit' },
      users: { 系統管理員: 'edit', 主管: 'view', 業務人員: 'none' },
    },
  },
  foodfactory: {
    label: '食品工廠管理系統',
    roles: ['系統管理員', '廠長主管', '倉管人員', '產線人員', '品管人員', '業務出貨人員', '會計人員'],
    modules: {
      dashboard: '儀表板',
      inventory: '原料與庫存',
      production: '生產管理',
      shipping: '成品與出貨',
      billing: '客戶請款明細',
      qc: '品質/食安',
      cost: '成本分析',
      pettyCash: '零用金對帳',
      incomeStatement: '損益表',
      history: '歷史資料',
      users: '使用人員',
    },
    defaultPermissions: buildFoodFactoryDefaults(),
  },
};

function buildFoodFactoryDefaults() {
  const roles = ['系統管理員', '廠長主管', '倉管人員', '產線人員', '品管人員', '業務出貨人員', '會計人員'];
  const modules = ['dashboard', 'inventory', 'production', 'shipping', 'billing', 'qc', 'cost', 'pettyCash', 'incomeStatement', 'history', 'users'];
  const out = {};
  modules.forEach((m) => {
    out[m] = {};
    roles.forEach((r) => {
      let level = 'view';
      if (r === '倉管人員' && m === 'inventory') level = 'edit';
      if (r === '產線人員' && m === 'production') level = 'edit';
      if (r === '業務出貨人員' && (m === 'shipping' || m === 'billing')) level = 'edit';
      if (r === '品管人員' && m === 'qc') level = 'edit';
      if (r === '會計人員' && (m === 'cost' || m === 'pettyCash' || m === 'incomeStatement' || m === 'billing')) level = 'edit';
      if (r === '廠長主管') level = 'view';
      if (m === 'users' && r !== '系統管理員') level = 'none';
      out[m][r] = level;
    });
  });
  return out;
}

const LEVEL_RANK = { none: 0, view: 1, edit: 2 };

export function permissionLevel(system, module, role, rolePermissionsOverride) {
  if (role === '系統管理員') return 'edit';
  const override = rolePermissionsOverride?.[module]?.[role];
  if (override) return override;
  return SYSTEMS[system]?.defaultPermissions?.[module]?.[role] || 'none';
}

export function canView(system, module, role, rolePermissionsOverride) {
  return LEVEL_RANK[permissionLevel(system, module, role, rolePermissionsOverride)] >= LEVEL_RANK.view;
}

export function canEdit(system, module, role, rolePermissionsOverride) {
  return LEVEL_RANK[permissionLevel(system, module, role, rolePermissionsOverride)] >= LEVEL_RANK.edit;
}
