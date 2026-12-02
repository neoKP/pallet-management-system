/**
 * กติกากลางของ "สมุดบัญชีพาเลท" — ใช้ร่วมกันทั้งหน้าเว็บ เซิร์ฟเวอร์ (ตรวจยอดทุกคืน) และเทสต์
 *
 *   1. วันที่ตามเวลาไทย (UTC+7) — เดิมตัดวันด้วยเวลาสากล ทำให้รายการ 00:00–06:59 น. ลงวันก่อนหน้า
 *   2. เลขเอกสารออกจาก "ข้อมูลสด" ภายในคำสั่งบันทึกเดียวกัน — เดิมนับจากหน้าจอ สองคนกดพร้อมกันได้เลขซ้ำ
 *   3. คำนวณยอดคงเหลือย้อนจากประวัติ (ยอดตั้งต้น ณ จุดตัด + รายการหลังจากนั้น) เพื่อตรวจว่ายอดที่เก็บไว้ถูกหรือไม่
 *
 * ไฟล์นี้ต้องเป็นฟังก์ชันล้วน ไม่แตะ Firebase / React เพื่อให้ทดสอบได้และใช้บนเซิร์ฟเวอร์ได้
 */
import { BRANCHES } from '../constants';
import { Stock, Transaction, PalletId, BranchId } from '../types';

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

