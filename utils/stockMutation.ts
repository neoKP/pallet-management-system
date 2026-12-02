import { Stock, Transaction, BranchId, PalletId, Branch, PalletType } from '../types';
import { BRANCHES, PALLET_TYPES } from '../constants';
import { allocateDocNos, bangkokDate, isNewDocMarker } from './ledger';
import { calculatePartnerBalance } from './businessLogic';

/**
 * โครงข้อมูลดิบที่อ่านมาจาก Firebase root ในหนึ่ง transaction
 * (Firebase อาจคืน transactions มาเป็น array หรือ object แล้วแต่รูปแบบที่เคยบันทึกไว้)
 */
export interface RootSnapshot {
    stock?: Stock | null;
    transactions?: Transaction[] | Record<string, Transaction> | null;
    [key: string]: unknown;
}

/**
 * ข้อผิดพลาดเชิงธุรกิจที่ผู้ใช้ต้องเห็นข้อความ เช่น สต็อกไม่พอ
 * แยกจาก Error ทั่วไป เพื่อให้ชั้น UI แสดงข้อความไทยได้ตรงจุด
 */
export class StockValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'StockValidationError';
    }
}

/**
 * แปลง transactions ที่อ่านจาก Firebase ให้เป็น array เสมอ
 * Firebase RTDB จะยุบ array ที่มีรูโหว่ให้กลายเป็น object โดยอัตโนมัติ
 * จึงต้องรองรับทั้งสองรูปแบบ และคัดค่า null/undefined ทิ้ง
 */
export const normalizeTransactions = (
    raw: Transaction[] | Record<string, Transaction> | null | undefined
): Transaction[] => {
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : Object.values(raw);
    return list.filter((t): t is Transaction => Boolean(t) && typeof t === 'object');
};

const isBranch = (id: string): boolean => BRANCHES.some((b: Branch) => b.id === id);

const getPalletName = (palletId: PalletId): string =>
    PALLET_TYPES.find((p: PalletType) => p.id === palletId)?.name || palletId;

const getBranchName = (branchId: string): string =>
    BRANCHES.find((b: Branch) => b.id === branchId)?.name || branchId;

/**
 * คัดลอกสต็อกแบบ deep copy เฉพาะสองชั้นที่ระบบใช้จริง (branch → pallet → number)
 * เพื่อไม่ให้การคำนวณไปแก้ค่าใน snapshot เดิมที่ Firebase ส่งมา
 */
export const cloneStock = (stock: Stock | null | undefined): Stock => {
    const next = {} as Stock;
    if (!stock) return next;
    (Object.keys(stock) as BranchId[]).forEach(branchId => {
        next[branchId] = { ...(stock[branchId] || {}) } as Record<PalletId, number>;
    });
    return next;
};

/**
 * บวก/ลบยอดพาเลทของสาขาหนึ่ง โดยสร้าง object ใหม่เสมอ
 * ใช้ค่าเริ่มต้น 0 เมื่อยังไม่เคยมีพาเลทชนิดนั้นในสาขา
 */
export const applyDelta = (
    stock: Stock,
    branchId: string,
    palletId: PalletId,
    delta: number
): void => {
    let branch = stock[branchId as BranchId];
    if (!branch) {
        // คู่ค้า / ปลายทางของระบบ (รอตรวจสอบ ฯลฯ) ไม่มีช่องยอด → ข้าม
        // สาขาจริงที่ยังไม่มีช่องยอดในฐาน (สาขาเปิดใหม่ เช่น เชียงราย 2 ธ.ค. 69) → สร้างช่อง ห้ามข้าม ไม่งั้นยอดหายเงียบ ๆ
        if (!isBranch(branchId)) return;
        branch = stock[branchId as BranchId] = {} as Record<PalletId, number>;
    }
    branch[palletId] = (branch[palletId] || 0) + delta;
};

/**
 * ตรวจว่าสาขาต้นทางมีของพอจ่ายหรือไม่ ก่อนหักสต็อกจริง
 *
 * สำคัญ: ต้องเรียกด้วย "สต็อกสดจาก Firebase" เท่านั้น ห้ามใช้ค่าจาก React state
 * เพราะ state อาจค้างอยู่ที่ยอดก่อนหน้าที่สาขาอื่นเพิ่งตัดไป (race condition)
 *
 * ตรวจแบบสะสม: หลายรายการในเอกสารเดียวกันที่เป็นพาเลทชนิดเดียวกัน
 * ต้องนับรวมกันก่อนเทียบกับยอดคงเหลือ ไม่ใช่ตรวจทีละรายการ
 */
export const assertSufficientStock = (
    stock: Stock,
    txs: Transaction[]
): void => {
    const required = new Map<string, number>();

    txs.forEach(tx => {
        if (tx.type === 'ADJUST') return;
        if (!isBranch(tx.source)) return;
        const key = `${tx.source}::${tx.palletId}`;
        required.set(key, (required.get(key) || 0) + tx.qty);
    });

    required.forEach((needed, key) => {
        const [branchId, palletId] = key.split('::');
        const available = (stock[branchId as BranchId] as Record<PalletId, number> | undefined)?.[palletId as PalletId] || 0;
        if (available < needed) {
            throw new StockValidationError(
                `สต็อกไม่เพียงพอ: ${getBranchName(branchId)} มี ${getPalletName(palletId as PalletId)} เหลือ ${available} แต่ต้องการจ่าย ${needed}`
            );
        }
    });
};

/**
 * รวมรายการใหม่เข้ากับรายการเดิม โดยยึด id เป็นตัวชี้
 * - เจอ id เดิม  → แทนที่ (กรณีอัปเดตสถานะ เช่น PENDING → COMPLETED)
 * - ไม่เจอ id    → เพิ่มต่อท้าย
 */
/**
 * รายการ "ใหม่" ต้องได้ id ที่ไม่ซ้ำของเดิม — ถ้าซ้ำ mergeTransactions จะไปทับแถวของคนอื่น
 * (id สร้างจากเวลาในเครื่อง สองเครื่องกดในมิลลิวินาทีเดียวกันได้)
 */
