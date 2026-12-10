/**
 * ทะเบียนกติกาเดียว : สาขาไหน รับ / คืน พาเลทชนิดไหน กับคู่ค้ารายไหนได้
 *
 * เดิมกติกาคืนซีโน่เขียนไว้ 4 ที่ไม่ตรงกัน (constants = ทุกสาขา · ฟอร์ม = 6 สาขา · hook = NW เท่านั้น · หน้าทางลัด = ไม่ตรวจ)
 * ตอนนี้ทุกหน้าต้องเรียกฟังก์ชันในไฟล์นี้ และค่าอยู่ที่ branchRestriction ใน constants.ts ที่เดียว
 *
 * ค่าที่ใช้ตรงกับที่ทีมทำจริง (ตรวจข้อมูลจริง 2 ธ.ค. 69) และที่คุณเท็นตัดสินไว้ (28 ต.ค. 69 : คืนซีโน่ที่ NW · CM · KPP · PLK · MS)
 */
import { EXTERNAL_PARTNERS, BRANCHES } from '../constants';
import { Partner, PalletId } from '../types';

export type Direction = 'IN' | 'OUT';

/** พาเลทที่ใช้หมุนเวียนภายในเท่านั้น รับ / ส่งกับคู่ค้าไม่ได้ */
export const INTERNAL_ONLY_PALLETS: PalletId[] = ['general', 'plastic_circular', 'cargo_net'];

/** คลังภายใน ทำรายการกับคู่ค้าไม่ได้ */
const NO_PARTNER_BRANCHES = ['maintenance_stock', 'scrap_stock'];

export const findPartner = (id: string): Partner | undefined => EXTERNAL_PARTNERS.find(p => p.id === id);
export const isPartnerId = (id: string): boolean => !!findPartner(id);
export const isBranch = (id: string): boolean => BRANCHES.some(b => b.id === id);

/** สาขานี้ทำรายการทิศนี้กับคู่ค้ารายนี้ได้หรือไม่ (ไม่ดูชนิดพาเลท) */
export const isPartnerAllowedAtBranch = (partnerId: string, branchId: string, direction: Direction): boolean => {
    const p = findPartner(partnerId);
    if (!p) return false;
    if (NO_PARTNER_BRANCHES.includes(branchId)) return false;
    const r = direction === 'IN' ? p.branchRestriction?.in : p.branchRestriction?.out;
    if (r === undefined || r === 'all') return true;
    if (r === 'none') return false;
    return r.includes(branchId);
};

/** คู่ค้ารายนี้ใช้พาเลทชนิดนี้ได้หรือไม่ */
export const isPalletAllowedForPartner = (partnerId: string, palletId: PalletId): boolean => {
    const p = findPartner(partnerId);
    if (!p) return false;
    if (INTERNAL_ONLY_PALLETS.includes(palletId)) return false;
    return !p.allowedPallets?.length || p.allowedPallets.includes(palletId);
};

/** รายชื่อคู่ค้าที่แสดงในฟอร์มของสาขานี้ */
export const partnersForBranch = (branchId: string, direction: Direction): Partner[] =>
    EXTERNAL_PARTNERS.filter(p => isPartnerAllowedAtBranch(p.id, branchId, direction));

const branchName = (id: string) => BRANCHES.find(b => b.id === id)?.name || id;
const palletLabel = (id: string) => id;

/**
 * ตรวจรายการเคลื่อนย้ายทั้งใบก่อนบันทึก
 * @returns ข้อความผิดพลาดภาษาไทย หรือ null เมื่อทำได้
 */
export const checkMovement = (m: { source: string; dest: string; palletIds: PalletId[] }): string | null => {
    const srcPartner = isPartnerId(m.source);
    const dstPartner = isPartnerId(m.dest);
    if (srcPartner && dstPartner) return 'ต้นทางและปลายทางเป็นคู่ค้าทั้งคู่ไม่ได้';
    if (m.source === m.dest) return 'ต้นทางและปลายทางต้องไม่ใช่ที่เดียวกัน';
    if (!srcPartner && !isBranch(m.source)) return `ไม่รู้จักต้นทาง ${m.source}`;
    if (!dstPartner && !isBranch(m.dest)) return `ไม่รู้จักปลายทาง ${m.dest}`;
    if (!srcPartner && !dstPartner) return null; // โอนระหว่างสาขา / คลัง
    const partnerId = srcPartner ? m.source : m.dest;
    const branchId = srcPartner ? m.dest : m.source;
    const direction: Direction = srcPartner ? 'IN' : 'OUT';
    const p = findPartner(partnerId)!;
    if (!isPartnerAllowedAtBranch(partnerId, branchId, direction)) {
        const r = direction === 'IN' ? p.branchRestriction?.in : p.branchRestriction?.out;
        const where = Array.isArray(r) ? r.map(branchName).join(', ') : 'ไม่มีสาขาที่ทำได้';
        return `${direction === 'IN' ? 'รับเข้าจาก' : 'คืน / จ่ายให้'} ${p.name} ทำได้ที่ : ${where}`;
    }
    const bad = m.palletIds.find(id => !isPalletAllowedForPartner(partnerId, id));
    if (bad) {
        return INTERNAL_ONLY_PALLETS.includes(bad)
            ? 'พาเลททั่วไป / พลาสติก / ตาข่าย ใช้โอนภายในเท่านั้น รับ / ส่งกับคู่ค้าไม่ได้'
            : `${p.name} ไม่ใช้พาเลทชนิด ${palletLabel(bad)}`;
    }
    return null;
};

// ซีโน่รับเข้าที่ NW : เลิกบันทึก "คืนซีโน่อัตโนมัติ" (-AUTO) แล้ว (คุณเท็นเลือก 10 ธ.ค. 69 แทน D2 เดิม)
// เหตุผล : ไม่ใช่การคืนจริง → ยอดค้างซีโน่ลดเกินจริงจนเป็นบวก และสต็อก NW ขาดจนทีมต้องเพิ่มยอดด้วยมือทุกเดือน
// แถว -AUTO เก่ายังอยู่ในประวัติ / ยังยกเลิกคู่กับใบต้นทางได้ (stockMutation.createCancelMutator)

/** ทิศทางของใบ : branch→branch = โอน (รอรับ) · เกี่ยวกับคู่ค้า = เสร็จทันที */
export const movementStatus = (source: string, dest: string): 'PENDING' | 'COMPLETED' =>
    isBranch(source) && isBranch(dest) ? 'PENDING' : 'COMPLETED';

/** prefix เลขเอกสาร */
export const docPrefix = (type: string, source: string, dest: string): string => {
    if (type === 'ADJUST') return 'ADJ';
    if (type === 'MAINTENANCE') return 'MNT';
    if (type === 'SCRAP_SALE' || type === 'SCRAP_DISCARD') return 'SCR';
    const s = isBranch(source), d = isBranch(dest);
    if (s && d) return 'INT';
    return !s && d ? 'EXT-IN' : 'EXT-OUT';
};
