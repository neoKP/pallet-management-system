/**
 * เทสต์แผนพัฒนาระบบพาเลท ระยะ 0–1 (2 ธ.ค. 69) — เรียกโค้ดจริงทุกข้อ และทุกข้อล้มกับโค้ดเดิม
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Stock, Transaction, PalletId } from '../types';
import {
    createMovementMutator,
    createConfirmReceiveMutator,
    createCancelMutator,
    createAdjustMutator,
    createResolveDiffMutator,
    createMaintenanceMutator,
    createPartnerAdjustMutator,
    StockValidationError,
    StockMutator,
    MutationResult,
    Actor,
} from './stockMutation';
import {
    bangkokDate, validateDocDate, docDateToTimestamp, allocateDocNos, newDocMarker, nextRunning,
    makeCheckpoint, replayStock, diffStock, findDuplicateDocNos,
} from './ledger';
import { checkMovement, isPartnerAllowedAtBranch, docPrefix } from './movementRules';
import { calculatePartnerBalance } from './businessLogic';
import { AUTHORIZED_USERS } from '../constants';
import { parseClaims, claimsForAccount } from './authClaims';
import { placeName, placeShort } from './palletUi';

const makeStock = (o: Partial<Record<string, Record<string, number>>> = {}): Stock => ({
    hub_nw: { loscam_red: 100, loscam_blue: 20, general: 50, hiq: 0 },
    plk: { loscam_red: 20, loscam_blue: 0, general: 10 },
    cm: { loscam_red: 0 }, kpp: { loscam_red: 0 }, ekp: { loscam_red: 0 }, ms: { loscam_red: 0 },
    sai3: { loscam_red: 0 }, maintenance_stock: { loscam_red: 0, general: 0 }, scrap_stock: { loscam_red: 0, general: 0 },
    ...o,
} as unknown as Stock);

const tx = (o: Partial<Transaction> = {}): Transaction => ({
    id: 1, date: '2026-12-02T03:00:00.000Z', docNo: 'INT-20261202-001', type: 'OUT', status: 'PENDING',
    source: 'hub_nw', dest: 'plk', palletId: 'loscam_red' as PalletId, qty: 10, ...o,
} as Transaction);

const db = (stock: Stock, txs: Transaction[] = []) => {
    let s = stock, t = txs;
    return {
        run(m: StockMutator) { const r = m(s, t); s = r.stock; t = r.txs; },
        get stock() { return s; }, get txs() { return t; },
    };
};

const ADMIN: Actor = { username: 'admin', name: 'สมชาย', role: 'ADMIN' };
const USER_NW: Actor = { username: 'user_nw', name: 'สมหญิง', role: 'USER' };
const T0 = Date.parse('2026-12-02T03:00:00Z'); // 10:00 น. เวลาไทย

// ---------------------------------------------------------------------------
describe('P1-1 วันที่ตามเวลาไทย + วันที่เอกสาร', () => {
    it('06:30 น. เวลาไทย ต้องเป็นวันเดียวกัน (เดิมตัดวันแบบเวลาสากล = เมื่อวาน)', () => {
        const t = Date.parse('2026-12-01T23:30:00Z'); // = 2 ธ.ค. 06:30 น. ไทย
        expect(bangkokDate(t)).toBe('2026-12-02');
        expect(new Date(t).toISOString().slice(0, 10)).toBe('2026-12-01'); // วิธีเดิม
    });
    it('ผู้ใช้สาขาลงได้เฉพาะวันนี้ · Admin ย้อนได้ 7 วัน · อนาคตไม่ได้', () => {
        const now = new Date(T0);
        expect(validateDocDate('2026-12-02', 'USER', now)).toBeNull();
        expect(validateDocDate('2026-12-01', 'USER', now)).toMatch(/วันนี้/);
        expect(validateDocDate('2026-11-25', 'ADMIN', now)).toBeNull();
        expect(validateDocDate('2026-11-24', 'ADMIN', now)).toMatch(/7 วัน/);
        expect(validateDocDate('2026-12-03', 'ADMIN', now)).toMatch(/ไม่เกินวันนี้/);
    });
    it('วันที่ไม่มีจริงในปฏิทินใช้ไม่ได้ (2026-11-31 จะถูกเลื่อนเป็น 1 ธ.ค. ถ้าไม่ตรวจ)', () => {
        const now = new Date(T0);
        expect(validateDocDate('2026-11-31', 'ADMIN', now)).toMatch(/ไม่ถูกต้อง/);
        expect(validateDocDate('2026-02-30', 'ADMIN', now)).toMatch(/ไม่ถูกต้อง/);
    });
    it('เอกสารย้อนหลังเก็บเวลาเที่ยงวันของวันนั้น (ลงรายงานวันถูก)', () => {
        const now = new Date(T0);
        expect(docDateToTimestamp('2026-12-02', now)).toBe(now.toISOString());
        expect(bangkokDate(Date.parse(docDateToTimestamp('2026-11-30', now)))).toBe('2026-11-30');
    });
});

// ---------------------------------------------------------------------------
describe('P1-2 เลขเอกสารออกจากข้อมูลสด', () => {
    it('ใช้เลขสูงสุด + 1 ไม่ใช่นับจำนวน (เลขที่ถูกยกเลิก / ข้ามไม่ทำให้ซ้ำ)', () => {
        const existing = [tx({ docNo: 'INT-20261202-001' }), tx({ docNo: 'INT-20261202-005' })];
        expect(nextRunning('INT', '20261202', existing)).toBe(6);
    });
    it('เลขเกิน 999 ได้ ไม่ล้มทั้งวัน', () => {
        const existing = [tx({ docNo: 'ADJ-20261202-999' })];
        const { txs } = allocateDocNos([tx({ docNo: newDocMarker('ADJ', '2026-12-02') })], existing);
        expect(txs[0].docNo).toBe('ADJ-20261202-1000');
    });
    it('สองสาขาบันทึกต่อกัน ได้คนละเลข (เดิมนับจากจอ ได้เลขซ้ำ)', () => {
        const d = db(makeStock());
        d.run(createMovementMutator([tx({ id: 10, docNo: newDocMarker('INT', '2026-12-02') })]));
        d.run(createMovementMutator([tx({ id: 11, docNo: newDocMarker('INT', '2026-12-02') })]));
        expect(d.txs.map(t => t.docNo)).toEqual(['INT-20261202-001', 'INT-20261202-002']);
    });
    it('id ชนกับรายการเดิม ต้องได้ id ใหม่ ไม่ทับแถวของคนอื่น', () => {
        const other = tx({ id: 50, docNo: 'EXT-IN-20261202-001', source: 'sino', dest: 'cm', status: 'COMPLETED' });
        const d = db(makeStock(), [other]);
        d.run(createMovementMutator([tx({ id: 50, docNo: newDocMarker('INT', '2026-12-02') })]));
        expect(d.txs).toHaveLength(2);
        expect(d.txs[0]).toEqual(other);
    });
    it('กดซ้ำ / ระบบลองใหม่ด้วยรหัสการกดเดิม ไม่บันทึกซ้ำ', () => {
        const d = db(makeStock());
        const r1: MutationResult = {}, r2: MutationResult = {};
        d.run(createMovementMutator([tx({ id: 10, docNo: newDocMarker('INT', '2026-12-02') })], { clientKey: 'ck-1', result: r1 }));
        d.run(createMovementMutator([tx({ id: 11, docNo: newDocMarker('INT', '2026-12-02') })], { clientKey: 'ck-1', result: r2 }));
        expect(d.txs).toHaveLength(1);
        expect(d.stock.hub_nw.loscam_red).toBe(90);
        expect(r2).toMatchObject({ alreadySaved: true, docNo: r1.docNo });
    });
    it('งานซ่อมได้ prefix MNT ขายซาก SCR (เดิมปนกับใบโอน INT)', () => {
        expect(docPrefix('MAINTENANCE', 'maintenance_stock', 'maintenance_stock')).toBe('MNT');
        expect(docPrefix('SCRAP_SALE', 'scrap_stock', 'SOLD')).toBe('SCR');
        expect(docPrefix('IN', 'sino', 'hub_nw')).toBe('EXT-IN');
    });
});

// ---------------------------------------------------------------------------
describe('P1-3 / P1-4 รับไม่ครบ / เกิน / ผิดชนิด → รอตรวจสอบ', () => {
    const pendingDoc = () => [
        tx({ id: 1, palletId: 'loscam_red' as PalletId, qty: 10 }),
        tx({ id: 2, palletId: 'loscam_blue' as PalletId, qty: 5 }),
    ];
    const afterSend = () => makeStock({ hub_nw: { loscam_red: 90, loscam_blue: 15, general: 50 } });

    it('ผู้รับลบแถวทิ้งในหน้าจอ = รับ 0 ของแถวนั้น ไม่ใช่ปล่อยค้างแล้วรับซ้ำได้', () => {
        const d = db(afterSend(), pendingDoc());
        d.run(createConfirmReceiveMutator([pendingDoc()[0]], undefined, { actor: USER_NW, nowMs: T0 }));
        expect(d.txs.filter(t => t.status === 'PENDING' && !t.difKind)).toHaveLength(0);
        const blueRow = d.txs.find(t => t.id === 2)!;
        expect(blueRow).toMatchObject({ status: 'COMPLETED', qty: 0, originalQty: 5 });
        expect(d.txs.find(t => t.difKind === 'SHORT')).toMatchObject({ palletId: 'loscam_blue', qty: 5 });
        expect(d.stock.plk.loscam_blue).toBe(0);
        expect(d.stock.hub_nw.loscam_blue).toBe(15); // ไม่คืนต้นทาง
        // รับซ้ำไม่ได้
        expect(() => d.run(createConfirmReceiveMutator([pendingDoc()[1]], undefined, { actor: USER_NW, nowMs: T0 }))).toThrow(StockValidationError);
    });

    it('ผิดชนิด (ส่งแดง 10 ได้ฟ้า 10) : แดงขาด 10 + ฟ้าเกิน 10 รอตรวจสอบ ปลายทางได้ของจริง', () => {
        const d = db(afterSend(), [pendingDoc()[0]]);
        d.run(createConfirmReceiveMutator([{ ...pendingDoc()[0], palletId: 'loscam_blue' as PalletId }], undefined, { actor: USER_NW, nowMs: T0 }));
        expect(d.stock.plk.loscam_blue).toBe(10);
        expect(d.stock.plk.loscam_red).toBe(20);
        expect(d.txs.find(t => t.difKind === 'SHORT')).toMatchObject({ palletId: 'loscam_red', qty: 10, status: 'PENDING' });
        expect(d.txs.find(t => t.difKind === 'OVER')).toMatchObject({ palletId: 'loscam_blue', qty: 10, status: 'COMPLETED', source: 'DIFF_PENDING', dest: 'plk' });
    });

    it('เก็บชื่อผู้รับ', () => {
        const d = db(afterSend(), pendingDoc());
        d.run(createConfirmReceiveMutator(pendingDoc(), undefined, { actor: USER_NW, nowMs: T0 }));
        expect(d.txs.every(t => t.receivedBy === 'user_nw' && t.receivedByName === 'สมหญิง')).toBe(true);
    });

    it('ปิดเรื่องส่วนขาด : หาย / คืนต้นทาง / เจอที่ปลายทาง ให้ยอดถูก และผู้ใช้สาขาปิดไม่ได้', () => {
        const run = (res: 'LOST' | 'RETURN_SOURCE' | 'FOUND_DEST') => {
            const d = db(afterSend(), [pendingDoc()[0]]);
            d.run(createConfirmReceiveMutator([{ ...pendingDoc()[0], qty: 7 }], undefined, { actor: USER_NW, nowMs: T0 }));
            const dif = d.txs.find(t => t.difKind === 'SHORT')!;
            expect(() => d.run(createResolveDiffMutator(dif.id, res, USER_NW, 'ตรวจกับคนขับแล้ว', T0))).toThrow(/Admin/);
            d.run(createResolveDiffMutator(dif.id, res, ADMIN, 'ตรวจกับคนขับแล้ว', T0));
            return d;
        };
        expect(run('LOST').stock).toMatchObject({ hub_nw: { loscam_red: 90 }, plk: { loscam_red: 27 } });
        expect(run('RETURN_SOURCE').stock).toMatchObject({ hub_nw: { loscam_red: 93 }, plk: { loscam_red: 27 } });
        expect(run('FOUND_DEST').stock).toMatchObject({ hub_nw: { loscam_red: 90 }, plk: { loscam_red: 30 } });
    });

    it('ปิดเรื่องส่วนเกิน "หักต้นทาง" ต้องหักยอดต้นทางจริง', () => {
        const d = db(afterSend(), [pendingDoc()[0]]);
        d.run(createConfirmReceiveMutator([{ ...pendingDoc()[0], qty: 12 }], undefined, { actor: USER_NW, nowMs: T0 }));
        const over = d.txs.find(t => t.difKind === 'OVER')!;
        d.run(createResolveDiffMutator(over.id, 'FROM_SOURCE', ADMIN, 'ต้นทางส่งเกินจริง', T0));
        expect(d.stock.hub_nw.loscam_red).toBe(88);
        expect(d.stock.plk.loscam_red).toBe(32);
    });
});

// ---------------------------------------------------------------------------
describe('P1-5 ปรับยอดคิดจากยอดสด', () => {
    const adj = (expectedQty: number, newQty: number) => createAdjustMutator({
        branchId: 'hub_nw', palletId: 'loscam_red' as PalletId, newQty, expectedQty,
        tx: tx({ id: 99, docNo: newDocMarker('ADJ', '2026-12-02'), type: 'ADJUST', status: 'COMPLETED' }),
    });
    it('ยอดเปลี่ยนระหว่างกรอก → หยุด (เดิมเขียนทับ รายการที่เกิดระหว่างนั้นหายจากยอด)', () => {
        const d = db(makeStock());
        d.run(createMovementMutator([tx({ id: 5, docNo: 'X', status: 'PENDING', qty: 10 })])); // คนอื่นส่งออก 10
        expect(() => d.run(adj(100, 95))).toThrow(/เปลี่ยนจาก 100 เป็น 90/);
        expect(d.stock.hub_nw.loscam_red).toBe(90);
    });
    it('บันทึกเป็นส่วนต่าง + ยอดเดิม + เลขเอกสาร', () => {
        const d = db(makeStock());
        d.run(adj(100, 95));
        expect(d.stock.hub_nw.loscam_red).toBe(95);
        expect(d.txs[0]).toMatchObject({ qty: 5, previousQty: 100, source: 'hub_nw', dest: 'SYSTEM_ADJUSTMENT', docNo: 'ADJ-20261202-001' });
    });
});

// ---------------------------------------------------------------------------
describe('P1-7 ยกเลิกเอกสาร', () => {
    it('ต้องมีเหตุผล · เก็บผู้ยกเลิก', () => {
        const t = tx({ id: 1, createdBy: 'user_nw', createdAt: new Date(T0).toISOString() });
        const s = makeStock({ hub_nw: { loscam_red: 90 } });
        expect(() => createCancelMutator(1, { actor: USER_NW, reason: '', nowMs: T0 })(s, [t])).toThrow(/เหตุผล/);
        const r = createCancelMutator(1, { actor: USER_NW, reason: 'บันทึกผิดสาขา', nowMs: T0 })(s, [t]);
        expect(r.txs[0]).toMatchObject({ status: 'CANCELLED', cancelledBy: 'user_nw', cancelledByName: 'สมหญิง', cancelReason: 'บันทึกผิดสาขา' });
        expect(r.stock.hub_nw.loscam_red).toBe(100);
    });
    it('ผู้ใช้สาขายกเลิกใบของคนอื่น / ใบเมื่อวาน / ใบเก่าไม่มีผู้สร้าง ไม่ได้ — Admin ได้', () => {
        const s = makeStock({ hub_nw: { loscam_red: 90 } });
        const other = tx({ id: 1, createdBy: 'user_plk', createdAt: new Date(T0).toISOString() });
        const old = tx({ id: 1, createdBy: 'user_nw', createdAt: '2026-12-01T03:00:00Z' });
        const legacy = tx({ id: 1 });
        [other, old, legacy].forEach(row => {
            expect(() => createCancelMutator(1, { actor: USER_NW, reason: 'บันทึกผิดสาขา', nowMs: T0 })(s, [row])).toThrow(StockValidationError);
            expect(() => createCancelMutator(1, { actor: ADMIN, reason: 'บันทึกผิดสาขา', nowMs: T0 })(s, [row])).not.toThrow();
        });
    });
    it('เลขเอกสารซ้ำของใบอื่น ต้องไม่ถูกยกเลิกไปด้วย (ข้อมูลจริงมีเลขซ้ำ 11 เลข)', () => {
        const mine = tx({ id: 1, date: '2026-12-02T03:00:00.000Z' });
        const theirs = tx({ id: 2, date: '2026-12-02T05:00:00.000Z', source: 'cm', dest: 'hub_nw' });
        const s = makeStock({ hub_nw: { loscam_red: 90 }, cm: { loscam_red: 0 } });
        const r = createCancelMutator(1)(s, [mine, theirs]);
        expect(r.txs.find(t => t.id === 2)!.status).toBe('PENDING');
    });
    it('มีส่วนต่างรอตรวจสอบแล้ว ยกเลิกใบไม่ได้', () => {
        const d = db(makeStock({ hub_nw: { loscam_red: 90 } }), [tx({ id: 1 })]);
        d.run(createConfirmReceiveMutator([tx({ id: 1, qty: 8 })], undefined, { actor: USER_NW, nowMs: T0 }));
        expect(() => d.run(createCancelMutator(1, { actor: ADMIN, reason: 'ทดสอบยกเลิก', nowMs: T0 }))).toThrow(/รอตรวจสอบ/);
    });
});

// ---------------------------------------------------------------------------
describe('P1-8 ใบคืนซีโน่อัตโนมัติรุ่นเก่า (สร้างก่อน 10 ธ.ค. 69) ยังยกเลิกคู่กันได้', () => {
    const sinoIn = (qty: number, id = 1): Transaction[] => {
        const marker = newDocMarker('EXT-IN', '2026-12-02');
        return [
            tx({ id, docNo: marker, type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'hub_nw', qty }),
            tx({ id: id + 1, docNo: newDocMarker('EXT-IN', '2026-12-02', '-AUTO'), autoOf: marker, type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty }),
        ];
    };
    it('NW มีของ 0 ก็ยังรับซีโน่ได้ (ใบคืนใช้ของที่เพิ่งรับในใบเดียวกัน) · ยอด NW ไม่เปลี่ยน', () => {
        const d = db(makeStock({ hub_nw: { loscam_red: 0 } }));
        d.run(createMovementMutator(sinoIn(18)));
        expect(d.stock.hub_nw.loscam_red).toBe(0);
        expect(d.txs.map(t => t.docNo)).toEqual(['EXT-IN-20261202-001', 'EXT-IN-20261202-001-AUTO']);
        expect(d.txs[1].autoOf).toBe('EXT-IN-20261202-001');
    });
    it('ยกเลิกใบรับ → ใบคืนอัตโนมัติถูกยกเลิกพร้อมกัน · ยกเลิกใบคืนอย่างเดียวไม่ได้', () => {
        const d = db(makeStock({ hub_nw: { loscam_red: 0 } }));
        d.run(createMovementMutator(sinoIn(18)));
        const auto = d.txs[1];
        expect(() => d.run(createCancelMutator(auto.id))).toThrow(/ใบต้นทาง/);
        d.run(createCancelMutator(d.txs[0].id));
        expect(d.txs.every(t => t.status === 'CANCELLED')).toBe(true);
        expect(d.stock.hub_nw.loscam_red).toBe(0);
    });
    it('ใบเก่า (บันทึกคนละครั้ง เวลาไม่ตรง) ก็ยกเลิกคู่กันได้', () => {
        const inn = tx({ id: 1, docNo: 'INT-20260130-001', type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'hub_nw', qty: 18, date: '2026-01-30T03:28:39.000Z' });
        const auto = tx({ id: 2, docNo: 'INT-20260130-001-AUTO', type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty: 18, date: '2026-01-30T03:28:39.148Z' });
        const r = createCancelMutator(1)(makeStock({ hub_nw: { loscam_red: 5 } }), [inn, auto]);
        expect(r.txs.every(t => t.status === 'CANCELLED')).toBe(true);
        expect(r.stock.hub_nw.loscam_red).toBe(5);
    });
});

describe('ซีโน่รับเข้า NW ไม่สร้างใบคืนอัตโนมัติแล้ว (คุณเท็นเลือก 10 ธ.ค. 69)', () => {
    it('หน้าบันทึกรับ-ส่ง (StockContext) ไม่สร้างแถว -AUTO / autoOf อีก', () => {
        const src = readFileSync(resolve(__dirname, '../contexts/StockContext.tsx'), 'utf8');
        expect(src).not.toMatch(/'-AUTO'|autoOf:/);
    });
    it('รับซีโน่ที่ NW 18 ตัว → สต็อก NW +18 · ยอดค้างซีโน่ -18 (ติดลบ = ยืมอยู่) · คืนจริง 10 → ค้างเหลือ -8', () => {
        const d = db(makeStock({ hub_nw: { loscam_red: 0 } }));
        d.run(createMovementMutator([tx({ id: 1, docNo: newDocMarker('EXT-IN', '2026-12-10'), type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'hub_nw', qty: 18 })]));
        expect(d.stock.hub_nw.loscam_red).toBe(18);
        expect(calculatePartnerBalance(d.txs, 'sino', 'loscam_red' as PalletId)).toBe(-18);
        d.run(createMovementMutator([tx({ id: 2, docNo: newDocMarker('EXT-OUT', '2026-12-10'), type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty: 10 })]));
        expect(d.stock.hub_nw.loscam_red).toBe(8);
        expect(calculatePartnerBalance(d.txs, 'sino', 'loscam_red' as PalletId)).toBe(-8);
    });
});

// ---------------------------------------------------------------------------
describe('P0-4 ทะเบียนกติกาเดียว (ตามที่คุณเท็นตัดสิน 28 ต.ค. 69)', () => {
    it('คืนซีโน่ได้ที่ NW · CM · KPP · PLK · MS เท่านั้น (สาย 3 / EKP ไม่ได้)', () => {
        ['hub_nw', 'cm', 'kpp', 'plk', 'ms'].forEach(b => expect(isPartnerAllowedAtBranch('sino', b, 'OUT')).toBe(true));
        ['sai3', 'ekp', 'maintenance_stock'].forEach(b => expect(isPartnerAllowedAtBranch('sino', b, 'OUT')).toBe(false));
    });
    it('พาเลทใช้ภายใน รับ / ส่งกับคู่ค้าไม่ได้ · นีโอคอร์ปอเรทคืนไม่ได้ · Loscam วังน้อยคืนที่ NW เท่านั้น', () => {
        expect(checkMovement({ source: 'hub_nw', dest: 'sino', palletIds: ['general' as PalletId] })).toMatch(/ภายใน/);
        expect(checkMovement({ source: 'hub_nw', dest: 'neo_corp', palletIds: ['loscam_red' as PalletId] })).toBeTruthy();
        expect(checkMovement({ source: 'plk', dest: 'loscam_wangnoi', palletIds: ['loscam_red' as PalletId] })).toBeTruthy();
        expect(checkMovement({ source: 'hub_nw', dest: 'loscam_wangnoi', palletIds: ['loscam_red' as PalletId] })).toBeNull();
        expect(checkMovement({ source: 'hub_nw', dest: 'plk', palletIds: ['general' as PalletId] })).toBeNull();
    });
});

// ---------------------------------------------------------------------------
describe('P1-10 ซ่อมเสร็จส่งกลับสาขาที่เลือก', () => {
    it('สร้างใบโอนรอรับไปสาขาปลายทางในคำสั่งเดียว (เดิมช่องสาขาปลายทางถูกทิ้ง)', () => {
        const d = db(makeStock({ maintenance_stock: { loscam_red: 12, general: 0 } }));
        const result: MutationResult = {};
        d.run(createMaintenanceMutator({
            branchId: 'maintenance_stock', items: [{ palletId: 'loscam_red' as PalletId, qty: 12 }], fixedQty: 10,
            targetPalletId: 'loscam_red' as PalletId, scrappedQty: 2,
            auditTx: tx({ id: 7, docNo: newDocMarker('MNT', '2026-12-02'), type: 'MAINTENANCE', status: 'COMPLETED', source: 'maintenance_stock', dest: 'maintenance_stock', scrapAllocations: [{ palletId: 'loscam_red' as PalletId, qty: 2 }], maintenanceItems: [{ palletId: 'loscam_red' as PalletId, qty: 12 }] }),
            transfer: { dest: 'hub_nw', tx: tx({ id: 8, docNo: newDocMarker('INT', '2026-12-02') }) },
            result,
        }));
        expect(d.stock.maintenance_stock.loscam_red).toBe(0);
        expect(d.stock.scrap_stock.loscam_red).toBe(2);
        const tr = d.txs.find(t => t.type === 'OUT')!;
        expect(tr).toMatchObject({ source: 'maintenance_stock', dest: 'hub_nw', qty: 10, status: 'PENDING', docNo: 'INT-20261202-001' });
        expect(result.docNo).toBe('MNT-20261202-001');
    });
});

// ---------------------------------------------------------------------------
describe('P0-2 ตรวจยอดกับประวัติ (จุดตัด + รายการหลังจากนั้น)', () => {
    it('ทุกการบันทึกผ่านคำสั่งปกติ → ยอดที่เก็บ = ยอดคำนวณ ทุกช่อง', () => {
        const start = makeStock({ hub_nw: { loscam_red: 90, loscam_blue: 20 }, plk: { loscam_red: 20 } });
        const pendingAtCut = tx({ id: 1, qty: 10 }); // ส่งไว้ก่อนจุดตัด ยังไม่รับ
        const d = db(start, [pendingAtCut]);
        const cp = makeCheckpoint(d.stock, d.txs, '2026-12-02T00:00:00Z');

        // หลังจุดตัด : รับไม่ครบ + ปิดเรื่องคืนต้นทาง + ซีโน่ + ปรับยอด + ยกเลิก
        d.run(createConfirmReceiveMutator([tx({ id: 1, qty: 6 })], undefined, { actor: USER_NW, nowMs: T0 }));
        const dif = d.txs.find(t => t.difKind === 'SHORT')!;
        d.run(createResolveDiffMutator(dif.id, 'RETURN_SOURCE', ADMIN, 'ของยังอยู่ NW', T0));
        d.run(createMovementMutator([
            tx({ id: 20, docNo: newDocMarker('EXT-IN', '2026-12-02'), type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'hub_nw', qty: 5 }),
        ]));
        d.run(createAdjustMutator({ branchId: 'plk', palletId: 'loscam_red' as PalletId, newQty: 30, expectedQty: 26,
            tx: tx({ id: 30, docNo: newDocMarker('ADJ', '2026-12-02'), type: 'ADJUST', status: 'COMPLETED' }) }));
        d.run(createCancelMutator(d.txs.find(t => t.source === 'sino')!.id));

        expect(diffStock(d.stock, replayStock(cp, d.txs))).toEqual([]);
    });
    it('เครื่องที่นาฬิกาช้า (id ต่ำกว่าจุดตัด) ยังถูกนับ : id ถูกยกให้สูงกว่าของเดิม', () => {
        const d = db(makeStock(), [tx({ id: 5000, status: 'COMPLETED', qty: 1 })]);
        const cp = makeCheckpoint(d.stock, d.txs, 'x');
        d.run(createMovementMutator([tx({ id: 10, docNo: newDocMarker('INT', '2026-12-02'), qty: 4 })])); // นาฬิกาช้า
        expect(d.txs[1].id).toBeGreaterThan(5000);
        expect(diffStock(d.stock, replayStock(cp, d.txs))).toEqual([]);
    });
    it('แถวรอตรวจสอบใช้เลข -DIF ร่วมกัน ไม่ถูกนับเป็นเลขซ้ำ', () => {
        const d = db(makeStock({ hub_nw: { loscam_red: 90 } }), [tx({ id: 1 })]);
        d.run(createConfirmReceiveMutator([{ ...tx({ id: 1 }), palletId: 'loscam_blue' as PalletId }], undefined, { actor: USER_NW, nowMs: T0 }));
        expect(d.txs.filter(t => t.docNo.endsWith('-DIF'))).toHaveLength(2);
        expect(findDuplicateDocNos(d.txs)).toEqual([]);
    });
    it('งานซ่อมกดซ้ำด้วยรหัสเดิม ไม่บันทึกซ้ำ', () => {
        const d = db(makeStock({ maintenance_stock: { loscam_red: 24, general: 0 } }));
        const run = () => d.run(createMaintenanceMutator({
            branchId: 'maintenance_stock', items: [{ palletId: 'loscam_red' as PalletId, qty: 12 }], fixedQty: 12,
            targetPalletId: 'loscam_red' as PalletId, scrappedQty: 0, clientKey: 'ck-m1',
            auditTx: tx({ id: 7, docNo: newDocMarker('MNT', '2026-12-02'), type: 'MAINTENANCE', status: 'COMPLETED', source: 'maintenance_stock', dest: 'maintenance_stock', maintenanceItems: [{ palletId: 'loscam_red' as PalletId, qty: 12 }] }),
            transfer: { dest: 'hub_nw', tx: tx({ id: 8, docNo: newDocMarker('INT', '2026-12-02') }) },
        }));
        run(); run();
        expect(d.txs).toHaveLength(2);
        expect(d.stock.maintenance_stock.loscam_red).toBe(12);
    });
    it('ยอดถูกเขียนทับโดยไม่มีรายการ → จับได้', () => {
        const d = db(makeStock(), []);
        const cp = makeCheckpoint(d.stock, d.txs, '2026-12-02T00:00:00Z');
        const tampered = { ...d.stock, plk: { ...d.stock.plk, loscam_red: 0 } } as Stock;
        expect(diffStock(tampered, replayStock(cp, d.txs))).toEqual([
            { branchId: 'plk', palletId: 'loscam_red', stored: 0, expected: 20, diff: -20 },
        ]);
    });
    it('ใบที่ยกเลิกหลังจุดตัด (ก่อนนั้นรับแล้ว) ถอนผลเดิมออกถูก', () => {
        const done = tx({ id: 1, status: 'COMPLETED', qty: 10 });
        const s = makeStock({ hub_nw: { loscam_red: 90 }, plk: { loscam_red: 30 } });
        const d = db(s, [done]);
        const cp = makeCheckpoint(d.stock, d.txs, 'x');
        d.run(createCancelMutator(1));
        expect(diffStock(d.stock, replayStock(cp, d.txs))).toEqual([]);
    });
    it('หาเลขเอกสารซ้ำของคนละใบ', () => {
        const a = tx({ id: 1, docNo: 'INT-1' }), b = tx({ id: 2, docNo: 'INT-1', source: 'cm', date: '2026-12-02T09:00:00Z' });
        expect(findDuplicateDocNos([a, b])).toEqual(['INT-1']);
        expect(findDuplicateDocNos([a, tx({ id: 3, docNo: 'INT-1', palletId: 'general' as PalletId })])).toEqual([]);
    });
});

describe('รีวิว Codex รอบ 1', () => {
    it('ปรับยอดคู่ค้า : มีรายการเข้ามาระหว่างกรอก → หยุด · ตรงกัน → บันทึกส่วนต่างจากยอดสด', () => {
        const inn = tx({ id: 1, type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'cm', qty: 10 });
        const base = tx({ id: 9, docNo: newDocMarker('ADJ', '2026-12-02'), type: 'ADJUST', status: 'COMPLETED' });
        const d = db(makeStock(), [inn]);
        const live = calculatePartnerBalance(d.txs, 'sino', 'loscam_red' as PalletId);
        expect(() => d.run(createPartnerAdjustMutator({ partnerId: 'sino', palletId: 'loscam_red' as PalletId, newQty: 0, expectedQty: live + 5, tx: base }))).toThrow(/เปลี่ยนจาก/);
        d.run(createPartnerAdjustMutator({ partnerId: 'sino', palletId: 'loscam_red' as PalletId, newQty: live + 3, expectedQty: live, tx: base }));
        expect(calculatePartnerBalance(d.txs, 'sino', 'loscam_red' as PalletId)).toBe(live + 3);
    });
});

// ---------------------------------------------------------------------------
describe('code-review รอบ 2', () => {
    it('ใบคืนอัตโนมัติรุ่นเก่า : จับคู่เฉพาะที่สร้างใกล้กัน (เลขซ้ำของอีกใบไม่โดนยกเลิกด้วย)', () => {
        const inn = tx({ id: 1, docNo: 'INT-20260130-001', type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'hub_nw', qty: 18, date: '2026-01-30T03:28:39.000Z' });
        const mine = tx({ id: 2, docNo: 'INT-20260130-001-AUTO', type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty: 18, date: '2026-01-30T03:30:00.000Z' });
        // ใบอื่นที่เลขซ้ำ (ข้อมูลจริงมีเลขซ้ำ 11 เลข) สร้างอีกวัน
        const other = tx({ id: 3, docNo: 'INT-20260130-001-AUTO', type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty: 7, date: '2026-02-03T08:00:00.000Z' });
        const r = createCancelMutator(1, { actor: ADMIN, reason: 'บันทึกซ้ำ', nowMs: T0 })(makeStock({ hub_nw: { loscam_red: 5 } }), [inn, mine, other]);
        expect(r.txs.find(t => t.id === 2)!.status).toBe('CANCELLED');
        expect(r.txs.find(t => t.id === 3)!.status).toBe('COMPLETED');
        expect(r.stock.hub_nw.loscam_red).toBe(5); // -18 (ยกเลิกรับ) +18 (ยกเลิกคืน) ; เดิมยกเลิกใบอื่นด้วย = 12
    });
    it('ใบคืนอัตโนมัติรุ่นเก่ามี 2 ชุดในช่วงเวลาเดียวกัน → ไม่เดา ส่ง Admin', () => {
        const inn = tx({ id: 1, docNo: 'INT-20260130-001', type: 'IN', status: 'COMPLETED', source: 'sino', dest: 'hub_nw', qty: 18, date: '2026-01-30T03:28:39.000Z' });
        const a = tx({ id: 2, docNo: 'INT-20260130-001-AUTO', type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty: 18, date: '2026-01-30T03:29:00.000Z' });
        const b = tx({ id: 3, docNo: 'INT-20260130-001-AUTO', type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino', qty: 18, date: '2026-01-30T03:33:00.000Z' });
        expect(() => createCancelMutator(1, { actor: ADMIN, reason: 'บันทึกซ้ำ', nowMs: T0 })(makeStock(), [inn, a, b])).toThrow(/มากกว่า 1 ชุด/);
    });
    it('ยกเลิกซ้ำด้วยรหัสการกดเดิม (เน็ตหลุดแล้วลองใหม่) → ไม่ error ไม่ทำซ้ำ', () => {
        const d = db(makeStock(), [tx({ id: 1, status: 'PENDING', createdBy: 'user_nw' })]);
        const m = createCancelMutator(1, { actor: USER_NW, reason: 'บันทึกผิดสาขา', nowMs: T0, clientKey: 'k-cancel' });
        d.run(m);
        const after = d.stock.hub_nw.loscam_red;
        expect(() => d.run(m)).not.toThrow();
        expect(d.stock.hub_nw.loscam_red).toBe(after);
    });
    it('ยืนยันรับซ้ำด้วยรหัสการกดเดิม → ไม่ error ไม่บวกซ้ำ', () => {
        const d = db(makeStock(), [tx({ id: 1, status: 'PENDING' })]);
        const m = createConfirmReceiveMutator([tx({ id: 1, qty: 10 })], undefined, { actor: USER_NW, nowMs: T0, clientKey: 'k-recv' });
        d.run(m);
        const plk = d.stock.plk.loscam_red, n = d.txs.length;
        expect(() => d.run(m)).not.toThrow();
        expect(d.stock.plk.loscam_red).toBe(plk);
        expect(d.txs.length).toBe(n);
    });
    it('ปรับยอดซ้ำด้วยรหัสการกดเดิม → ไม่ขึ้นว่ายอดเปลี่ยนระหว่างกรอก และไม่บันทึกซ้ำ', () => {
        const d = db(makeStock());
        const m = createAdjustMutator({
            branchId: 'hub_nw', palletId: 'loscam_red' as PalletId, newQty: 95, expectedQty: 100,
            tx: tx({ id: 99, docNo: newDocMarker('ADJ', '2026-12-02'), type: 'ADJUST', status: 'COMPLETED', clientKey: 'k-adj' }),
        });
        d.run(m);
        expect(() => d.run(m)).not.toThrow();
        expect(d.stock.hub_nw.loscam_red).toBe(95);
        expect(d.txs.filter(t => t.type === 'ADJUST').length).toBe(1);
    });
    it('ปรับยอดคู่ค้าซ้ำด้วยรหัสการกดเดิม → บันทึกครั้งเดียว', () => {
        const d = db(makeStock());
        const live = calculatePartnerBalance(d.txs, 'sino', 'loscam_red' as PalletId);
        const m = createPartnerAdjustMutator({ partnerId: 'sino', palletId: 'loscam_red' as PalletId, newQty: live + 3, expectedQty: live,
            tx: tx({ id: 98, docNo: newDocMarker('ADJ', '2026-12-02'), type: 'ADJUST', status: 'COMPLETED', clientKey: 'k-padj' }) });
        d.run(m);
        expect(() => d.run(m)).not.toThrow();
        expect(calculatePartnerBalance(d.txs, 'sino', 'loscam_red' as PalletId)).toBe(live + 3);
    });
});

// ---------------------------------------------------------------------------
describe('สาขาเชียงราย (cri) · เพิ่ม 2 ธ.ค. 69', () => {
    it('ส่ง NW → เชียงราย (ฐานยังไม่มีช่องยอด cri) → รับครบ → ยอดถูก + ตรวจยอดย้อนหลังตรง', () => {
        const start = makeStock(); // ไม่มี cri เหมือนฐานจริงวันนี้
        const cp = makeCheckpoint(start, [], '2026-12-02T00:00:00.000Z');
        const d = db(start);
        d.run(createMovementMutator([tx({ id: 10, docNo: 'INT-20261202-050', source: 'hub_nw', dest: 'cri', qty: 7, status: 'PENDING' })]));
        expect(d.stock.hub_nw.loscam_red).toBe(93);
        d.run(createConfirmReceiveMutator([d.txs.find(t => t.dest === 'cri')!], undefined, { actor: USER_NW, nowMs: T0 }));
        expect((d.stock as any).cri.loscam_red).toBe(7);
        expect(diffStock(d.stock, replayStock(cp, d.txs))).toEqual([]);
    });
    it('กติกา : เชียงรายไม่ได้สิทธิ์คืนซีโน่แทน EKP · รับซีโน่ได้ (รับเข้าได้ทุกสาขา) · ส่งระหว่างสาขาได้', () => {
        expect(checkMovement({ source: 'cri', dest: 'sino', palletIds: ['loscam_red' as PalletId] })).not.toBeNull();
        expect(checkMovement({ source: 'sino', dest: 'cri', palletIds: ['loscam_red' as PalletId] })).toBeNull();
        expect(checkMovement({ source: 'cri', dest: 'hub_nw', palletIds: ['loscam_red' as PalletId] })).toBeNull();
    });
    it('ปรับยอดตั้งต้นที่เชียงราย (วันนับจริง) ทั้งที่ฐานยังไม่มีช่องยอด → ยอดขึ้นจริง ไม่หายเงียบ', () => {
        const d = db(makeStock());
        d.run(createAdjustMutator({ branchId: 'cri', palletId: 'loscam_red' as PalletId, newQty: 40, expectedQty: 0,
            tx: tx({ id: 77, docNo: newDocMarker('ADJ', '2026-12-02'), type: 'ADJUST', status: 'COMPLETED' }) }));
        expect((d.stock as any).cri.loscam_red).toBe(40);
        expect(d.txs[0]).toMatchObject({ qty: 40, previousQty: 0, dest: 'cri' });
    });
    it('บัตรผ่าน user_cri (USER สาขา cri) ถูกรับรู้ · ชื่อแสดงเป็นไทย', () => {
        const u = AUTHORIZED_USERS.find(x => x.username === 'user_cri')!;
        expect(parseClaims(claimsForAccount(u) as any)).toEqual({ role: 'USER', branchId: 'cri' });
        expect(placeName('cri')).toBe('สาขาเชียงราย');
        expect(placeShort('cri')).toBe('เชียงราย');
    });
});