/** วันที่ตามเวลาไทย รูปแบบ YYYY-MM-DD */
export const bangkokDate = (d: Date | number = new Date()): string => {
    const t = typeof d === 'number' ? d : d.getTime();
    return new Date(t + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
};

/** จำนวนวันระหว่างวันที่สองค่า (YYYY-MM-DD) b - a */
export const daysBetween = (a: string, b: string): number =>
    Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** ลงวันที่ย้อนหลังได้กี่วันตามบทบาท (แนวเดียวกับ TMS : Admin 7 วัน · ผู้ใช้สาขาเฉพาะวันนี้) */
export const BACKDATE_LIMIT_DAYS = { ADMIN: 7, USER: 0 } as const;

/**
 * ตรวจวันที่เอกสารที่ผู้ใช้เลือก
 * @returns ข้อความผิดพลาดภาษาไทย หรือ null เมื่อถูกต้อง
 */
export const validateDocDate = (docDate: string, role: string | undefined, now: Date = new Date()): string | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(docDate || '')) return 'กรุณาเลือกวันที่เอกสาร';
    // วันที่ต้องมีจริงในปฏิทิน (เช่น 2026-02-31 ใช้ไม่ได้ — Date จะเลื่อนไป 3 มี.ค. เอง)
    const parsed = new Date(`${docDate}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== docDate) return 'วันที่ไม่ถูกต้อง';
    const today = bangkokDate(now);
    const back = daysBetween(docDate, today);
    if (back < 0) return 'วันที่เอกสารต้องไม่เกินวันนี้';
    const limit = role === 'ADMIN' ? BACKDATE_LIMIT_DAYS.ADMIN : BACKDATE_LIMIT_DAYS.USER;
    if (back > limit) {
        return limit === 0
            ? 'ผู้ใช้สาขาลงวันที่ได้เฉพาะวันนี้ (ย้อนหลังต้องให้ Admin บันทึก)'
            : `ลงวันที่ย้อนหลังได้ไม่เกิน ${limit} วัน`;
    }
    return null;
};

/**
 * ค่าเวลาที่เก็บในช่อง date ของรายการ
 * - เอกสารวันนี้ = เวลาจริงตอนบันทึก
 * - เอกสารย้อนหลัง = เที่ยงวันของวันนั้นตามเวลาไทย (ให้รายงานรายวัน / รายเดือนลงวันถูก)
 */
export const docDateToTimestamp = (docDate: string, now: Date = new Date()): string =>
    docDate === bangkokDate(now) ? now.toISOString() : new Date(`${docDate}T12:00:00+07:00`).toISOString();

// ---------------------------------------------------------------------------
// เลขเอกสาร
// ---------------------------------------------------------------------------

/** เครื่องหมาย "ขอเลขใหม่" — ใส่ไว้ในช่อง docNo แล้วให้ allocateDocNos แทนที่ภายในคำสั่งบันทึก */
export const NEW_DOC_PREFIX = '@NEW:';

/** สร้างเครื่องหมายขอเลข เช่น newDocMarker('INT', '2026-12-02') → '@NEW:INT:20261202' (suffix เช่น '-AUTO' ต่อท้ายเลขจริง) */
export const newDocMarker = (prefix: string, docDate: string, suffix = ''): string =>
    `${NEW_DOC_PREFIX}${prefix}:${docDate.replace(/-/g, '')}${suffix ? '|' + suffix : ''}`;

export const isNewDocMarker = (docNo: string | undefined): boolean => !!docNo && docNo.startsWith(NEW_DOC_PREFIX);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** เลขลำดับถัดไปของ prefix + วันที่ จากรายการที่มีอยู่ (หาค่าสูงสุด ไม่ใช่นับจำนวน · เลขเกิน 999 ได้) */
export const nextRunning = (prefix: string, datePart: string, existing: Transaction[]): number => {
    const re = new RegExp(`^${escapeRe(prefix)}-${datePart}-(\\d+)`);
    let max = 0;
    existing.forEach(t => {
        const m = t && typeof t.docNo === 'string' ? re.exec(t.docNo) : null;
        if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return max + 1;
};

/**
 * แทนที่เครื่องหมายขอเลขด้วยเลขจริง โดยดูจากรายการสด (เรียกภายใน runTransaction เท่านั้น)
 * รายการที่ใช้เครื่องหมายเดียวกันได้เลขเดียวกัน · suffix ('-AUTO', '-DIF') ต่อท้ายเลขของเอกสารหลัก
 * @returns รายการที่ได้เลขแล้ว + map เครื่องหมาย → เลขจริง
 */
export const allocateDocNos = (
    txs: Transaction[],
    existing: Transaction[]
): { txs: Transaction[]; assigned: Record<string, string> } => {
    const assigned: Record<string, string> = {};
    const used: Transaction[] = [...existing];
    const baseOf = (marker: string) => marker.split('|')[0];
    const out = txs.map(tx => {
        if (!isNewDocMarker(tx.docNo)) return tx;
        const marker = tx.docNo;
        const base = baseOf(marker);
        if (!assigned[base]) {
            const [prefix, datePart] = base.slice(NEW_DOC_PREFIX.length).split(':');
            const running = nextRunning(prefix, datePart, used);
            assigned[base] = `${prefix}-${datePart}-${String(running).padStart(3, '0')}`;
            used.push({ docNo: assigned[base] } as Transaction);
        }
        const suffix = marker.includes('|') ? marker.split('|')[1] : '';
        const docNo = assigned[base] + suffix;
        assigned[marker] = docNo;
        return { ...tx, docNo };
    });
    return { txs: out, assigned };
};

// ---------------------------------------------------------------------------
// คำนวณยอดย้อนจากประวัติ (ตรวจยอดทุกคืน)
// ---------------------------------------------------------------------------

const BRANCH_IDS = new Set<string>(BRANCHES.map(b => b.id));
export const isBranchId = (id: string): boolean => BRANCH_IDS.has(id);

type Delta = { branchId: string; palletId: PalletId; delta: number };

/**
 * ผลต่อยอดสาขาของรายการหนึ่ง ตามกติกาเดียวกับโค้ดบันทึก (utils/stockMutation.ts)
 *   - ต้นทาง (ถ้าเป็นสาขา) ถูกหักตั้งแต่สร้างรายการ ทั้งสถานะรอรับและรับแล้ว
 *   - ปลายทาง (ถ้าเป็นสาขา) ได้ของเมื่อสถานะ "รับแล้ว"
 *   - ยกเลิก = ไม่มีผล
 *   - งานซ่อม : หักของเข้าซ่อม บวกของที่ซ่อมเสร็จ ของเสียเข้าคลังซาก
 */
export const txEffect = (t: Pick<Transaction, 'type' | 'status' | 'source' | 'dest' | 'palletId' | 'qty' | 'maintenanceItems' | 'scrapAllocations'>): Delta[] => {
    if (!t || t.status === 'CANCELLED') return [];
    const out: Delta[] = [];
    const qty = Number(t.qty) || 0;
    if (t.type === 'MAINTENANCE') {
        if (!t.maintenanceItems) return []; // เอกสารรุ่นเก่า : ไม่รู้รายละเอียด (นับเป็น "ไม่ทราบ" ในรายงาน)
        t.maintenanceItems.forEach(i => out.push({ branchId: t.source, palletId: i.palletId, delta: -i.qty }));
        if (qty > 0) out.push({ branchId: t.source, palletId: t.palletId, delta: qty });
        (t.scrapAllocations || []).forEach(s => out.push({ branchId: 'scrap_stock', palletId: s.palletId, delta: s.qty }));
        return out.filter(d => isBranchId(d.branchId));
    }
    if (isBranchId(t.source)) out.push({ branchId: t.source, palletId: t.palletId, delta: -qty });
    if (t.status === 'COMPLETED' && isBranchId(t.dest)) out.push({ branchId: t.dest, palletId: t.palletId, delta: qty });
    return out;
};

/** ภาพรายการ ณ จุดตัด (เก็บเฉพาะที่ยังเปลี่ยนได้ : รอรับ) */
export type TxSnapshot = Pick<Transaction, 'id' | 'type' | 'status' | 'source' | 'dest' | 'palletId' | 'qty' | 'maintenanceItems' | 'scrapAllocations'>;

/**
 * จุดตัดยอด : ยอดสาขาที่ยอมรับ ณ เวลาหนึ่ง + สิ่งที่ต้องจำเพื่อคำนวณต่อได้ถูก
 *   cutoffId   = id สูงสุดของรายการ ณ จุดตัด (รายการหลังจากนั้นคิดเต็มผล)
 *   pending    = รายการรอรับ ณ จุดตัด (สถานะยังเปลี่ยนได้)
 *   cancelled  = id ที่ยกเลิกแล้ว ณ จุดตัด (ยกเลิกหลังจุดตัด = ต้องถอนผลเดิมออก)
 */
export interface LedgerCheckpoint {
    at: string;
    cutoffId: number;
    stock: Stock;
    pending: Record<string, TxSnapshot>;
    cancelled: number[];
    note?: string;
}

const snap = (t: Transaction): TxSnapshot => {
    const s: TxSnapshot = { id: t.id, type: t.type, status: t.status, source: t.source, dest: t.dest, palletId: t.palletId, qty: t.qty };
    if (t.maintenanceItems) s.maintenanceItems = t.maintenanceItems;
    if (t.scrapAllocations) s.scrapAllocations = t.scrapAllocations;
    return s;
};

/** สร้างจุดตัดจากยอดที่เก็บไว้ ณ ขณะนี้ */
export const makeCheckpoint = (stock: Stock, txs: Transaction[], at: string, note?: string): LedgerCheckpoint => {
    let cutoffId = 0;
    const pending: Record<string, TxSnapshot> = {};
    const cancelled: number[] = [];
    txs.forEach(t => {
        if (!t || typeof t.id !== 'number') return;
        cutoffId = Math.max(cutoffId, t.id);
        if (t.status === 'PENDING') pending[String(t.id)] = snap(t);
        if (t.status === 'CANCELLED') cancelled.push(t.id);
    });
    const cp: LedgerCheckpoint = { at, cutoffId, stock: JSON.parse(JSON.stringify(stock || {})), pending, cancelled };
    if (note) cp.note = note;
    return cp;
};

const addTo = (stock: Stock, d: Delta, sign = 1) => {
    const b = (stock[d.branchId as BranchId] = stock[d.branchId as BranchId] || ({} as Record<PalletId, number>));
    b[d.palletId] = (b[d.palletId] || 0) + sign * d.delta;
};

/**
 * คำนวณยอดสาขาจากจุดตัด + ประวัติ
 *   รายการหลังจุดตัด → คิดผลเต็ม
 *   รายการก่อนจุดตัดที่ "รอรับ" ตอนนั้น → คิดเฉพาะส่วนที่เปลี่ยน (ผลตอนนี้ − ผลตอนจุดตัด)
 *   รายการก่อนจุดตัดที่ยกเลิกทีหลัง → ถอนผลเดิมออก
 */
export const replayStock = (cp: LedgerCheckpoint, txs: Transaction[]): Stock => {
    const stock = JSON.parse(JSON.stringify(cp.stock || {})) as Stock;
    const wasCancelled = new Set(cp.cancelled || []);
    txs.forEach(t => {
        if (!t || typeof t.id !== 'number') return;
        if (t.id > cp.cutoffId) {
            txEffect(t).forEach(d => addTo(stock, d));
            return;
        }
        const before = cp.pending?.[String(t.id)];
        if (before) {
            txEffect(before).forEach(d => addTo(stock, d, -1));
            txEffect(t).forEach(d => addTo(stock, d));
            return;
        }
        if (t.status === 'CANCELLED' && !wasCancelled.has(t.id)) {
            // ก่อนจุดตัดเป็นรายการที่มีผลแล้ว (ส่วนใหญ่ = รับแล้ว) แล้วถูกยกเลิกทีหลัง
            txEffect({ ...t, status: 'COMPLETED' }).forEach(d => addTo(stock, d, -1));
        }
    });
    return stock;
};

export interface StockDiff { branchId: string; palletId: PalletId; stored: number; expected: number; diff: number }

/** เทียบยอดที่เก็บกับยอดคำนวณ คืนเฉพาะช่องที่ไม่ตรง */
export const diffStock = (stored: Stock, expected: Stock): StockDiff[] => {
    const out: StockDiff[] = [];
    const branches = new Set([...Object.keys(stored || {}), ...Object.keys(expected || {})]);
    branches.forEach(b => {
        const pallets = new Set([...Object.keys((stored as any)?.[b] || {}), ...Object.keys((expected as any)?.[b] || {})]);
        pallets.forEach(p => {
            const s = Number((stored as any)?.[b]?.[p]) || 0;
            const e = Number((expected as any)?.[b]?.[p]) || 0;
            if (s !== e) out.push({ branchId: b, palletId: p as PalletId, stored: s, expected: e, diff: s - e });
        });
    });
    return out.sort((x, y) => x.branchId.localeCompare(y.branchId) || x.palletId.localeCompare(y.palletId));
};

/** ของระหว่างทางจริง (ไม่นับส่วนขาดที่รอตรวจสอบ ซึ่งสถานะ PENDING เหมือนกัน) */
export const isInTransit = (t: Pick<Transaction, 'status' | 'difKind'>): boolean => t.status === 'PENDING' && !t.difKind;

/** ตรวจเลขเอกสารซ้ำ : เลขเดียวกันแต่เป็นคนละเอกสาร (ต้นทาง / ปลายทาง / เวลาสร้างต่างกัน) */
export const findDuplicateDocNos = (txs: Transaction[], sinceId = 0): string[] => {
    const groups = new Map<string, Set<string>>();
    txs.forEach(t => {
        if (!t?.docNo || t.id <= sinceId || t.difKind) return; // แถวรอตรวจสอบใช้เลข -DIF ร่วมกันโดยตั้งใจ
        const key = `${t.source}|${t.dest}|${t.type}|${String(t.date).slice(0, 16)}`;
        if (!groups.has(t.docNo)) groups.set(t.docNo, new Set());
        groups.get(t.docNo)!.add(key);
    });
    return [...groups].filter(([, s]) => s.size > 1).map(([d]) => d);
};
