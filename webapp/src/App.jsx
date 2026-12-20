import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Login from './pages/Login';
import IndonesiaLoginPage from './pages/IndonesiaLoginPage';
import DispatchApplyPage from './pages/DispatchApplyPage';
import VietnamResumeApplyPage from './pages/VietnamResumeApplyPage';
import IndonesiaResumeApplyPage from './pages/IndonesiaResumeApplyPage';
import LaborAgencyResumeApplyPage from './pages/LaborAgencyResumeApplyPage';
import MonthlyVisitFormPage from './pages/MonthlyVisitFormPage';
import JunyuCompanySitePage from './pages/JunyuCompanySitePage';
import CompanyPicker from './pages/CompanyPicker';
import CompanyHomePage from './pages/CompanyHomePage';
import Layout, { IMPLEMENTED_MODULES, TodoModule } from './components/Layout';
import StudentsPage from './systems/tsaipei/StudentsPage';
import PositionsPage from './systems/tsaipei/PositionsPage';
import MatchesPage from './systems/tsaipei/MatchesPage';
import SecondInterviewsPage from './systems/tsaipei/SecondInterviewsPage';
import AdmittedListPage from './systems/tsaipei/AdmittedListPage';
import VisaReminderPage from './systems/tsaipei/VisaReminderPage';
import PostageFeeRecordPage from './systems/tsaipei/PostageFeeRecordPage';
import InternshipDocsPage from './systems/tsaipei/InternshipDocsPage';
import ApplicationProgressPage from './systems/tsaipei/ApplicationProgressPage';
import InTaiwanVisaPage from './systems/tsaipei/InTaiwanVisaPage';
import LangExamArrangementPage from './systems/tsaipei/LangExamArrangementPage';
import InTaiwanCarePage from './systems/tsaipei/InTaiwanCarePage';
import ExpectedArrivalPage from './systems/tsaipei/ExpectedArrivalPage';
import BankAccountProgressPage from './systems/tsaipei/BankAccountProgressPage';
import VehiclePickupPage from './systems/tsaipei/VehiclePickupPage';
import HousingPage from './systems/tsaipei/HousingPage';
import DormManagementPage from './systems/tsaipei/DormManagementPage';
import CustomerServicePendingPage from './systems/tsaipei/CustomerServicePendingPage';
import AdminPendingPage from './systems/tsaipei/AdminPendingPage';
import TranslatorContactsPage from './systems/tsaipei/TranslatorContactsPage';
import DormManagerContactsPage from './systems/tsaipei/DormManagerContactsPage';
import PositionBenefitsPage from './systems/tsaipei/PositionBenefitsPage';
import MeetingsPage from './systems/tsaipei/MeetingsPage';
import ClosedCasesPage from './systems/tsaipei/ClosedCasesPage';
import DashboardPage from './systems/tsaipei/DashboardPage';
import UnmatchedStudentsPage from './systems/tsaipei/UnmatchedStudentsPage';
import BonusPage from './systems/tsaipei/BonusPage';
import ClientFeeSetupPage from './systems/tsaipei/ClientFeeSetupPage';
import ClientListPage from './systems/tsaipei/ClientListPage';
import InternalFeeSetupPage from './systems/tsaipei/InternalFeeSetupPage';
import ManagerReportPage from './systems/tsaipei/ManagerReportPage';
import ClientBillingPage from './systems/tsaipei/ClientBillingPage';
import StudentBillingPage from './systems/tsaipei/StudentBillingPage';
import DormProfitLossPage from './systems/tsaipei/DormProfitLossPage';
import CompanyProfitLossPage from './systems/tsaipei/CompanyProfitLossPage';
import StudentSelfPayHousingPage from './systems/tsaipei/StudentSelfPayHousingPage';
import DepositTrackingPage from './systems/tsaipei/DepositTrackingPage';
import StudentMasterSheetPage from './systems/tsaipei/StudentMasterSheetPage';
import ForeignPaymentPage from './systems/tsaipei/ForeignPaymentPage';
import ForeignSubsidyApplicationPage from './systems/tsaipei/ForeignSubsidyApplicationPage';
import DailyExpenseApplicationPage from './systems/tsaipei/DailyExpenseApplicationPage';
import UsersPage from './components/UsersPage';
import DispatchDashboardPage from './systems/dispatch/DashboardPage';
import DispatchJobSeekersPage from './systems/dispatch/JobSeekersPage';
import DispatchInterviewsPage from './systems/dispatch/InterviewsPage';
import DispatchEmploymentStatusPage from './systems/dispatch/EmploymentStatusPage';
import DispatchManagerReportPage from './systems/dispatch/ManagerReportPage';
import DispatchMeetingsPage from './systems/dispatch/MeetingsPage';
import DispatchDailyExpenseApplicationPage from './systems/dispatch/DailyExpenseApplicationPage';
import DispatchCashPaymentListPage from './systems/dispatch/CashPaymentListPage';
import DispatchSalaryChangePage from './systems/dispatch/SalaryChangePage';
import DispatchClientBillingPage from './systems/dispatch/ClientBillingPage';
import DispatchEmployeeMasterSheetPage from './systems/dispatch/EmployeeMasterSheetPage';
import DispatchClientsPage from './systems/dispatch/ClientsPage';
import DispatchBlacklistPage from './systems/dispatch/BlacklistPage';
import DispatchClientFeeSetupPage from './systems/dispatch/ClientFeeSetupPage';
import DispatchInternalFeeSetupPage from './systems/dispatch/InternalFeeSetupPage';
import DispatchBonusPage from './systems/dispatch/BonusPage';
import DispatchReferralBonusRatePage from './systems/dispatch/ReferralBonusRatePage';
import DispatchReferralBonusPage from './systems/dispatch/ReferralBonusPage';
import DormMgmtDashboardPage from './systems/dormMgmt/DashboardPage';
import DormMgmtLeasesPage from './systems/dormMgmt/LeasesPage';
import DormMgmtRemittancePage from './systems/dormMgmt/RemittancePage';
import ClientTrackingDashboardPage from './systems/clientTracking/DashboardPage';
import ClientTrackingClientsPage from './systems/clientTracking/ClientsPage';
import ClientTrackingServiceTrackingPage from './systems/clientTracking/ServiceTrackingPage';
import ClientTrackingServiceRecordsPage from './systems/clientTracking/ServiceRecordsPage';
import ClientTrackingMeetingsPage from './systems/clientTracking/MeetingsPage';
import ClientTrackingDailyExpenseApplicationPage from './systems/clientTracking/DailyExpenseApplicationPage';
import YujianDashboardPage from './systems/yujian/DashboardPage';
import YujianWorkersPage from './systems/yujian/WorkersPage';
import YujianEmployersPage from './systems/yujian/EmployersPage';
import YujianMatchesPage from './systems/yujian/MatchesPage';
import YujianPlacementListPage from './systems/yujian/PlacementListPage';
import YujianSecondInterviewsPage from './systems/yujian/SecondInterviewsPage';
import YujianAdmittedListPage from './systems/yujian/AdmittedListPage';
import YujianApplicationProgressPage from './systems/yujian/ApplicationProgressPage';
import YujianExpectedArrivalPage from './systems/yujian/ExpectedArrivalPage';
import VietnamDashboardPage from './systems/vietnam/DashboardPage';
import VietnamStudentsPage from './systems/vietnam/StudentsPage';
import VietnamResumeLinksPage from './systems/vietnam/ResumeLinksPage';
import VietnamPositionsPage from './systems/vietnam/PositionsPage';
import VietnamMatchesPage from './systems/vietnam/MatchesPage';
import VietnamSecondInterviewsPage from './systems/vietnam/SecondInterviewsPage';
import VietnamAdmittedListPage from './systems/vietnam/AdmittedListPage';
import VietnamVisaReminderPage from './systems/vietnam/VisaReminderPage';
import VietnamVisaProcessingPage from './systems/vietnam/VisaProcessingPage';
import VietnamInternshipDocsPage from './systems/vietnam/InternshipDocsPage';
import VietnamApplicationProgressPage from './systems/vietnam/ApplicationProgressPage';
import VietnamInTaiwanCarePage from './systems/vietnam/InTaiwanCarePage';
import VietnamExpectedArrivalPage from './systems/vietnam/ExpectedArrivalPage';
import VietnamDepartureTransportPage from './systems/vietnam/DepartureTransportPage';
import VietnamBankAccountProgressPage from './systems/vietnam/BankAccountProgressPage';
import VietnamVehiclePickupPage from './systems/vietnam/VehiclePickupPage';
import VietnamHousingPage from './systems/vietnam/HousingPage';
import VietnamDormManagementPage from './systems/vietnam/DormManagementPage';
import VietnamCustomerServicePendingPage from './systems/vietnam/CustomerServicePendingPage';
import VietnamAdminPendingPage from './systems/vietnam/AdminPendingPage';
import VietnamPositionBenefitsPage from './systems/vietnam/PositionBenefitsPage';
import VietnamCompanyNameTranslationsPage from './systems/vietnam/CompanyNameTranslationsPage';
import VietnamMeetingsPage from './systems/vietnam/MeetingsPage';
import VietnamClosedCasesPage from './systems/vietnam/ClosedCasesPage';
import VietnamManagerReportPage from './systems/vietnam/ManagerReportPage';
import VietnamUnmatchedStudentsPage from './systems/vietnam/UnmatchedStudentsPage';
import VietnamSchoolSetupPage from './systems/vietnam/SchoolSetupPage';
import VietnamBonusPage from './systems/vietnam/BonusPage';
import VietnamInternalBonusRateSetupPage from './systems/vietnam/InternalBonusRateSetupPage';
import VietnamScholarshipsPage from './systems/vietnam/ScholarshipsPage';
import VietnamStudentSelfPayHousingPage from './systems/vietnam/StudentSelfPayHousingPage';
import VietnamStudentMasterSheetPage from './systems/vietnam/StudentMasterSheetPage';
import VietnamDormProfitLossPage from './systems/vietnam/DormProfitLossPage';
import VietnamStudentBillingPage from './systems/vietnam/StudentBillingPage';
import VietnamDailyExpenseApplicationPage from './systems/vietnam/DailyExpenseApplicationPage';
import IndonesiaDashboardPage from './systems/indonesia/DashboardPage';
import IndonesiaStudentsPage from './systems/indonesia/StudentsPage';
import IndonesiaResumeLinksPage from './systems/indonesia/ResumeLinksPage';
import IndonesiaPositionsPage from './systems/indonesia/PositionsPage';
import IndonesiaMatchesPage from './systems/indonesia/MatchesPage';
import IndonesiaSecondInterviewsPage from './systems/indonesia/SecondInterviewsPage';
import IndonesiaAdmittedListPage from './systems/indonesia/AdmittedListPage';
import IndonesiaVisaReminderPage from './systems/indonesia/VisaReminderPage';
import IndonesiaVisaProcessingPage from './systems/indonesia/VisaProcessingPage';
import IndonesiaInternshipDocsPage from './systems/indonesia/InternshipDocsPage';
import IndonesiaApplicationProgressPage from './systems/indonesia/ApplicationProgressPage';
import IndonesiaInTaiwanCarePage from './systems/indonesia/InTaiwanCarePage';
import IndonesiaExpectedArrivalPage from './systems/indonesia/ExpectedArrivalPage';
import IndonesiaDepartureTransportPage from './systems/indonesia/DepartureTransportPage';
import IndonesiaBankAccountProgressPage from './systems/indonesia/BankAccountProgressPage';
import IndonesiaVehiclePickupPage from './systems/indonesia/VehiclePickupPage';
import IndonesiaHousingPage from './systems/indonesia/HousingPage';
import IndonesiaDormManagementPage from './systems/indonesia/DormManagementPage';
import IndonesiaCustomerServicePendingPage from './systems/indonesia/CustomerServicePendingPage';
import IndonesiaAdminPendingPage from './systems/indonesia/AdminPendingPage';
import IndonesiaPositionBenefitsPage from './systems/indonesia/PositionBenefitsPage';
import IndonesiaCompanyNameTranslationsPage from './systems/indonesia/CompanyNameTranslationsPage';
import IndonesiaMeetingsPage from './systems/indonesia/MeetingsPage';
import IndonesiaClosedCasesPage from './systems/indonesia/ClosedCasesPage';
import IndonesiaManagerReportPage from './systems/indonesia/ManagerReportPage';
import IndonesiaUnmatchedStudentsPage from './systems/indonesia/UnmatchedStudentsPage';
import IndonesiaSchoolSetupPage from './systems/indonesia/SchoolSetupPage';
import IndonesiaBonusPage from './systems/indonesia/BonusPage';
import IndonesiaInternalBonusRateSetupPage from './systems/indonesia/InternalBonusRateSetupPage';
import IndonesiaScholarshipsPage from './systems/indonesia/ScholarshipsPage';
import IndonesiaStudentSelfPayHousingPage from './systems/indonesia/StudentSelfPayHousingPage';
import IndonesiaStudentMasterSheetPage from './systems/indonesia/StudentMasterSheetPage';
import IndonesiaDormProfitLossPage from './systems/indonesia/DormProfitLossPage';
import IndonesiaStudentBillingPage from './systems/indonesia/StudentBillingPage';
import LaborAgencyDashboardPage from './systems/laborAgency/DashboardPage';
import LaborAgencyWorkersPage from './systems/laborAgency/WorkersPage';
import LaborAgencyEmployersPage from './systems/laborAgency/EmployersPage';
import LaborAgencyEmployerSummaryPage from './systems/laborAgency/EmployerSummaryPage';
import LaborAgencyDocsChecklistPage from './systems/laborAgency/DocsChecklistPage';
import LaborAgencyVisaProcessingPage from './systems/laborAgency/VisaProcessingPage';
import LaborAgencyDeparturePage from './systems/laborAgency/DeparturePage';
import LaborAgencyArrivalNoticePage from './systems/laborAgency/ArrivalNoticePage';
import LaborAgencyResumeLinksPage from './systems/laborAgency/ResumeLinksPage';
import LaborAgencyFeeSetupPage from './systems/laborAgency/FeeSetupPage';
import LaborAgencyChargeRecordsPage from './systems/laborAgency/ChargeRecordsPage';
import LaborAgencyPaymentRecordsPage from './systems/laborAgency/PaymentRecordsPage';
import LaborAgencyBonusPage from './systems/laborAgency/BonusPage';
import LaborAgencyBonusRateSetupPage from './systems/laborAgency/BonusRateSetupPage';
import LaborAgencyWorkerRosterPage from './systems/laborAgency/WorkerRosterPage';
import YujianArrivedListPage from './systems/yujian/ArrivedListPage';
import YujianArrivedSummaryPage from './systems/yujian/ArrivedSummaryPage';
import YujianClosedCasesPage from './systems/yujian/ClosedCasesPage';
import YujianMeetingsPage from './systems/yujian/MeetingsPage';
import YujianDailyExpenseApplicationPage from './systems/yujian/DailyExpenseApplicationPage';
import YujianPostageFeeRecordPage from './systems/yujian/PostageFeeRecordPage';
import YujianMonthlyBillingPage from './systems/yujian/MonthlyBillingPage';
import YujianMonthlyFeeReportPage from './systems/yujian/MonthlyFeeReportPage';
import YujianPlacementFeeBillingPage from './systems/yujian/PlacementFeeBillingPage';
import InventoryPage from './systems/foodfactory/InventoryPage';
import StockPage from './systems/foodfactory/StockPage';
import SuppliersPage from './systems/foodfactory/SuppliersPage';
import PurchasesPage from './systems/foodfactory/PurchasesPage';
import ProductsPage from './systems/foodfactory/ProductsPage';
import CustomersPage from './systems/foodfactory/CustomersPage';
import ProductionBatchesPage from './systems/foodfactory/ProductionBatchesPage';
import ShipmentsPage from './systems/foodfactory/ShipmentsPage';
import QcTemplatesPage from './systems/foodfactory/QcTemplatesPage';
import QcRecordsPage from './systems/foodfactory/QcRecordsPage';
import CostAnalysisPage from './systems/foodfactory/CostAnalysisPage';
import PettyCashPage from './systems/foodfactory/PettyCashPage';
import IncomeStatementPage from './systems/foodfactory/IncomeStatementPage';
import PartnersPage from './systems/foodfactory/PartnersPage';
import CustomerInvoicesPage from './systems/foodfactory/CustomerInvoicesPage';

