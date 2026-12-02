/**
 * สำรองฐานข้อมูลพาเลททั้งก้อน (อ่านอย่างเดียว) — แผนพัฒนา P0-1 · D8
 *
 * ใช้ :
 *   node scripts/backup-db.cjs --key "<ไฟล์กุญแจ .json>" --out "<โฟลเดอร์เก็บ>" [--keep 90]
 * ได้ไฟล์ pallet-YYYYMMDD-HHMM.json.gz (เวลาไทย) และลบไฟล์เก่าเกิน --keep ไฟล์ (เฉพาะไฟล์ชื่อแบบนี้เท่านั้น)
 *
 * ตั้งให้รันทุกคืน : Task Scheduler ของเครื่องที่เปิดตลอด หรือ Synology Task Scheduler (ถ้า NAS มี Node.js)
 * ห้ามเก็บไฟล์สำรองใน git / โฟลเดอร์ที่แชร์สาธารณะ (เป็นข้อมูลจริงของบริษัท)
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const admin = require('firebase-admin');

const arg = (name, def) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : def;
};
const KEY = arg('--key', process.env.GOOGLE_APPLICATION_CREDENTIALS);
const OUT = arg('--out');
const KEEP = Math.max(7, parseInt(arg('--keep', '90'), 10) || 90);
const DATABASE_URL = 'https://pallet-management-system-310ed-default-rtdb.asia-southeast1.firebasedatabase.app';

if (!KEY || !OUT) {
    console.error('ใช้ : node scripts/backup-db.cjs --key <ไฟล์กุญแจ> --out <โฟลเดอร์> [--keep 90]');
    process.exit(2);
}

(async () => {
    const app = admin.initializeApp({ credential: admin.credential.cert(JSON.parse(fs.readFileSync(KEY, 'utf8'))), databaseURL: DATABASE_URL }, 'backup');
    const snap = await app.database().ref('/').once('value');
    const json = JSON.stringify(snap.val());
    if (!json || json.length < 1000) throw new Error('ข้อมูลที่อ่านได้เล็กผิดปกติ — ไม่บันทึกทับ');

    const th = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
    const name = `pallet-${th.slice(0, 10).replace(/-/g, '')}-${th.slice(11, 16).replace(':', '')}.json.gz`;
    fs.mkdirSync(OUT, { recursive: true });
    const tmp = path.join(OUT, name + '.tmp');
    fs.writeFileSync(tmp, zlib.gzipSync(json));
    // ตรวจไฟล์ที่เขียนอ่านกลับได้ครบ ก่อนเปลี่ยนชื่อเป็นไฟล์จริง
    const back = zlib.gunzipSync(fs.readFileSync(tmp)).toString('utf8');
    if (back.length !== json.length) throw new Error('ตรวจไฟล์สำรองไม่ผ่าน');
    fs.renameSync(tmp, path.join(OUT, name));

    const files = fs.readdirSync(OUT).filter(f => /^pallet-\d{8}-\d{4}\.json\.gz$/.test(f)).sort();
    const remove = files.slice(0, Math.max(0, files.length - KEEP));
    remove.forEach(f => fs.unlinkSync(path.join(OUT, f)));
    const data = JSON.parse(back);
    const txCount = Array.isArray(data.transactions) ? data.transactions.filter(Boolean).length : Object.keys(data.transactions || {}).length;
    console.log(`สำรองแล้ว ${name} · ${(json.length / 1048576).toFixed(1)} MB · รายการ ${txCount} · ลบไฟล์เก่า ${remove.length}`);
    process.exit(0);
})().catch(e => { console.error('สำรองไม่สำเร็จ :', e.message); process.exit(1); });
