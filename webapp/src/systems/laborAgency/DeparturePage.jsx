import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useCollection } from '../../lib/useCollection';
import { canEdit as computeCanEdit } from '../../lib/permissions';
import { t } from '../../lib/i18n';
import { uploadAttachment, deleteAttachmentFile, viewFile, downloadFile, MAX_ATTACHMENT_SIZE } from '../../lib/fileAttachment';
import { employerLabel, workerEmployerIds, getPairFlag, withPairFlag, withPairInfo, departureInfoOf, formatDateTimeDisplay } from './constants';

const UNSET_AGENCY = '__unset_agency__';
const UNMATCHED_EMPLOYER = '__unmatched__';

// <input type="datetime-local"> 的時間選擇器會依瀏覽器語系顯示 12 小時制
// (例如越南文介面顯示「SA/CH」上午/下午)，容易選錯上午下午導致存進去的
// 時間跟原本想輸入的差了 12 小時——改成日期欄位＋時/分兩個下拉選單，
// 固定 00-23 時、00-59 分，不經過瀏覽器的語系時間選擇器，避免這個問題。
// 儲存格式不變，仍是 datetime-local 原本的 "YYYY-MM-DDTHH:mm"。
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function DateTime24Input({ value, onChange }) {
  // 日期/時/分各自存成獨立的 state，不是直接從 value 拆解——不然沒先選
  // 日期就先點「時」「分」，因為還沒有日期可以組合，整個下拉選單被鎖
  // 死不能選（disabled），點了沒反應，使用者會以為選單壞掉。改成三個
  // 都能任意順序先選，等三個都選了才組成完整的 "YYYY-MM-DDTHH:mm" 存
  // 回去；只要有一個還沒選齊，就先不通知上層存檔，但畫面上使用者選過
  // 的還是會顯示出來。
  const initialParts = (value || '').split('T');
  const initialTime = (initialParts[1] || '').split(':');
  const [date, setDate] = useState(initialParts[0] || '');
  const [hour, setHour] = useState(initialTime[0] || '');
  const [minute, setMinute] = useState(initialTime[1] || '');

  function commit(nextDate, nextHour, nextMinute) {
    if (nextDate && nextHour && nextMinute) {
      onChange(`${nextDate}T${nextHour}:${nextMinute}`);
    } else if (!nextDate) {
      onChange('');
    }
  }
  function handleDateChange(newDate) {
    setDate(newDate);
    commit(newDate, hour, minute);
  }
  function handleHourChange(newHour) {
    setHour(newHour);
    commit(date, newHour, minute);
  }
  function handleMinuteChange(newMinute) {
    setMinute(newMinute);
    commit(date, hour, newMinute);
  }

  // 外層 .form-grid 的全域樣式會把裡面的 select 都強制設成 width:100%，
  // 在這個橫向排列的小方框裡會把「時」「分」兩個下拉選單擠到看不見
  // 選的是哪個數字（只剩一個箭頭），所以這裡用行內樣式蓋掉寬度，固定
  // 大小、不讓 flex 容器把它們壓扁。另外手機窄螢幕時，.form-grid 一欄
  // 的寬度常常塞不下日期＋時＋分三個元件並排，會被擠出欄位外變成看不到
  // 、點不到（使用者實際回報過分鐘選單點不到）——用 flexWrap 讓日期
  // 欄位自己獨佔一行（flex-basis 100%），時/分擠不下時自動換到下一行，
  // 不會被裁掉或跑到看不見的地方。
  const selectStyle = { width: 64, flex: '0 0 auto' };
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
      <input type="date" value={date} onChange={(e) => handleDateChange(e.target.value)} style={{ flex: '1 1 130px', minWidth: 130 }} />
      <select value={hour} onChange={(e) => handleHourChange(e.target.value)} style={selectStyle}>
        <option value="" disabled>時</option>
        {HOUR_OPTIONS.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      :
      <select value={minute} onChange={(e) => handleMinuteChange(e.target.value)} style={selectStyle}>
        <option value="" disabled>分</option>
        {MINUTE_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
    </span>
  );
}

// 名單來源：某一筆配對在辦理簽證標記「完成」(visaCompletedMap) 的，
// 自動出現在這裡安排出境行程；填好航班資訊後按「已完成」
// (departureCompletedMap)，那一筆會從這份名單消失，接著自動出現在
// 「入境通知」頁面——完成/刪除都只影響那一筆配對。依仲介、雇主分類
// 顯示。
export default function DeparturePage() {
  const { system, role, overrides, lang } = useOutletContext();
  const canEditPage = computeCanEdit(system, 'departure', role, overrides);
  const { rows: workers, loading, update } = useCollection('laborAgency_workers');
  const { rows: employers } = useCollection('laborAgency_employers');
  const [editing, setEditing] = useState(null); // { worker, employerId }

  const employerOf = (id) => employers.find((e) => e.id === id);
  const rows = workers
    .flatMap((w) => {
      const ids = workerEmployerIds(w);
      return ids.length ? ids.map((employerId) => ({ worker: w, employerId })) : [{ worker: w, employerId: null }];
    })
    .filter((r) => getPairFlag(r.worker, 'visaCompletedMap', r.employerId)
      && !getPairFlag(r.worker, 'departureCompletedMap', r.employerId)
      && !getPairFlag(r.worker, 'departureListRemovedMap', r.employerId));
  const agencyKeys = [...new Set(rows.map((r) => (r.employerId ? (employerOf(r.employerId)?.agencyName || UNSET_AGENCY) : UNSET_AGENCY)))]
    .sort((a, b) => (a === UNSET_AGENCY ? 1 : b === UNSET_AGENCY ? -1 : a.localeCompare(b)));

  async function handleSave(worker, employerId, data) {
    await update(worker.id, { departureInfoMap: withPairInfo(worker, 'departureInfoMap', employerId, data) });
    setEditing(null);
  }
  async function handleComplete(w, employerId) {
    await update(w.id, { departureCompletedMap: withPairFlag(w, 'departureCompletedMap', employerId, true) });
  }
  // 刪除：只從「出境辦理」這份名單移除那一筆配對，不影響移工本身的
  // 資料，也不影響其他頁面——用 departureListRemovedMap 這個頁面專屬、
  // 依配對獨立的隱藏旗標。
  async function handleRemove(w, employerId) {
    await update(w.id, { departureListRemovedMap: withPairFlag(w, 'departureListRemovedMap', employerId, true) });
  }
  // 返回：取消「辦理簽證」對那一筆配對標記的已完成，讓它從這份名單消失、
  // 重新出現在「辦理簽證」頁面——只影響那一筆配對。
  async function handleBack(w, employerId) {
    await update(w.id, { visaCompletedMap: withPairFlag(w, 'visaCompletedMap', employerId, false) });
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h2>{t('出境辦理', lang)}</h2>
          <div className="page-desc">{t('自動列出簽證已完成的移工，安排出境航班與交通；完成後進入下一關「入境通知」', lang)}{!canEditPage && `（${t('唯讀', lang)}）`}</div>
        </div>
      </div>
      {loading ? <p className="muted">{t('載入中…', lang)}</p> : (
        rows.length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>{t('目前沒有待安排出境的名單', lang)}</p></div>
        ) : agencyKeys.map((agencyKey) => {
          const group = rows.filter((r) => (r.employerId ? (employerOf(r.employerId)?.agencyName || UNSET_AGENCY) : UNSET_AGENCY) === agencyKey);
          return (
            <div key={agencyKey} style={{ marginBottom: 24 }}>
              <h3 style={{ marginBottom: 10 }}>{agencyKey === UNSET_AGENCY ? t('未填仲介名稱', lang) : agencyKey}<span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>（{group.length}）</span></h3>
              <div className="card" style={{ overflowX: 'auto' }}>
                <div className="table-wrap"><table>
                  <thead>
                    <tr>
                      <th>{t('姓名', lang)}</th><th>{t('雇主', lang)}</th><th>{t('航空公司', lang)}</th><th>{t('航班編號', lang)}</th>
                      <th>{t('出入境航廈', lang)}</th><th>{t('班機時間', lang)}</th><th>{t('抵達時間', lang)}</th><th>{t('車資費用', lang)}</th>
                      <th>{t('請款對象', lang)}</th><th>{t('是否列入客戶請款', lang)}</th>{canEditPage && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {group.map(({ worker: w, employerId }) => {
                      const info = departureInfoOf(w, employerId);
                      return (
                      <tr key={`${w.id}-${employerId || UNMATCHED_EMPLOYER}`}>
                        <td style={{ fontWeight: 600 }}>{w.name}</td>
                        <td>{employerId ? employerLabel(employers, employerId, lang) : t('尚未配對', lang)}</td>
                        <td>{info.flightAirline || '—'}</td>
                        <td>{info.flightNumber || '—'}</td>
                        <td>{info.flightTerminal || '—'}</td>
                        <td>{formatDateTimeDisplay(info.flightTime) || '—'}</td>
                        <td>{formatDateTimeDisplay(info.arrivalTime) || '—'}</td>
                        <td>{info.transportFee ? (+info.transportFee).toLocaleString() : '—'}</td>
                        <td>{info.billingParty || '—'}</td>
                        <td>{info.includeInBilling ? t('是', lang) : t('否', lang)}</td>
                        {canEditPage && (
                          <td className="row-actions">
                            <button onClick={() => setEditing({ worker: w, employerId })}>{t('編輯', lang)}</button>
                            <button className="primary" onClick={() => handleComplete(w, employerId)}>{t('已完成', lang)}</button>
                            <button onClick={() => handleBack(w, employerId)}>{t('返回', lang)}</button>
                            <button className="danger" onClick={() => handleRemove(w, employerId)}>{t('刪除', lang)}</button>
                          </td>
                        )}
                      </tr>
                      );
                    })}
                  </tbody>
                </table></div>
              </div>
            </div>
          );
        })
      )}
      {editing && (
        <DepartureFormModal
          worker={editing.worker}
          employerId={editing.employerId}
          onCancel={() => setEditing(null)}
          onSave={handleSave}
          lang={lang}
        />
      )}
    </div>
  );
}

function DepartureFormModal({ worker, employerId, onCancel, onSave, lang }) {
  const initial = departureInfoOf(worker, employerId);
  const [form, setForm] = useState({
    flightAirline: initial.flightAirline || '',
    flightNumber: initial.flightNumber || '',
    flightTerminal: initial.flightTerminal || '',
    flightTime: initial.flightTime || '',
    arrivalTime: initial.arrivalTime || '',
    transportFee: initial.transportFee || '',
    billingParty: initial.billingParty || '',
    includeInBilling: !!initial.includeInBilling,
    visaPhotoUrl: initial.visaPhotoUrl || '',
    visaPhotoName: initial.visaPhotoName || '',
    visaPhotoPath: initial.visaPhotoPath || '',
  });
  const [uploading, setUploading] = useState(false);

  async function handleUploadVisaPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_SIZE) {
      alert('檔案太大（上限 4MB），請精簡後再上傳。');
      return;
    }
    setUploading(true);
    try {
      const { url, name, path } = await uploadAttachment(file, 'laborAgency_attachments/visaPhoto');
      setForm((f) => ({ ...f, visaPhotoUrl: url, visaPhotoName: name, visaPhotoPath: path }));
    } catch (err) {
      alert(`上傳失敗：${err?.message || '請稍後再試'}`);
    } finally {
      setUploading(false);
    }
  }

  function handleRemoveVisaPhoto() {
    deleteAttachmentFile(form.visaPhotoPath);
    setForm((f) => ({ ...f, visaPhotoUrl: '', visaPhotoName: '', visaPhotoPath: '' }));
  }

  function handleSubmit(e) {
    e.preventDefault();
    onSave(worker, employerId, { ...form, transportFee: Number(form.transportFee) || 0 });
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{worker.name} － {t('出境安排', lang)}</h3>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <label>{t('航空公司', lang)}<input value={form.flightAirline} onChange={(e) => setForm({ ...form, flightAirline: e.target.value })} /></label>
            <label>{t('航班編號', lang)}<input value={form.flightNumber} onChange={(e) => setForm({ ...form, flightNumber: e.target.value })} /></label>
            <label>{t('出入境航廈', lang)}<input value={form.flightTerminal} onChange={(e) => setForm({ ...form, flightTerminal: e.target.value })} /></label>
            {/* 跨兩欄（gridColumn: '1 / -1'）：日期＋時＋分三個元件並排需要的
                寬度，比 .form-grid 預設兩欄其中一欄的寬度還寬，塞在單欄裡
                窄螢幕會被擠到看不到、點不到時/分選單（使用者實際回報過），
                改成獨佔整行，兩欄寬度足夠三個元件排在同一行。 */}
            <label style={{ gridColumn: '1 / -1' }}>{t('班機時間', lang)}<DateTime24Input value={form.flightTime} onChange={(v) => setForm({ ...form, flightTime: v })} /></label>
            <label style={{ gridColumn: '1 / -1' }}>{t('抵達時間', lang)}<DateTime24Input value={form.arrivalTime} onChange={(v) => setForm({ ...form, arrivalTime: v })} /></label>
            <label>{t('車資費用', lang)}<input type="number" value={form.transportFee} onChange={(e) => setForm({ ...form, transportFee: e.target.value })} /></label>
            <label>{t('請款對象', lang)}<input value={form.billingParty} onChange={(e) => setForm({ ...form, billingParty: e.target.value })} /></label>
            <label>
              {t('是否列入客戶請款', lang)}
              <input type="checkbox" checked={form.includeInBilling} onChange={(e) => setForm({ ...form, includeInBilling: e.target.checked })} style={{ width: 'auto' }} />
            </label>
            <label>
              {t('簽證照片', lang)}
              {form.visaPhotoName ? (
                <div className="row-actions">
                  <span style={{ fontSize: 12 }}>{form.visaPhotoName}</span>
                  <button type="button" onClick={() => viewFile(form.visaPhotoUrl)}>{t('顯示', lang)}</button>
                  <button type="button" onClick={() => downloadFile(form.visaPhotoUrl, form.visaPhotoName)}>{t('下載', lang)}</button>
                  <button type="button" className="danger" onClick={handleRemoveVisaPhoto} disabled={uploading}>{t('移除', lang)}</button>
                </div>
              ) : (
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={uploading} onChange={handleUploadVisaPhoto} />
              )}
              {uploading && <span className="muted" style={{ fontSize: 12 }}>{t('上傳中…', lang)}</span>}
            </label>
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
