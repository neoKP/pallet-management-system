/**
 * ตรวจว่ากฎ STEP3 ไม่ทำให้การบันทึกจริงล้ม เมื่อใช้กับ "สำเนาข้อมูลจริง" (ข้อมูลเก่าอาจผิดรูปตามกฎ .validate)
 * รันเฉพาะเมื่อมี REALDATA_FILE + emulator (ไม่อยู่ในชุดเทสต์ปกติ) · ไม่แตะข้อมูลจริง
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'fs';
import { initializeApp as initAdmin, deleteApp as deleteAdminApp, App as AdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getDatabase as getAdminDb } from 'firebase-admin/database';
import { initializeApp, deleteApp, FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, get, runTransaction, goOffline } from 'firebase/database';
import { usernameToEmail } from '../utils/authClaims';
import { Transaction } from '../types';
import { normalizeTransactions, createMovementMutator, createConfirmReceiveMutator, createAdjustMutator, StockMutator, MutationResult } from '../utils/stockMutation';
import { bangkokDate, newDocMarker } from '../utils/ledger';

const PROJECT_ID = 'pallet-management-system-310ed';
const NS = 'pallet-management-system-310ed-default-rtdb';
const DB_HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FILE = process.env.REALDATA_FILE;
const PASSWORD = 'emulator-only-pass-1';

let admin: AdminApp;
let client: FirebaseApp;

describe.skipIf(!DB_HOST || !AUTH_HOST || !FILE)('STEP3 กับสำเนาข้อมูลจริง', () => {
    beforeAll(async () => {
        admin = initAdmin({ projectId: PROJECT_ID, databaseURL: `http://${DB_HOST}?ns=${NS}` }, 'admin-real');
        const u = await getAdminAuth(admin).createUser({ email: usernameToEmail('user_cm'), password: PASSWORD });
        await getAdminAuth(admin).setCustomUserClaims(u.uid, { role: 'USER', branchId: 'cm' });
        await getAdminDb(admin).ref('/').set(JSON.parse(readFileSync(FILE!, 'utf8')));
        client = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator', databaseURL: `http://${DB_HOST}?ns=${NS}` }, 'c-real');
        connectAuthEmulator(getAuth(client), `http://${AUTH_HOST}`, { disableWarnings: true });
        const [h, p] = DB_HOST!.split(':');
        connectDatabaseEmulator(getDatabase(client), h, Number(p));
        await signInWithEmailAndPassword(getAuth(client), usernameToEmail('user_cm'), PASSWORD);
    }, 120000);

    afterAll(async () => {
        try { goOffline(getDatabase(client)); } catch { /* */ }
        await deleteApp(client).catch(() => {});
        await deleteAdminApp(admin).catch(() => {});
    });

    it('พนักงานบันทึกแบบก้อนเดียวที่ราก (เหมือน commitStockMutation) ได้ บนข้อมูลจริงทั้งก้อน', async () => {
        const db = getDatabase(client);
        const before = (await get(ref(db, 'stock/cm/loscam_red'))).val();
        const r = await runTransaction(ref(db, '/'), (cur: any) => {
            if (!cur) return cur;
            cur.stock.cm.loscam_red = (cur.stock.cm.loscam_red || 0) + 1;
            return cur;
        });
        expect(r.committed).toBe(true);
        expect((await get(ref(db, 'stock/cm/loscam_red'))).val()).toBe(before + 1);
    }, 120000);

    it('แผนพัฒนาระยะ 1 : ช่องใหม่ (ผู้ทำ / รอตรวจสอบ / คืนอัตโนมัติ / ยกเลิก) ผ่านกฎ STEP3 บนข้อมูลจริง', async () => {
        const db = getDatabase(client);
        // เหมือน firebase.ts attemptCommit : ทั้งรากในคำสั่งเดียว
        const commit = async (m: StockMutator) => {
            let err: unknown = null;
            const r = await runTransaction(ref(db, '/'), (cur: any) => {
                if (cur === null) return null;
                try {
                    const next = m(cur.stock, normalizeTransactions(cur.transactions));
                    return { ...cur, stock: JSON.parse(JSON.stringify(next.stock)), transactions: JSON.parse(JSON.stringify(next.txs)) };
                } catch (e) { err = e; return undefined; }
            }, { applyLocally: false });
            if (err) throw err;
            expect(r.committed).toBe(true);
        };
        const actor = { username: 'user_cm', name: 'ทดสอบตัวจำลอง', role: 'USER' };
        const now = Date.now();
        const stamp = { createdAt: new Date(now).toISOString(), createdBy: actor.username, createdByName: actor.name };
        const today = bangkokDate(now);

        // ซีโน่รับเข้า CM (ไม่ใช่ NW = ไม่มีคืนอัตโนมัติ) แล้วโอนไป NW
        await commit(createMovementMutator([{ id: now, date: new Date(now).toISOString(), docNo: newDocMarker('EXT-IN', today), type: 'IN', status: 'COMPLETED',
            source: 'sino', dest: 'cm', palletId: 'loscam_red', qty: 12, ...stamp } as Transaction], { clientKey: `ck-emu-${now}` }));
        const out: MutationResult = {};
        await commit(createMovementMutator([{ id: now + 1, date: new Date(now).toISOString(), docNo: newDocMarker('INT', today), type: 'OUT', status: 'PENDING',
            source: 'cm', dest: 'hub_nw', palletId: 'loscam_red', qty: 10, ...stamp } as Transaction], { clientKey: `ck-emu2-${now}`, result: out }));
        const txs = normalizeTransactions((await get(ref(db, 'transactions'))).val());
        const sent = txs.find(t => t.docNo === out.docNo)!;
        // รับไม่ครบ → ส่วนขาดไปรอตรวจสอบ
        await commit(createConfirmReceiveMutator([{ ...sent, qty: 7 }], undefined, { actor, nowMs: now }));
        const after = normalizeTransactions((await get(ref(db, 'transactions'))).val());
        expect(after.find(t => t.difOf === out.docNo && t.difKind === 'SHORT')?.qty).toBe(3);
        // ปรับยอดคิดจากยอดสด
        const live = (await get(ref(db, 'stock/cm/loscam_blue'))).val() || 0;
        await commit(createAdjustMutator({ branchId: 'cm', palletId: 'loscam_blue', newQty: live + 1, expectedQty: live,
            tx: { id: now + 5, date: new Date(now).toISOString(), docNo: newDocMarker('ADJ', today), type: 'ADJUST', status: 'COMPLETED', source: '', dest: '', palletId: 'loscam_blue', qty: 0, note: 'ทดสอบตัวจำลอง', ...stamp } as Transaction }));
        expect((await get(ref(db, 'stock/cm/loscam_blue'))).val()).toBe(live + 1);
    }, 120000);
});