export const ensureUniqueIds = (current: Transaction[], incoming: Transaction[]): Transaction[] => {
    const used = new Set<number>();
    let max = 0;
    current.forEach(t => { if (t && typeof t.id === 'number') { used.add(t.id); if (t.id > max) max = t.id; } });
    // id ต้องมากกว่าของเดิมทั้งหมดด้วย : เครื่องที่นาฬิกาช้าจะได้ id ต่ำกว่าจุดตัด แล้วตรวจยอดทุกคืนมองไม่เห็นรายการนั้น
    return incoming.map(t => {
        if (!used.has(t.id) && t.id > max) { used.add(t.id); max = t.id; return t; }
        max += 1;
        used.add(max);
        return { ...t, id: max };
    });
};

export const mergeTransactions = (
    current: Transaction[],
    incoming: Transaction[]
): Transaction[] => {
    const merged = [...current];
    const indexById = new Map<number, number>();
    merged.forEach((t, i) => {
        if (t && typeof t.id === 'number') indexById.set(t.id, i);
    });

    incoming.forEach(tx => {
        const at = indexById.get(tx.id);
        if (at !== undefined) {
            merged[at] = tx;
        } else {
            indexById.set(tx.id, merged.length);
            merged.push(tx);
        }
    });

    return merged;
};

/**
 * ฟังก์ชันที่รับ "ข้อมูลสดทั้งก้อน" แล้วคืนก้อนใหม่ที่คำนวณเสร็จแล้ว
 * ถูกออกแบบให้เป็น pure function เพื่อ:
 *   1. ให้ Firebase runTransaction เรียกซ้ำได้อย่างปลอดภัยเมื่อชนกัน
 *   2. ทดสอบได้โดยไม่ต้องต่อฐานข้อมูลจริง
 */
export type StockMutator = (
    currentStock: Stock,
    currentTxs: Transaction[]
) => { stock: Stock; txs: Transaction[] };

/**
 * สร้าง mutator สำหรับบันทึกรายการเคลื่อนย้าย
 *
 * ลำดับการทำงานภายใน (ต้องคงลำดับนี้ไว้):
 *   1. คัดลอกสต็อกสด
 *   2. ตรวจว่าของพอจ่าย  ← ต้องอยู่ก่อนหัก มิฉะนั้นสต็อกติดลบ
 *   3. หักต้นทาง / บวกปลายทาง
 *   4. รวมรายการเข้าชุดเดิม
 */
export const createMovementMutator = (newTxs: Transaction[], opts: MovementOptions = {}): StockMutator => {
    return (currentStock, currentTxs) => {
        const stock = cloneStock(currentStock);

        // กันบันทึกซ้ำ : การกดหนึ่งครั้งมีรหัสเดียว (clientKey) ถ้าเจอในข้อมูลสดแล้ว
        // แปลว่ารอบก่อนบันทึกสำเร็จจริง (เช่น เน็ตหลุดตอนรอผล แล้วระบบลองใหม่) → ไม่บันทึกซ้ำ
        if (opts.clientKey) {
            const done = currentTxs.find(t => t && t.clientKey === opts.clientKey);
            if (done) {
                if (opts.result) { opts.result.docNo = done.docNo; opts.result.alreadySaved = true; }
                return { stock, txs: currentTxs };
            }
        }

        // เลขเอกสารออกจากข้อมูลสดในคำสั่งเดียวกัน จึงไม่ซ้ำแม้สองสาขากดพร้อมกัน
        const { txs: allocated, assigned } = allocateDocNos(ensureUniqueIds(currentTxs, newTxs), currentTxs);
        // ใบคืนอัตโนมัติอ้างเลขใบต้นทาง (ตอนสร้างยังเป็นเครื่องหมายขอเลข)
        const numbered = allocated.map(t => (t.autoOf && isNewDocMarker(t.autoOf) ? { ...t, autoOf: assigned[t.autoOf] } : t));
        const withKey = opts.clientKey ? numbered.map(t => ({ ...t, clientKey: opts.clientKey })) : numbered;

        // ตรวจของพอรวมทั้งใบก่อน แล้วทำทีละรายการตามลำดับ
        // (ใบรับซีโน่ที่ NW มีรายการคืนอัตโนมัติต่อท้าย ซึ่งใช้ของที่เพิ่งรับเข้าในใบเดียวกัน)
        const fromOutside = withKey.filter(t => !t.autoOf);
        assertSufficientStock(stock, fromOutside);
        withKey.forEach(tx => {
            if (tx.autoOf) assertSufficientStock(stock, [tx]);
            applyDelta(stock, tx.source, tx.palletId, -tx.qty);
            if (tx.status === 'COMPLETED') {
                applyDelta(stock, tx.dest, tx.palletId, tx.qty);
            }
        });

        if (opts.result) {
            const first = withKey.find(t => !t.autoOf) || withKey[0];
            opts.result.docNo = first?.docNo;
            opts.result.assigned = assigned;
        }
        return { stock, txs: mergeTransactions(currentTxs, withKey) };
    };
};

/** ผลที่คำสั่งบันทึกส่งกลับให้หน้าจอ (เลขเอกสารจริงที่ได้) */
export interface MutationResult {
    docNo?: string;
    assigned?: Record<string, string>;
    alreadySaved?: boolean;
}

export interface MovementOptions {
    /** รหัสของการกดครั้งนั้น (สุ่มใหม่ทุกครั้งที่ผู้ใช้กดบันทึก) ใช้กันบันทึกซ้ำ */
    clientKey?: string;
    result?: MutationResult;
}

/** ผู้ทำรายการ : บัญชีที่ล็อกอิน + ชื่อคนกด (รหัสสาขาใช้ร่วมกัน จึงต้องเก็บชื่อคนด้วย) */
export interface Actor {
    username: string;
    name: string;
    role: string;
}

/** ปลายทางเสมือนของส่วนต่างที่ "รอตรวจสอบ" (ไม่ใช่สาขา ไม่มียอดสต็อก) */
export const DIFF_PENDING = 'DIFF_PENDING';

const nextIds = (currentTxs: Transaction[], extra: Transaction[], count: number, nowMs: number): number[] => {
    let max = nowMs;
    currentTxs.forEach(t => { if (t && typeof t.id === 'number' && t.id > max) max = t.id; });
    extra.forEach(t => { if (t && typeof t.id === 'number' && t.id > max) max = t.id; });
    return Array.from({ length: count }, (_, i) => max + 1 + i);
};

