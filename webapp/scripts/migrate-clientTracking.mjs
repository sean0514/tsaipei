// One-time migration script: reads the JSON exported from the OLD 業務客戶
// 進度追蹤系統 Apps Script project's spreadsheet (via the temporary
// exportClientTrackingForMigration() function — see
// webapp/scripts/README-migrate-clientTracking.md for the exact steps) and
// writes it into Firestore under the clientTracking_* collections,
// preserving each record's original spreadsheet `id` as the Firestore
// document ID so re-running this script is safe (it overwrites the same
// docs instead of duplicating them).
//
// Usage (from webapp/):
//   npm install firebase-admin
//   node scripts/migrate-clientTracking.mjs <path-to-service-account.json> <path-to-clientTracking_migration_export.json> [--dry-run]
//
// Not part of the deployed app — safe to delete this file (and undo the
// firebase-admin install) once the migration is done.

import { readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const [, , serviceAccountPath, exportPath, ...rest] = process.argv;
const dryRun = rest.includes('--dry-run');
if (!serviceAccountPath || !exportPath) {
  console.error('Usage: node scripts/migrate-clientTracking.mjs <service-account.json> <clientTracking_migration_export.json> [--dry-run]');
  process.exit(1);
}

const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
const data = JSON.parse(readFileSync(exportPath, 'utf8'));

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

const ROLE_LABEL = { admin: '系統管理員', manager: '主管', sales: '業務人員' };

// 舊版 Code.gs 把這幾欄存成「逗號分隔字串」或 JSON 字串（因為 Google 試算表
// 儲存格只能放文字），這裡還原成新系統（Firestore）要的陣列/物件格式——
// 對應舊版 getClients() 的解析邏輯。
function parseDemandTypes(v) {
  return String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
}
function parseJsonArray(v) {
  if (Array.isArray(v)) return v;
  if (!v) return [];
  try { return JSON.parse(v) || []; } catch { return []; }
}

function convertClient(row) {
  const { id, password, ...rest } = row;
  return {
    ...rest,
    demandTypes: parseDemandTypes(row.demandTypes),
    qualificationDocs: parseJsonArray(row.qualificationDocs),
    serviceEvents: parseJsonArray(row.serviceEvents),
  };
}

async function commitInBatches(writes) {
  const BATCH_LIMIT = 450; // Firestore hard cap is 500 writes/batch
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    writes.slice(i, i + BATCH_LIMIT).forEach(({ ref, data: docData }) => batch.set(ref, docData));
    if (!dryRun) await batch.commit();
  }
}

async function migrateClients() {
  const rows = (data.Clients || []).filter((r) => r.id !== '' && r.id != null);
  if (!rows.length) { console.log('- Clients：沒有資料，略過'); return; }
  const writes = rows.map((row) => ({ ref: db.collection('clientTracking_clients').doc(String(row.id)), data: convertClient(row) }));
  await commitInBatches(writes);
  console.log(`${dryRun ? '(dry-run) ' : ''}+ Clients -> clientTracking_clients: ${writes.length} 筆`);
}

async function migrateMeetings() {
  const rows = (data.Meetings || []).filter((r) => r.id !== '' && r.id != null);
  if (!rows.length) { console.log('- Meetings：沒有資料，略過'); return; }
  const writes = rows.map((row) => {
    const { id, ...rest } = row;
    return { ref: db.collection('clientTracking_meetings').doc(String(id)), data: rest };
  });
  await commitInBatches(writes);
  console.log(`${dryRun ? '(dry-run) ' : ''}+ Meetings -> clientTracking_meetings: ${writes.length} 筆`);
}

function printUserSummary() {
  const rows = data.Users || [];
  if (!rows.length) { console.log('- Users：沒有資料'); return; }
  console.log('\nUsers 分頁沒有自動匯入（新系統改用 Firebase Auth 登入，不是帳號密碼），舊帳號清單如下，請依照 webapp/README.md 的步驟，用這些人的 email 在 Firebase Console → Authentication 建立帳號，再到「使用人員」頁面用該帳號的 UID 設定角色：\n');
  rows.forEach((u) => console.log(`  - ${u.name}（${ROLE_LABEL[String(u.role).toLowerCase()] || u.role}）`));
}

async function main() {
  console.log(`讀到的分頁：${Object.keys(data).join(', ')}${dryRun ? '（--dry-run，不會實際寫入）' : ''}`);
  await migrateClients();
  await migrateMeetings();
  printUserSummary();
  console.log('\n完成！');
}

main().catch((err) => {
  console.error('匯入失敗：', err);
  process.exit(1);
});