// Bundles ~2.7MB of migrated legacy spreadsheet data — code-split so it's
// only fetched when someone actually opens 歷史資料, not on every page load.
const HistoryPage = lazy(() => import('./systems/foodfactory/HistoryPage'));

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="content">載入中…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

const PAGES = {
  tsaipei: {
    dashboard: DashboardPage,
    unmatchedStudents: UnmatchedStudentsPage,
    students: StudentsPage,
    positions: PositionsPage,
    matches: MatchesPage,
    secondInterview: SecondInterviewsPage,
    admitted: AdmittedListPage,
    visaReminder: VisaReminderPage,
    postageFee: PostageFeeRecordPage,
    internshipDocs: InternshipDocsPage,
    applicationProgress: ApplicationProgressPage,
    inTaiwanVisa: InTaiwanVisaPage,
    langExamArrangement: LangExamArrangementPage,
    inTaiwanCare: InTaiwanCarePage,
    expectedArrival: ExpectedArrivalPage,
    bankAccountProgress: BankAccountProgressPage,
    vehiclePickup: VehiclePickupPage,
    housing: HousingPage,
    dormManagement: DormManagementPage,
    customerServicePending: CustomerServicePendingPage,
    adminPending: AdminPendingPage,
    translatorContacts: TranslatorContactsPage,
    dormManagerContacts: DormManagerContactsPage,
    benefits: PositionBenefitsPage,
    meetings: MeetingsPage,
    closedCases: ClosedCasesPage,
    foreignSubsidyApplication: ForeignSubsidyApplicationPage,
    dailyExpenseApplication: DailyExpenseApplicationPage,
    users: UsersPage,
    bonus: BonusPage,
    clientList: ClientListPage,
    clientFeeSetup: ClientFeeSetupPage,
    internalFeeSetup: InternalFeeSetupPage,
    managerReport: ManagerReportPage,
    clientBilling: ClientBillingPage,
    studentBilling: StudentBillingPage,
    dormProfitLoss: DormProfitLossPage,
    companyProfitLoss: CompanyProfitLossPage,
    studentSelfPayHousing: StudentSelfPayHousingPage,
    depositTracking: DepositTrackingPage,
    studentMasterSheet: StudentMasterSheetPage,
    foreignPayment: ForeignPaymentPage,
  },
  dispatch: {
    dashboard: DispatchDashboardPage,
    jobSeekers: DispatchJobSeekersPage,
    interviews: DispatchInterviewsPage,
    employmentStatus: DispatchEmploymentStatusPage,
    managerReport: DispatchManagerReportPage,
    meetings: DispatchMeetingsPage,
    dailyExpenseApplication: DispatchDailyExpenseApplicationPage,
    cashPaymentList: DispatchCashPaymentListPage,
    salaryChange: DispatchSalaryChangePage,
    clientBilling: DispatchClientBillingPage,
    employeeMasterSheet: DispatchEmployeeMasterSheetPage,
    clients: DispatchClientsPage,
    blacklist: DispatchBlacklistPage,
    clientFeeSetup: DispatchClientFeeSetupPage,
    internalFeeSetup: DispatchInternalFeeSetupPage,
    bonus: DispatchBonusPage,
    referralBonusRate: DispatchReferralBonusRatePage,
    referralBonus: DispatchReferralBonusPage,
    users: UsersPage,
  },
  dormMgmt: {
    dashboard: DormMgmtDashboardPage,
    leases: DormMgmtLeasesPage,
    remittance: DormMgmtRemittancePage,
    users: UsersPage,
  },
  clientTracking: {
    dashboard: ClientTrackingDashboardPage,
    clients: ClientTrackingClientsPage,
    serviceTracking: ClientTrackingServiceTrackingPage,
    serviceRecords: ClientTrackingServiceRecordsPage,
    meetings: ClientTrackingMeetingsPage,
    dailyExpenseApplication: ClientTrackingDailyExpenseApplicationPage,
    users: UsersPage,
  },
  yujian: {
    dashboard: YujianDashboardPage,
    workers: YujianWorkersPage,
    employers: YujianEmployersPage,
    matches: YujianMatchesPage,
    placementList: YujianPlacementListPage,
    secondInterview: YujianSecondInterviewsPage,
    admitted: YujianAdmittedListPage,
    applicationProgress: YujianApplicationProgressPage,
    expectedArrival: YujianExpectedArrivalPage,
    arrivedList: YujianArrivedListPage,
    arrivedSummary: YujianArrivedSummaryPage,
    closedCases: YujianClosedCasesPage,
    meetings: YujianMeetingsPage,
    dailyExpenseApplication: YujianDailyExpenseApplicationPage,
    postageFee: YujianPostageFeeRecordPage,
    placementFeeBilling: YujianPlacementFeeBillingPage,
    monthlyBilling: YujianMonthlyBillingPage,
    monthlyFeeReport: YujianMonthlyFeeReportPage,
    users: UsersPage,
  },
  // 越南實習生系統：複製 tsaipei 架構，分頁依 tsaipei 的分批複製進度陸續
  // 加入這裡（對照 Layout.jsx 的 IMPLEMENTED_MODULES.vietnam）。
  vietnam: {
    dashboard: VietnamDashboardPage,
    students: VietnamStudentsPage,
    resumeLinks: VietnamResumeLinksPage,
    positions: VietnamPositionsPage,
    matches: VietnamMatchesPage,
    secondInterview: VietnamSecondInterviewsPage,
    admitted: VietnamAdmittedListPage,
    visaReminder: VietnamVisaReminderPage,
    visaProcessing: VietnamVisaProcessingPage,
    internshipDocs: VietnamInternshipDocsPage,
    applicationProgress: VietnamApplicationProgressPage,
    inTaiwanCare: VietnamInTaiwanCarePage,
    expectedArrival: VietnamExpectedArrivalPage,
    departureTransport: VietnamDepartureTransportPage,
    bankAccountProgress: VietnamBankAccountProgressPage,
    vehiclePickup: VietnamVehiclePickupPage,
    housing: VietnamHousingPage,
    dormManagement: VietnamDormManagementPage,
    customerServicePending: VietnamCustomerServicePendingPage,
    adminPending: VietnamAdminPendingPage,
    benefits: VietnamPositionBenefitsPage,
    companyNameTranslations: VietnamCompanyNameTranslationsPage,
    meetings: VietnamMeetingsPage,
    closedCases: VietnamClosedCasesPage,
    managerReport: VietnamManagerReportPage,
    unmatchedStudents: VietnamUnmatchedStudentsPage,
    schoolSetup: VietnamSchoolSetupPage,
    bonus: VietnamBonusPage,
    internalBonusRateSetup: VietnamInternalBonusRateSetupPage,
    scholarships: VietnamScholarshipsPage,
    studentSelfPayHousing: VietnamStudentSelfPayHousingPage,
    studentMasterSheet: VietnamStudentMasterSheetPage,
    dormProfitLoss: VietnamDormProfitLossPage,
    studentBilling: VietnamStudentBillingPage,
    dailyExpenseApplication: VietnamDailyExpenseApplicationPage,
    users: UsersPage,
  },
  // 印尼實習生系統：複製越南系統(vietnam)架構（對照 Layout.jsx 的 IMPLEMENTED_MODULES.indonesia）。
  indonesia: {
    dashboard: IndonesiaDashboardPage,
    students: IndonesiaStudentsPage,
    resumeLinks: IndonesiaResumeLinksPage,
    positions: IndonesiaPositionsPage,
    matches: IndonesiaMatchesPage,
    secondInterview: IndonesiaSecondInterviewsPage,
    admitted: IndonesiaAdmittedListPage,
    visaReminder: IndonesiaVisaReminderPage,
    visaProcessing: IndonesiaVisaProcessingPage,
    internshipDocs: IndonesiaInternshipDocsPage,
    applicationProgress: IndonesiaApplicationProgressPage,
    inTaiwanCare: IndonesiaInTaiwanCarePage,
    expectedArrival: IndonesiaExpectedArrivalPage,
    departureTransport: IndonesiaDepartureTransportPage,
    bankAccountProgress: IndonesiaBankAccountProgressPage,
    vehiclePickup: IndonesiaVehiclePickupPage,
    housing: IndonesiaHousingPage,
    dormManagement: IndonesiaDormManagementPage,
    customerServicePending: IndonesiaCustomerServicePendingPage,
    adminPending: IndonesiaAdminPendingPage,
    benefits: IndonesiaPositionBenefitsPage,
    companyNameTranslations: IndonesiaCompanyNameTranslationsPage,
    meetings: IndonesiaMeetingsPage,
    closedCases: IndonesiaClosedCasesPage,
    managerReport: IndonesiaManagerReportPage,
    unmatchedStudents: IndonesiaUnmatchedStudentsPage,
    schoolSetup: IndonesiaSchoolSetupPage,
    bonus: IndonesiaBonusPage,
    internalBonusRateSetup: IndonesiaInternalBonusRateSetupPage,
    scholarships: IndonesiaScholarshipsPage,
    studentSelfPayHousing: IndonesiaStudentSelfPayHousingPage,
    studentMasterSheet: IndonesiaStudentMasterSheetPage,
    dormProfitLoss: IndonesiaDormProfitLossPage,
    studentBilling: IndonesiaStudentBillingPage,
    users: UsersPage,
  },
  laborAgency: {
    dashboard: LaborAgencyDashboardPage,
    resumeLinks: LaborAgencyResumeLinksPage,
    workerRoster: LaborAgencyWorkerRosterPage,
    workers: LaborAgencyWorkersPage,
    employers: LaborAgencyEmployersPage,
    employerSummary: LaborAgencyEmployerSummaryPage,
    docsChecklist: LaborAgencyDocsChecklistPage,
    visaProcessing: LaborAgencyVisaProcessingPage,
    departure: LaborAgencyDeparturePage,
    arrivalNotice: LaborAgencyArrivalNoticePage,
    feeSetup: LaborAgencyFeeSetupPage,
    chargeRecords: LaborAgencyChargeRecordsPage,
    paymentRecords: LaborAgencyPaymentRecordsPage,
    bonus: LaborAgencyBonusPage,
    bonusRateSetup: LaborAgencyBonusRateSetupPage,
    users: UsersPage,
  },
  foodfactory: {
    inventory: InventoryPage,
    stock: StockPage,
    suppliers: SuppliersPage,
    purchases: PurchasesPage,
    products: ProductsPage,
    customers: CustomersPage,
    production: ProductionBatchesPage,
    shipments: ShipmentsPage,
    qcTemplates: QcTemplatesPage,
    qcRecords: QcRecordsPage,
    cost: CostAnalysisPage,
    pettyCash: PettyCashPage,
    incomeStatement: IncomeStatementPage,
    partners: PartnersPage,
    billing: CustomerInvoicesPage,
    history: HistoryPage,
    users: UsersPage,
  },
};