/**
 * ยืนยันรับของปลายทาง (PENDING → COMPLETED)
 *
 * รองรับกรณีผู้รับแก้ยอด/ชนิดพาเลทตอนตรวจรับ:
 *   1. คืนยอดที่ต้นทางถูกหักไว้ตอนสร้างรายการ PENDING
 *   2. หักต้นทางใหม่ตามยอดที่รับจริง
 *   3. บวกปลายทางตามยอดที่รับจริง
 * ถ้าไม่มีการแก้ยอด (ไม่ส่ง originalTxs) จะข้ามขั้น 1-2 เพราะต้นทางถูกหักถูกต้องแล้ว
 */
export const createConfirmReceiveMutator = (
    results: Transaction[],
    _originalTxs?: Transaction[],
    opts: { actor?: Actor; nowMs?: number; reason?: string; clientKey?: string } = {}
): StockMutator => {
    // หมายเหตุ : _originalTxs ไม่ใช้แล้ว — ยอดที่ส่งมาอ่านจาก "ข้อมูลสด" เสมอ (หน้าจออาจเก่า หรือผู้ใช้ลบแถวทิ้ง)
    return (currentStock, currentTxs) => {
        const stock = cloneStock(currentStock);
        const nowMs = opts.nowMs ?? Date.now();
        const nowIso = new Date(nowMs).toISOString();
        // สาเหตุที่ผู้รับเลือก (ยังไม่ทราบ / ชำรุด / ผิดชนิด) ต่อท้ายหมายเหตุของรายการรอตรวจสอบ
        const reason = (opts.reason || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const reasonText = reason ? ` · สาเหตุ (ผู้รับ) : ${reason}` : '';

        if (savedWithKey(currentTxs, opts.clientKey)) return { stock: cloneStock(currentStock), txs: currentTxs };

        // กันยืนยันรับซ้ำ: ต้องตรวจสถานะจาก "ข้อมูลสด" ไม่ใช่จากที่หน้าจอส่งมา
        // เพราะหน้าจอของผู้ใช้อีกคนอาจยังค้างอยู่ที่สถานะ PENDING
        // ถ้าไม่ตรวจ การกดรับพร้อมกันจะบวกสต็อกปลายทางซ้ำสองเท่า
        const liveById = new Map(currentTxs.map(t => [t.id, t]));
        results.forEach(item => {
            const live = liveById.get(item.id);
            if (!live) return; // แถวที่ผู้รับแยกเพิ่ม (ยังไม่เคยบันทึก)
            if (live.status === 'COMPLETED') {
                throw new StockValidationError(
                    `รายการ ${live.docNo || item.id} ถูกยืนยันรับไปแล้ว กรุณารีเฟรชหน้าจอ`
                );
            }
            if (live.status === 'CANCELLED') {
                throw new StockValidationError(
                    `รายการ ${live.docNo || item.id} ถูกยกเลิกไปแล้ว ไม่สามารถยืนยันรับได้`
                );
            }
        });

        // ทั้งใบตามข้อมูลสด (แถวที่ผู้รับลบทิ้งในหน้าจอ = รับ 0 ไม่ใช่หายไปเฉย ๆ)
        const anchor = results.map(r => liveById.get(r.id)).find(Boolean);
        if (!anchor) throw new StockValidationError('ไม่พบเอกสารที่จะรับ กรุณารีเฟรชหน้าจอ');
        const sameDoc = (t: Transaction) => t && t.docNo === anchor.docNo && t.date === anchor.date
            && t.source === anchor.source && t.dest === anchor.dest && t.status !== 'CANCELLED';
        const group = currentTxs.filter(sameDoc);
        results.forEach(r => {
            const live = liveById.get(r.id);
            if (live && !sameDoc(live)) throw new StockValidationError('รับได้ครั้งละ 1 เอกสาร');
        });
        if (group.some(t => t.status !== 'PENDING')) {
            throw new StockValidationError(`เอกสาร ${anchor.docNo} ถูกรับไปแล้วบางส่วน กรุณารีเฟรชหน้าจอ`);
        }

        // เทียบ "ส่งมา" กับ "รับจริง" รายชนิด
        const sent = new Map<PalletId, number>();
        group.forEach(t => sent.set(t.palletId, (sent.get(t.palletId) || 0) + (Number(t.qty) || 0)));
        const received = new Map<PalletId, number>();
        results.forEach(r => {
            const q = Number(r.qty) || 0;
            if (q < 0 || !Number.isInteger(q)) throw new StockValidationError('จำนวนรับต้องเป็นจำนวนเต็มไม่ติดลบ');
            received.set(r.palletId, (received.get(r.palletId) || 0) + q);
        });

        const stamp = (t: Transaction): Transaction => {
            const u: Transaction = { ...t, status: 'COMPLETED', receivedAt: nowIso };
            if (opts.clientKey) u.clientKey = opts.clientKey;
            if (opts.actor) { u.receivedBy = opts.actor.username; u.receivedByName = opts.actor.name; }
            return u;
        };

        const updated: Transaction[] = [];
        const difs: Omit<Transaction, 'id'>[] = [];
        const types = new Set<PalletId>([...sent.keys(), ...received.keys()]);
        types.forEach(p => {
            const s = sent.get(p) || 0;
            const r = received.get(p) || 0;
            const ok = Math.min(s, r);
            // แบ่งยอดที่รับได้ลงแถวเดิมของชนิดนั้นตามลำดับ
            let left = ok;
            group.filter(t => t.palletId === p).forEach(t => {
                const take = Math.min(left, Number(t.qty) || 0);
                left -= take;
                const u = stamp({ ...t, qty: take });
                if (take !== t.qty) u.originalQty = t.qty;
                updated.push(u);
            });
            const base = {
                date: nowIso, createdAt: nowIso, docNo: `${anchor.docNo}-DIF`, palletId: p,
                difOf: anchor.docNo, difFrom: anchor.source, difTo: anchor.dest, difStatus: 'OPEN' as const,
                ...(opts.actor ? { createdBy: opts.actor.username, createdByName: opts.actor.name } : {}),
            };
            if (s > ok) {
                // ส่วนขาด : ต้นทางถูกหักไปแล้วตอนส่ง → ค้างไว้ที่ "รอตรวจสอบ" (ไม่บวกคืนต้นทางเงียบ ๆ)
                difs.push({ ...base, type: 'OUT', status: 'PENDING', source: anchor.source, dest: DIFF_PENDING, qty: s - ok,
                    difKind: 'SHORT', note: `ส่วนขาดจากการรับ ${anchor.docNo} : ส่ง ${s} รับ ${ok}${reasonText}` });
            }
            if (r > ok) {
                // ส่วนเกิน / ผิดชนิด : เข้าปลายทางตามของจริง แต่ไม่รู้ที่มา → รอตรวจสอบ
                difs.push({ ...base, type: 'IN', status: 'COMPLETED', source: DIFF_PENDING, dest: anchor.dest, qty: r - ok,
                    difKind: 'OVER', note: `ส่วนเกิน / ผิดชนิดจากการรับ ${anchor.docNo} : ส่ง ${s} รับ ${r}${reasonText}` });
            }
            // ปลายทางได้ตามที่รับจริงทั้งหมด (ส่วนที่ตรง + ส่วนเกิน)
            if (r > 0) applyDelta(stock, anchor.dest, p, r);
        });

        const ids = nextIds(currentTxs, updated, difs.length, nowMs);
        const difRows = difs.map((d, i) => ({ ...d, id: ids[i] } as Transaction));
        return { stock, txs: mergeTransactions(currentTxs, [...updated, ...difRows]) };
    };
};

/**
 * ปิดเรื่อง "รอตรวจสอบ" (Admin)
 *   ส่วนขาด : LOST = ยืนยันว่าหาย (ต้นทางถูกหักตามเดิม) · RETURN_SOURCE = ของยังอยู่ต้นทาง (คืนยอดต้นทาง)
 *             FOUND_DEST = เจอที่ปลายทางภายหลัง (บวกปลายทาง)
 *   ส่วนเกิน : ACCEPT = รับไว้ตามจริง · FROM_SOURCE = ต้นทางส่งเกินจริง (หักต้นทาง)
 */
export type DiffResolution = 'LOST' | 'RETURN_SOURCE' | 'FOUND_DEST' | 'ACCEPT' | 'FROM_SOURCE';

export const createResolveDiffMutator = (
    difId: number,
    resolution: DiffResolution,
    actor: Actor,
    reason: string,
    nowMs: number = Date.now()
): StockMutator => {
    return (currentStock, currentTxs) => {
        if (actor.role !== 'ADMIN') throw new StockValidationError('ปิดเรื่องรอตรวจสอบได้เฉพาะ Admin');
        if (!reason || reason.trim().length < 5) throw new StockValidationError('กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร');
        const stock = cloneStock(currentStock);
        const t = currentTxs.find(x => x && x.id === difId);
        if (!t || !t.difKind) throw new StockValidationError('ไม่พบรายการรอตรวจสอบ');
        if (t.difStatus !== 'OPEN') throw new StockValidationError('รายการนี้ปิดเรื่องไปแล้ว กรุณารีเฟรชหน้าจอ');
        const nowIso = new Date(nowMs).toISOString();
        const closed: Partial<Transaction> = {
            difStatus: 'CLOSED', difResolution: resolution, difReason: reason.trim(),
            difClosedAt: nowIso, difClosedBy: actor.username, difClosedByName: actor.name,
        };
        const extra: Transaction[] = [];
        let row: Transaction;
        if (t.difKind === 'SHORT') {
            if (resolution === 'LOST') row = { ...t, ...closed, status: 'COMPLETED' };
            else if (resolution === 'RETURN_SOURCE') {
                row = { ...t, ...closed, status: 'CANCELLED' };
                applyDelta(stock, t.source, t.palletId, t.qty);
            } else if (resolution === 'FOUND_DEST') {
                if (!t.difTo || !isBranch(t.difTo)) throw new StockValidationError('ไม่รู้ปลายทางเดิมของเอกสาร');
                row = { ...t, ...closed, status: 'COMPLETED', dest: t.difTo };
                applyDelta(stock, t.difTo, t.palletId, t.qty);
            } else throw new StockValidationError('ส่วนขาดปิดได้ 3 แบบ : หาย / คืนต้นทาง / เจอที่ปลายทาง');
        } else {
            if (resolution === 'ACCEPT') row = { ...t, ...closed };
            else if (resolution === 'FROM_SOURCE') {
                if (!t.difFrom || !isBranch(t.difFrom)) throw new StockValidationError('ต้นทางเดิมไม่ใช่สาขา หักยอดไม่ได้');
                row = { ...t, ...closed };
                const [id] = nextIds(currentTxs, [], 1, nowMs);
                const out: Transaction = {
                    id, date: nowIso, createdAt: nowIso, docNo: t.docNo, type: 'OUT', status: 'COMPLETED',
                    source: t.difFrom, dest: DIFF_PENDING, palletId: t.palletId, qty: t.qty,
                    difKind: 'OVER_FROM_SOURCE', difOf: t.difOf, difFrom: t.difFrom, difTo: t.difTo, difStatus: 'CLOSED',
                    note: `หักต้นทางตามส่วนเกินของ ${t.difOf} : ${reason.trim()}`,
                    createdBy: actor.username, createdByName: actor.name,
                } as Transaction;
                assertSufficientStock(stock, [out]);
                applyDelta(stock, out.source, out.palletId, -out.qty);
                extra.push(out);
            } else throw new StockValidationError('ส่วนเกินปิดได้ 2 แบบ : รับไว้ / หักต้นทาง');
        }
        return { stock, txs: mergeTransactions(currentTxs, [row, ...extra]) };
    };
};

/**
 * ปรับยอดคู่ค้า (ยอดคำนวณจากรายการ) — ส่วนต่างคิดจากรายการสด ถ้ายอดเปลี่ยนระหว่างกรอก = หยุด
 */
export const createPartnerAdjustMutator = (p: {
    partnerId: string;
    palletId: PalletId;
    newQty: number;
    expectedQty: number;
    tx: Transaction;
    result?: MutationResult;
}): StockMutator => {
    return (currentStock, currentTxs) => {
        if (savedWithKey(currentTxs, p.tx.clientKey)) return { stock: cloneStock(currentStock), txs: currentTxs };
        if (!Number.isInteger(p.newQty)) throw new StockValidationError('ยอดใหม่ต้องเป็นจำนวนเต็ม');
        const live = calculatePartnerBalance(currentTxs, p.partnerId, p.palletId);
        if (live !== p.expectedQty) {
            throw new StockValidationError(`ยอดคู่ค้าเปลี่ยนจาก ${p.expectedQty} เป็น ${live} ระหว่างที่กรอก กรุณาตรวจยอดใหม่แล้วบันทึกอีกครั้ง`);
        }
        const delta = p.newQty - live;
        if (delta === 0) throw new StockValidationError('ยอดใหม่เท่ากับยอดเดิม ไม่ต้องปรับ');
        const row: Transaction = {
            ...p.tx, type: 'ADJUST', status: 'COMPLETED', palletId: p.palletId, qty: Math.abs(delta), previousQty: live,
            source: delta > 0 ? 'SYSTEM_ADJUSTMENT' : p.partnerId, dest: delta > 0 ? p.partnerId : 'SYSTEM_ADJUSTMENT',
        };
        const { txs: [numbered] } = allocateDocNos(ensureUniqueIds(currentTxs, [row]), currentTxs);
        if (p.result) p.result.docNo = numbered.docNo;
        return { stock: cloneStock(currentStock), txs: mergeTransactions(currentTxs, [numbered]) };
    };
};

/**
 * ปรับยอดสาขาตามที่นับได้จริง
 *   - คิดส่วนต่างจากยอดสด ไม่ใช่ยอดบนจอ (เดิมใช้ยอดบนจอแล้วเขียนทับ ทำให้รายการที่เกิดระหว่างนั้นหายจากยอด)
 *   - ถ้ายอดสดไม่เท่ายอดที่ผู้ใช้เห็นตอนกรอก → หยุด ให้ดูยอดใหม่ก่อน
 */
export const createAdjustMutator = (p: {
    branchId: string;
    palletId: PalletId;
    newQty: number;
    expectedQty?: number;
    tx: Transaction; // เตรียมไว้แล้ว (docNo = เครื่องหมายขอเลข) ฟังก์ชันนี้เติมทิศ / จำนวน / ยอดเดิม
    result?: MutationResult;
}): StockMutator => {
    return (currentStock, currentTxs) => {
        // ลองใหม่หลังบันทึกสำเร็จแล้ว (tx มี clientKey) : ไม่ทำซ้ำ และไม่ขึ้นว่า "ยอดเปลี่ยนระหว่างกรอก"
        if (savedWithKey(currentTxs, p.tx.clientKey)) return { stock: cloneStock(currentStock), txs: currentTxs };
        if (!isBranch(p.branchId)) throw new StockValidationError('ปรับยอดได้เฉพาะสาขา / คลัง');
        if (!Number.isInteger(p.newQty) || p.newQty < 0) throw new StockValidationError('ยอดใหม่ต้องเป็นจำนวนเต็มไม่ติดลบ');
        const stock = cloneStock(currentStock);
        const live = (stock[p.branchId as BranchId] as Record<PalletId, number> | undefined)?.[p.palletId] || 0;
        if (p.expectedQty !== undefined && live !== p.expectedQty) {
            throw new StockValidationError(
                `ยอด ${getPalletName(p.palletId)} ที่ ${getBranchName(p.branchId)} เปลี่ยนจาก ${p.expectedQty} เป็น ${live} ระหว่างที่กรอก ` +
                `กรุณาตรวจยอดใหม่แล้วบันทึกอีกครั้ง`
            );
        }
        const delta = p.newQty - live;
        if (delta === 0) throw new StockValidationError('ยอดใหม่เท่ากับยอดเดิม ไม่ต้องปรับ');
        const row: Transaction = {
            ...p.tx, type: 'ADJUST', status: 'COMPLETED', palletId: p.palletId, qty: Math.abs(delta), previousQty: live,
            source: delta > 0 ? 'SYSTEM_ADJUSTMENT' : p.branchId, dest: delta > 0 ? p.branchId : 'SYSTEM_ADJUSTMENT',
        };
        const { txs: [numbered] } = allocateDocNos(ensureUniqueIds(currentTxs, [row]), currentTxs);
        applyDelta(stock, p.branchId, p.palletId, delta);
        if (p.result) p.result.docNo = numbered.docNo;
        return { stock, txs: mergeTransactions(currentTxs, [numbered]) };
    };
};

/**
 * ยกเลิกเอกสาร (ทุกแถวที่มี docNo เดียวกัน) และคืนสต็อกกลับสู่สถานะก่อนหน้า
 *
 * ต้องค้นหาแถวที่จะยกเลิกจาก "ข้อมูลสด" ไม่ใช่จาก React state
 * เพื่อกันการยกเลิกซ้ำเมื่อผู้ใช้สองคนกดลบเอกสารเดียวกันพร้อมกัน
 */
export interface CancelOptions {
    actor?: Actor;
    reason?: string;
    nowMs?: number;
    /** รหัสการกด : ลองใหม่หลังบันทึกสำเร็จแล้ว = ไม่ทำซ้ำ (ไม่ขึ้นว่า "ถูกยกเลิกไปแล้ว") */
    clientKey?: string;
}

/** มีแถวที่บันทึกด้วยรหัสการกดนี้แล้วหรือไม่ (ลองใหม่หลังเน็ตหลุด) */
const savedWithKey = (txs: Transaction[], key?: string): boolean => !!key && txs.some(t => t && t.clientKey === key);

/**
 * ใครยกเลิกได้ (P1-7)
 *   Admin : ได้ทุกใบ (ต้องใส่เหตุผล)
 *   ผู้ใช้สาขา : เฉพาะใบที่ตัวเองสร้าง วันเดียวกัน และปลายทางยังไม่รับ
 * @returns ข้อความผิดพลาด หรือ null เมื่อยกเลิกได้
 */
export const cancelPermissionError = (rows: Transaction[], actor: Actor, nowMs: number): string | null => {
    if (actor.role === 'ADMIN') return null;
    const today = bangkokDate(nowMs);
    for (const t of rows) {
        if (!t.createdBy || t.createdBy !== actor.username) return 'ผู้ใช้สาขายกเลิกได้เฉพาะเอกสารที่ตัวเองสร้าง (ใบนี้ให้ Admin ยกเลิก)';
        if (bangkokDate(Date.parse(t.createdAt || t.date)) !== today) return 'ผู้ใช้สาขายกเลิกได้เฉพาะเอกสารวันนี้ (ใบนี้ให้ Admin ยกเลิก)';
        if (isBranch(t.source) && isBranch(t.dest) && t.status === 'COMPLETED') return 'ปลายทางรับของแล้ว ยกเลิกไม่ได้ (ให้ Admin ยกเลิก)';
    }
    return null;
};

export const createCancelMutator = (txId: number, opts: CancelOptions = {}): StockMutator => {
    return (currentStock, currentTxs) => {
        if (savedWithKey(currentTxs, opts.clientKey)) return { stock: cloneStock(currentStock), txs: currentTxs };
        const stock = cloneStock(currentStock);
        const target = currentTxs.find(t => t.id === txId);

        if (!target) {
            throw new StockValidationError('ไม่พบรายการที่ต้องการยกเลิก อาจถูกลบไปแล้ว');
        }
        if (target.difKind) {
            throw new StockValidationError('รายการรอตรวจสอบ ต้องปิดเรื่องที่เมนู "รอตรวจสอบ" ไม่ใช่ยกเลิก');
        }
        if (target.autoOf || /-AUTO$/.test(target.docNo || '')) {
            const base = target.autoOf || (target.docNo || '').replace(/-AUTO$/, '');
            throw new StockValidationError(`ใบคืนอัตโนมัติยกเลิกแยกไม่ได้ ให้ยกเลิกใบต้นทาง ${base} (ระบบยกเลิกให้ทั้งคู่)`);
        }

        // ทั้งใบ = เลขเดียวกัน + เวลาสร้าง / ต้นทาง / ปลายทางเดียวกัน
        // (เคยมีเลขซ้ำ 11 เลขในข้อมูลจริง ถ้ายกเลิกตามเลขอย่างเดียวจะไปยกเลิกใบของสาขาอื่นด้วย)
        const sameDoc = (t: Transaction) => t && t.status !== 'CANCELLED' && t.docNo === target.docNo
            && t.date === target.date && t.source === target.source && t.dest === target.dest;
        const docRows = target.docNo ? currentTxs.filter(sameDoc) : (target.status !== 'CANCELLED' ? [target] : []);
        // ใบคืนซีโน่อัตโนมัติของใบนี้ ยกเลิกไปพร้อมกัน (D2)
        // ใบใหม่ : จับคู่ด้วย autoOf + เวลาเดียวกัน · ใบเก่า (ไม่มี autoOf) : เลข + ทิศ + สร้างห่างไม่เกิน 10 นาที
        // (ข้อมูลจริงมีเลขซ้ำ ถ้าจับด้วยเลขอย่างเดียวจะไปยกเลิกใบคืนของอีกใบ)
        const near = (t: Transaction) => Math.abs(Date.parse(t.date) - Date.parse(target.date)) <= 10 * 60 * 1000;
        const autoRows = target.docNo
            ? currentTxs.filter(t => t && t.status !== 'CANCELLED' && t.docNo === `${target.docNo}-AUTO`
                && t.source === target.dest && t.dest === target.source
                && (t.autoOf ? t.autoOf === target.docNo && t.date === target.date : near(t)))
            : [];
        if (new Set(autoRows.map(t => t.date)).size > 1) {
            throw new StockValidationError(`พบใบคืนอัตโนมัติของ ${target.docNo} มากกว่า 1 ชุด ระบบไม่แน่ใจว่าใบไหนคู่กัน กรุณาให้ Admin ตรวจแล้วปรับยอดพร้อมเหตุผล`);
        }
        const rowsToCancel = [...docRows, ...autoRows];

        if (rowsToCancel.length === 0) {
            throw new StockValidationError('รายการนี้ถูกยกเลิกไปแล้ว');
        }
        if (target.docNo && currentTxs.some(t => t && t.difOf === target.docNo && t.status !== 'CANCELLED')) {
            throw new StockValidationError('เอกสารนี้มีส่วนต่างรอตรวจสอบ / ปิดเรื่องแล้ว ยกเลิกไม่ได้ (ให้ Admin ปรับยอดพร้อมเหตุผล)');
        }
        const nowMs = opts.nowMs ?? Date.now();
        if (opts.actor) {
            if (!opts.reason || opts.reason.trim().length < 5) {
                throw new StockValidationError('กรุณาระบุเหตุผลการยกเลิกอย่างน้อย 5 ตัวอักษร');
            }
            const perm = cancelPermissionError(docRows, opts.actor, nowMs);
            if (perm) throw new StockValidationError(perm);
        }

        // รวบรวมการเคลื่อนไหวที่ต้องย้อน แยกเป็นรายช่อง (สาขา + ชนิดพาเลท)
        // เพื่อตรวจก่อนว่าย้อนแล้วช่องไหนจะติดลบบ้าง ก่อนลงมือแก้สต็อกจริง
        const deltas: { branchId: string; palletId: PalletId; delta: number }[] = [];

        rowsToCancel.forEach(t => {
            if (t.type === 'MAINTENANCE') {
                // เอกสารที่บันทึกก่อนระบบจะเก็บ maintenanceItems ย้อนสต็อกให้ครบไม่ได้
                // เพราะไม่รู้ว่าหักพาเลทชนิดใดไปเท่าไร และย้ายเข้าคลังซากเท่าไร
                // ถ้าปล่อยผ่านจะถอนของที่ซ่อมเสร็จออกอย่างเดียวโดยไม่คืนของเข้าซ่อม → ข้อมูลพัง
                // จึงปฏิเสธไปเลย ให้ผู้ใช้ใช้การปรับยอด (ADJUST) แทนซึ่งมีร่องรอยชัดเจนกว่า
                if (!t.maintenanceItems) {
                    throw new StockValidationError(
                        `ยกเลิกเอกสาร ${t.docNo || t.id} ไม่ได้: เป็นเอกสารซ่อมบำรุงรุ่นเก่า ` +
                        `ที่ไม่ได้บันทึกรายละเอียดการเคลื่อนย้ายไว้ จึงคืนยอดสต็อกอัตโนมัติไม่ได้\n\n` +
                        `กรุณาใช้เมนูปรับยอดสต็อก (Admin Stock Control) แทน`
                    );
                }

                // งานซ่อมบำรุงกระทบสต็อกหลายช่องในเอกสารเดียว จึงย้อนตามรายละเอียดที่บันทึกไว้
                // คืนของที่นำเข้าซ่อม
                t.maintenanceItems.forEach(i => {
                    deltas.push({ branchId: t.source, palletId: i.palletId, delta: i.qty });
                });
                // ถอนของที่ซ่อมเสร็จออก
                if (t.qty > 0) {
                    deltas.push({ branchId: t.source, palletId: t.palletId, delta: -t.qty });
                }
                // ถอนของเสียออกจากคลังซาก
                (t.scrapAllocations || []).forEach(s => {
                    deltas.push({ branchId: 'scrap_stock', palletId: s.palletId, delta: -s.qty });
                });
                return;
            }

            // เอกสารทั่วไป: คืนต้นทาง และถอนปลายทางถ้าของถึงแล้ว
            deltas.push({ branchId: t.source, palletId: t.palletId, delta: t.qty });
            if (t.status === 'COMPLETED') {
                deltas.push({ branchId: t.dest, palletId: t.palletId, delta: -t.qty });
            }
        });

        // ตรวจก่อนแก้: การยกเลิกต้องไม่ทำให้ช่องไหนติดลบ
        // (เช่น ของถูกจ่ายต่อหรือขายซากไปแล้ว จึงถอนคืนไม่ได้)
        const netByCell = new Map<string, number>();
        deltas.forEach(d => {
            if (!isBranch(d.branchId)) return;
            const key = `${d.branchId}::${d.palletId}`;
            netByCell.set(key, (netByCell.get(key) || 0) + d.delta);
        });

        netByCell.forEach((net, key) => {
            if (net >= 0) return;
            const [branchId, palletId] = key.split('::');
            const available = (stock[branchId as BranchId] as Record<PalletId, number> | undefined)?.[palletId as PalletId] || 0;
            if (available + net < 0) {
                throw new StockValidationError(
                    `ยกเลิกไม่ได้: ${getBranchName(branchId)} มี ${getPalletName(palletId as PalletId)} เหลือ ${available} ` +
                    `แต่การยกเลิกต้องถอนออก ${Math.abs(net)} (ของถูกนำไปใช้ต่อแล้ว)`
                );
            }
        });

        deltas.forEach(d => applyDelta(stock, d.branchId, d.palletId, d.delta));

        const meta: Partial<Transaction> = {};
        if (opts.actor) {
            meta.cancelledAt = new Date(nowMs).toISOString();
            meta.cancelledBy = opts.actor.username;
            meta.cancelledByName = opts.actor.name;
            meta.cancelReason = (opts.reason || '').trim();
        }
        if (opts.clientKey) meta.clientKey = opts.clientKey;
        const cancelled = rowsToCancel.map(t => ({ ...t, ...meta, status: 'CANCELLED' as const }));
        return { stock, txs: mergeTransactions(currentTxs, cancelled) };
    };
};

/**
 * ตั้งยอดสต็อกของสาขาเป็นค่าที่ระบุโดยตรง (ใช้กับการปรับยอด/สอบทาน)
 *
 * ต่างจาก movement ตรงที่ไม่ได้บวกลบจากยอดเดิม แต่ "เขียนทับ" ด้วยยอดที่นับได้จริง
 * จึงไม่ต้องตรวจสต็อกไม่พอ แต่ยังคงต้องทำใน transaction เพื่อไม่ให้ทับงานคนอื่น
 */
export const createSetStockMutator = (
    branchId: string,
    palletId: PalletId,
    newQty: number,
    auditTxs: Transaction[] = []
): StockMutator => {
    return (currentStock, currentTxs) => {
        const stock = cloneStock(currentStock);
        const branch = stock[branchId as BranchId];
        if (branch) {
            branch[palletId] = newQty;
        }
        return { stock, txs: mergeTransactions(currentTxs, auditTxs) };
    };
};

/**
 * กระจายจำนวนพาเลทเสียตามสัดส่วนของแต่ละชนิดในชุดที่ซ่อม
 *
 * ใช้วิธีปัดเศษแล้วให้รายการสุดท้ายรับส่วนที่เหลือทั้งหมด
 * เพื่อรับประกันว่าผลรวมเท่ากับ scrappedQty เสมอ (ไม่ขาดไม่เกินจากการปัดเศษ)
 */
export const distributeScrap = (
    items: { palletId: PalletId; qty: number }[],
    scrappedQty: number
): { palletId: PalletId; qty: number }[] => {
    if (scrappedQty <= 0 || items.length === 0) return [];

    const totalBatchQty = items.reduce((sum, i) => sum + i.qty, 0);
    if (totalBatchQty <= 0) return [];

    const result: { palletId: PalletId; qty: number }[] = [];
    let remaining = scrappedQty;

    items.forEach((item, idx) => {
        const isLast = idx === items.length - 1;
        const portion = isLast
            ? remaining
            : Math.min(remaining, Math.round((item.qty / totalBatchQty) * scrappedQty));
        if (portion > 0) {
            result.push({ palletId: item.palletId, qty: portion });
            remaining -= portion;
        }
    });

    return result;
};

/**
 * สรุปว่าเอกสารซ่อมบำรุงใบหนึ่งทิ้งพาเลทชนิดใดไปบ้าง สำหรับแสดงในรายงาน
 *
 * คืน null เมื่อเป็นเอกสารที่บันทึกก่อนระบบจะเก็บ scrapAllocations
 * เพื่อให้ผู้เรียกแยกได้ว่า "ไม่มีข้อมูล" (ของเก่า) ต่างจาก "ไม่ได้ทิ้งอะไร" (อาเรย์ว่าง)
 */
export const summarizeScrapByPallet = (
    tx: Pick<Transaction, 'scrapAllocations'>
): { palletId: PalletId; qty: number }[] | null => {
    if (!tx.scrapAllocations) return null;

    // รวมยอดชนิดเดียวกันเข้าด้วยกัน กันกรณีมีรายการซ้ำชนิดในใบเดียว
    const totals = new Map<PalletId, number>();
    tx.scrapAllocations.forEach(s => {
        if (s.qty > 0) totals.set(s.palletId, (totals.get(s.palletId) || 0) + s.qty);
    });

    return Array.from(totals, ([palletId, qty]) => ({ palletId, qty }));
};

/**
 * งานซ่อมบำรุง: หักพาเลทที่นำเข้าซ่อมออกจากสาขา บวกพาเลทที่ซ่อมเสร็จกลับเข้าสาขา
 * และย้ายพาเลทที่เสียใช้ไม่ได้ไปเก็บที่คลังซาก (scrap_stock)
 */
export const createMaintenanceMutator = (params: {
    branchId: string;
    items: { palletId: PalletId; qty: number }[];
    fixedQty: number;
    targetPalletId: PalletId;
    scrappedQty: number;
    auditTx: Transaction;
    /** รหัสการกด กันบันทึกซ้ำเมื่อเน็ตสะดุดแล้วระบบลองใหม่ */
    clientKey?: string;
    /** ส่งของที่ซ่อมเสร็จไปสาขาปลายทาง (ใบโอนรอรับ) — ไม่ใส่ = เก็บไว้ที่คลังซ่อม */
    transfer?: { dest: string; tx: Transaction };
    result?: MutationResult;
}): StockMutator => {
    return (currentStock, currentTxs) => {
        const stock = cloneStock(currentStock);

        if (params.clientKey) {
            const done = currentTxs.find(t => t && t.clientKey === params.clientKey);
            if (done) {
                if (params.result) { params.result.docNo = done.docNo; params.result.alreadySaved = true; }
                return { stock, txs: currentTxs };
            }
        }

        // ตรวจของพอเข้าซ่อมจากสต็อกสดก่อนหัก เช่นเดียวกับการเคลื่อนย้าย
        // มิฉะนั้นสองคนที่ทำงานซ่อมพร้อมกันจะหักสต็อกคลังซ่อมจนติดลบ
        const required = new Map<PalletId, number>();
        params.items.forEach(i => required.set(i.palletId, (required.get(i.palletId) || 0) + i.qty));
        required.forEach((needed, palletId) => {
            const available = (stock[params.branchId as BranchId] as Record<PalletId, number> | undefined)?.[palletId] || 0;
            if (available < needed) {
                throw new StockValidationError(
                    `สต็อกไม่เพียงพอ: ${getBranchName(params.branchId)} มี ${getPalletName(palletId)} เหลือ ${available} แต่ต้องการนำเข้าซ่อม ${needed}`
                );
            }
        });

        params.items.forEach(i => applyDelta(stock, params.branchId, i.palletId, -i.qty));
        applyDelta(stock, params.branchId, params.targetPalletId, params.fixedQty);

        // ใช้ค่าที่บันทึกไว้ในเอกสารเป็นหลัก เพื่อให้สิ่งที่ทำกับสิ่งที่บันทึกตรงกันเสมอ
        // (ถ้าคำนวณใหม่ตรงนี้ แล้วสูตรกระจายเปลี่ยนในอนาคต การยกเลิกจะย้อนไม่ตรง)
        const scrapAllocations = params.auditTx.scrapAllocations
            ?? distributeScrap(params.items, params.scrappedQty);

        scrapAllocations.forEach(s => applyDelta(stock, 'scrap_stock', s.palletId, s.qty));

        // เลขเอกสารออกจากข้อมูลสด (เดิมใช้ prefix INT ทำให้ปนกับใบโอน)
        const keyed = params.clientKey ? { ...params.auditTx, clientKey: params.clientKey } : params.auditTx;
        const [audit] = allocateDocNos(ensureUniqueIds(currentTxs, [keyed]), currentTxs).txs;
        const out: Transaction[] = [audit];

        // ซ่อมเสร็จแล้วส่งกลับสาขาที่เลือก : สร้างใบโอนรอรับในคำสั่งเดียวกัน (เดิมช่องนี้ถูกทิ้ง ของค้างคลังซ่อม)
        if (params.transfer && params.fixedQty > 0 && params.transfer.dest !== params.branchId) {
            const tr: Transaction = { ...params.transfer.tx, palletId: params.targetPalletId, qty: params.fixedQty,
                source: params.branchId, dest: params.transfer.dest, type: 'OUT', status: 'PENDING' };
            const [numbered] = allocateDocNos(ensureUniqueIds([...currentTxs, audit], [tr]), [...currentTxs, audit]).txs;
            assertSufficientStock(stock, [numbered]);
            applyDelta(stock, numbered.source, numbered.palletId, -numbered.qty);
            out.push(numbered);
            if (params.result) params.result.assigned = { transfer: numbered.docNo };
        }
        if (params.result) params.result.docNo = audit.docNo;

        return { stock, txs: mergeTransactions(currentTxs, out) };
    };
};

/**
 * บันทึกรายการที่ไม่กระทบสต็อกสาขา (เช่น อัปเดตข้อมูลเอกสาร/บันทึกรายได้ขายซาก)
 * แยกออกมาเพื่อไม่ให้ต้องส่งสต็อกทั้งก้อนไปเขียนทับโดยไม่จำเป็น
 */
export const createTxOnlyMutator = (txs: Transaction[]): StockMutator => {
    return (currentStock, currentTxs) => ({
        stock: cloneStock(currentStock),
        txs: mergeTransactions(currentTxs, txs),
    });
};

/**
 * ปรับสต็อกหลายช่องพร้อมกันด้วยส่วนต่าง (delta) — ใช้กับงานซ่อมบำรุงและขายซาก
 * ที่ต้องหักพาเลทเสียออกจากสาขา แล้วบวกเข้าคลังซาก/คลังพร้อมใช้ในคราวเดียว
 */
export const createDeltaMutator = (
    deltas: { branchId: string; palletId: PalletId; delta: number }[],
    auditTxs: Transaction[] = []
): StockMutator => {
    return (currentStock, currentTxs) => {
        const stock = cloneStock(currentStock);
        deltas.forEach(d => applyDelta(stock, d.branchId, d.palletId, d.delta));
        return { stock, txs: mergeTransactions(currentTxs, auditTxs) };
    };
};
