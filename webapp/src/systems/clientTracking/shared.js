// Ported from the user's original Apps Script 業務客戶進度追蹤系統（Code.gs /
// Index.html）— same stage keys, demand types, service sub-stages and field
// names so existing habits/terminology carry over.

export const STAGES = [
  { key: 'lead', label: '名單開發', tag: 'tag-grey' },
  { key: 'contact', label: '接洽中', tag: 'tag-blue' },
  { key: 'visited', label: '已拜訪', tag: 'tag-amber' },
  { key: 'servicing', label: '服務中', tag: 'tag-green' },
  { key: 'terminated', label: '終止服務', tag: 'tag-red' },
  { key: 'contact_terminated', label: '接洽終止', tag: 'tag-jade' },
];
export const stageMap = Object.fromEntries(STAGES.map((s) => [s.key, s]));
export const STAGE_TAG = Object.fromEntries(STAGES.map((s) => [s.label, s.tag]));

export const TYPE_OPTIONS = ['製造業', '服務業', '旅宿業', '餐飲業'];
export const DEMAND_TYPES = ['外勞', '點評制', '代工', '台籍派遣', '外籍派遣', '國際學生', '專業白領'];
export const DOCUMENT_TYPES = ['勞資會議', '勞資核備'];

export const SERVICE_SUB_STAGES = [
  { key: 'initial', label: '初次服務', tag: 'tag-amber' },
  { key: 'stable', label: '穩定服務', tag: 'tag-green' },
  { key: 'care', label: '需關懷', tag: 'tag-jade' },
  { key: 'churn_risk', label: '瀕臨流失', tag: 'tag-red' },
];
export const serviceSubStageMap = Object.fromEntries(SERVICE_SUB_STAGES.map((s) => [s.key, s]));
export const SUB_STAGE_TAG = Object.fromEntries(SERVICE_SUB_STAGES.map((s) => [s.label, s.tag]));

export function normalizeDocs(existing) {
  const map = {};
  (existing || []).forEach((d) => { if (d?.type) map[d.type] = d; });
  return DOCUMENT_TYPES.map((t) => (map[t] ? { type: t, checked: !!map[t].checked, date: map[t].date || '' } : { type: t, checked: false, date: '' }));
}

export function blankClient() {
  return {
    company: '', managingCompany: '', subcontractCompany: '', owner: '', servicer: '', serviceAssistantPerson: '',
    contactPerson: '', phone: '', region: '', type: '',
    insuredLocalCount: '', insuredForeignCount: '', insuredMigrantCount: '',
    stage: 'lead',
    demandTypes: [], hasGroup: 'no', groupName: '', qualificationDocs: normalizeDocs([]), demandNotes: '',
    serviceSubStage: 'initial', serviceEvents: [],
    serviceStartDate: '', serviceEndDate: '',
    servedLocalCount: '', servedBlueCollarCount: '', servedForeignStudentCount: '', servedWhiteCollarCount: '',
    notes: '',
  };
}

export function totalInsured(c) {
  return (parseFloat(c.insuredLocalCount) || 0) + (parseFloat(c.insuredForeignCount) || 0) + (parseFloat(c.insuredMigrantCount) || 0);
}
export function totalServed(c) {
  return (parseFloat(c.servedLocalCount) || 0) + (parseFloat(c.servedBlueCollarCount) || 0)
    + (parseFloat(c.servedForeignStudentCount) || 0) + (parseFloat(c.servedWhiteCollarCount) || 0);
}

// 業務人員只能看到自己是「負責業務」或「負責服務」的客戶，其他角色不受限制
// （對應舊版 Code.gs 的 getClients() 權限邏輯）。沒有負責人、或自己顯示名稱
// 還沒設定時都不限制，避免剛建立的客戶或忘記設定顯示名稱時完全看不到資料。
export function scopeByOwnership(rows, { role, userDisplayName }) {
  if (role !== '業務人員' || !userDisplayName) return rows;
  return rows.filter((r) => r.owner === userDisplayName || r.servicer === userDisplayName);
}

const AVATAR_COLORS = ['#40566B', '#C08A2E', '#2F6E63', '#A24444', '#8A5A9E', '#8A6A4E'];
export function avatarColor(name) {
  const s = name || '?';
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = s.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
export function avatarInitial(name) {
  const s = (name || '').trim();
  return s ? s.charAt(0) : '—';
}