function ModuleRoute() {
  const { system, module } = useParams();
  const Page = PAGES[system]?.[module];
  if (!Page) return <TodoModule />;
  return (
    <Suspense fallback={<div className="content">載入中…</div>}>
      <Page />
    </Suspense>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/login/indonesia" element={<IndonesiaLoginPage />} />
        <Route path="/apply/dispatch" element={<DispatchApplyPage />} />
        <Route path="/apply/vietnam" element={<VietnamResumeApplyPage />} />
        <Route path="/apply/indonesia" element={<IndonesiaResumeApplyPage />} />
        <Route path="/apply/laborAgency" element={<LaborAgencyResumeApplyPage />} />
        <Route path="/apply/visitRecord/:studentId/:month/:role" element={<MonthlyVisitFormPage />} />
        <Route path="/about" element={<JunyuCompanySitePage />} />
        <Route path="/" element={<RequireAuth><CompanyPicker /></RequireAuth>} />
        <Route path="/company/:companyKey" element={<RequireAuth><CompanyHomePage /></RequireAuth>} />
        <Route path="/:system" element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<RedirectToFirstModule />} />
          <Route path="todo/:module" element={<TodoModule />} />
          <Route path=":module" element={<ModuleRoute />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}

function RedirectToFirstModule() {
  const { system } = useParams();
  const first = IMPLEMENTED_MODULES[system]?.[0];
  return first ? <Navigate to={`/${system}/${first}`} replace /> : <div className="content muted">此系統尚無已建置的模組</div>;
}
