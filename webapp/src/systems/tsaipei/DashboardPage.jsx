import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';

function effectiveExitDate(s) {
  return s.secondExitDate || s.firstExitDate || '';
}

// 每一項都是「總數(含已結案/已離台/已完成的)」－「結案」＝「現有」，三欄
// 用同一套公式，呈現方式統一：
// - 學生總數：結案＝學生資料勾選「結案」(confirmedClosed)
// - 已入台實習：總數＝曾經入台過(申辦進度追蹤的入台日期已到，排除該筆
//   申辦進度紀錄已結案的，跟申辦進度追蹤頁面本身的清單一致)，結案＝其中
//   已經離台的(在台簽證追蹤存檔時同步寫回學生資料的離境日期)，現有＝
//   目前還在實習中
// - 媒合中／已媒合：依媒合紀錄本身的狀態，結案＝該筆媒合紀錄勾選「結案」
//   (confirmedClosed)，跟媒合紀錄頁面只顯示未結案紀錄一致
// - 尚未安排：住宿安排裡還沒填入住日的紀錄，結案＝其中已標記「已完成」
//   (h.completed，例如學生中途取消實習、不需要再安排)
// - 宿舍代安排人數：住宿安排裡付款方式＝「廠商代付」的紀錄，結案＝其中
//   已標記「已完成」(已離宿歸檔)
function buildRow(label, total, closed) {
  return { label, total, closed, current: total - closed };
}

export default function DashboardPage() {
  useOutletContext();
  const { rows: students, loading: loadingStudents } = useCollection('tsaipei_students');
  const { rows: matches, loading: loadingMatches } = useCollection('tsaipei_matches');
  const { rows: applicationProgress, loading: loadingProgress } = useCollection('tsaipei_applicationProgress');
  const { rows: housingRecords, loading: loadingHousing } = useCollection('tsaipei_housingRecords');

  const loading = loadingStudents || loadingMatches || loadingProgress || loadingHousing;
  const today = new Date().toISOString().slice(0, 10);

  // 申辦進度追蹤頁面本身的清單會排除「已結案」(confirmedClosed)的紀錄，
  // 這裡也要排除，不然已結案、但入台日期還留著的舊紀錄會被多算進「已入台
  // 實習」的總數(跟 #558 修過的媒合中/已媒合同一種問題)。
  const openProgress = applicationProgress.filter((r) => !r.confirmedClosed);
  const arrivedProgress = openProgress.filter((r) => r.arrivalDate && r.arrivalDate <= today);
  const departedProgress = arrivedProgress.filter((r) => {
    const exitDate = effectiveExitDate(students.find((s) => s.id === r.studentId) || {});
    return exitDate && exitDate <= today;
  });

  const matchingMatches = matches.filter((m) => m.status === '媒合中');
  const matchedMatches = matches.filter((m) => m.status === '已媒合');

  const unarrangedHousing = housingRecords.filter((h) => !h.checkIn);
  const vendorHousing = housingRecords.filter((h) => h.payer === '廠商代付');

  const rows = [
    buildRow('學生總數', students.length, students.filter((s) => s.confirmedClosed).length),
    buildRow('已入台實習', arrivedProgress.length, departedProgress.length),
    buildRow('媒合中', matchingMatches.length, matchingMatches.filter((m) => m.confirmedClosed).length),
    buildRow('已媒合', matchedMatches.length, matchedMatches.filter((m) => m.confirmedClosed).length),
    buildRow('尚未安排', unarrangedHousing.length, unarrangedHousing.filter((h) => h.completed).length),
    buildRow('宿舍代安排人數', vendorHousing.length, vendorHousing.filter((h) => h.completed).length),
  ];

  return (
    <div className="content">
      <div className="page-header"><div><h2>儀表板</h2><div className="page-desc">國際實習生整體狀況總覽；每一項「現有」＝「總數」－「結案」</div></div></div>
      {loading ? <p className="muted">載入中…</p> : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>項目</th><th>總數</th><th>結案</th><th>現有</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td>{r.total}</td>
                  <td>{r.closed}</td>
                  <td style={{ fontWeight: 600 }}>{r.current}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
