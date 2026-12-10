import { Transaction, PalletId } from '../types';
import { EXTERNAL_PARTNERS } from '../constants';
import { calculatePartnerBalance } from './businessLogic';

/** คู่ค้าที่เรายืมพาเลทมา (ยอดติดลบ = เรายังต้องคืน) — Loscam บัญชีหลักนับเป็นผู้ให้ยืมด้วย */
export const isBorrowFromPartner = (partnerId: string): boolean =>
    partnerId === 'loscam_wangnoi' || EXTERNAL_PARTNERS.find(p => p.id === partnerId)?.type === 'provider';

/**
 * ตรวจยอดใหม่ตอนปรับยอดคู่ค้า : คู่ค้าที่เรายืมมา ยอดต้องเป็น 0 หรือติดลบ
 * (ยอดบวก = ระบบอ่านว่าคืนเกิน ไม่นับเป็นยอดยืม — มักเกิดจากพิมพ์ยอดค้างเป็นบวก)
 * คืนข้อความผิดพลาด หรือ null ถ้าผ่าน
 */
export const partnerAdjustSignError = (partnerId: string, newQty: number): string | null =>
    isBorrowFromPartner(partnerId) && newQty > 0
        ? 'ยอดคู่ค้าที่เรายืมมาต้องเป็น 0 หรือติดลบ (ติดลบ = เรายังต้องคืน) เช่น ค้าง 500 ตัว ใส่ -500'
        : null;

export interface PartnerDebtRow {
    partnerId: string;
    name: string;
    palletId: PalletId;
    /** จำนวนตัว (บวกเสมอ) */
    qty: number;
}

/**
 * แยกยอดคู่ค้าฝั่ง "เรายืมเขามา" (provider) ตามเครื่องหมายของสูตรยอดคู่ค้า
 *   ยอดติดลบ = เรายังต้องคืน → นับเป็นยอดยืม (owed)
 *   ยอดเป็นบวก = ในระบบคืนเกินที่รับมา (เอกสารขาด / ปรับยอดไม่ครบ) → ไม่ใช่ยอดยืม ให้ตรวจเอกสาร (overReturned)
 *
 * เดิมหน้ารายงานใช้ Math.abs(ยอด) ทำให้ยอดบวกถูกนับเป็นยอดยืมด้วย
 * (ซีโน่ 10 ธ.ค. 69 ยอด +1,668 ขึ้นเป็น "ยืมมา 1,668" ทั้งที่ความจริงเป็นยอดผิดจากใบคืนอัตโนมัติ)
 */
export const splitProviderBalances = (
    transactions: Transaction[],
    partnerIds: string[],
    pallets: PalletId[]
): { owed: PartnerDebtRow[]; overReturned: PartnerDebtRow[] } => {
    const owed: PartnerDebtRow[] = [];
    const overReturned: PartnerDebtRow[] = [];
    for (const partnerId of partnerIds) {
        // ใช้ทะเบียนเดียวกับสูตรยอดคู่ค้า (calculatePartnerBalance อ่าน EXTERNAL_PARTNERS) ให้ยอดกับชื่อมาจากชุดเดียวกัน
        const partner = EXTERNAL_PARTNERS.find(p => p.id === partnerId);
        if (!partner) continue;
        for (const palletId of pallets) {
            const balance = calculatePartnerBalance(transactions, partnerId, palletId);
            if (balance < 0) owed.push({ partnerId, name: partner.name, palletId, qty: -balance });
            else if (balance > 0) overReturned.push({ partnerId, name: partner.name, palletId, qty: balance });
        }
    }
    return { owed, overReturned };
};
