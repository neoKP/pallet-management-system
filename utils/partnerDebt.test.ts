import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { Transaction } from '../types';
import { splitProviderBalances, partnerAdjustSignError } from './partnerDebt';
import { getAgingRentalAnalysis } from '../services/analyticsService';

let nextId = 1;
const tx = (p: Partial<Transaction>): Transaction => ({
    id: nextId++, date: '2026-12-01T03:00:00.000Z', docNo: `D-${nextId}`, type: 'IN', status: 'COMPLETED',
    source: 'sino', dest: 'hub_nw', palletId: 'loscam_red', qty: 0, ...p,
} as Transaction);

describe('หน้ารายงาน : แยกยอดคู่ค้า ยืมอยู่ (ติดลบ) / คืนเกิน (บวก)', () => {
    it('ยอดติดลบ = ยอดยืม (ต้องคืน) เป็นจำนวนบวก', () => {
        const r = splitProviderBalances([
            tx({ source: 'sino', dest: 'hub_nw', qty: 700 }),
            tx({ type: 'OUT', source: 'hub_nw', dest: 'sino', qty: 44 }),
        ], ['sino'], ['loscam_red']);
        expect(r.owed).toEqual([{ partnerId: 'sino', name: expect.any(String), palletId: 'loscam_red', qty: 656 }]);
        expect(r.overReturned).toEqual([]);
    });

    it('ยอดบวก (คืนเกินในระบบ) ไม่นับเป็นยอดยืม — แยกไว้ให้ตรวจ', () => {
        const r = splitProviderBalances([
            tx({ source: 'sino', dest: 'hub_nw', qty: 100 }),
            tx({ type: 'OUT', source: 'hub_nw', dest: 'sino', qty: 300 }),
        ], ['sino'], ['loscam_red']);
        expect(r.owed).toEqual([]);
        expect(r.overReturned.map(d => d.qty)).toEqual([200]);
    });

    it('ใบปรับยอดลดยอดคู่ค้า (source = คู่ค้า) ทำให้ยอดยืมเพิ่ม · ยอด 0 / คู่ค้าไม่รู้จัก / รายการยกเลิก ไม่แสดง', () => {
        const r = splitProviderBalances([
            tx({ type: 'ADJUST', source: 'sino', dest: 'SYSTEM_ADJUSTMENT', palletId: 'loscam_blue', qty: 185 }),
            tx({ source: 'lamsoon', dest: 'hub_nw', qty: 5, status: 'CANCELLED' }),
        ], ['sino', 'lamsoon', 'no_such_partner'], ['loscam_red', 'loscam_blue']);
        expect(r.owed.map(d => [d.partnerId, d.palletId, d.qty])).toEqual([['sino', 'loscam_blue', 185]]);
        expect(r.overReturned).toEqual([]);
    });

    it('Loscam บัญชีหลัก (loscam_wangnoi) อยู่ในทะเบียนคู่ค้า → ยอดยืม / คืนเกินแสดงครบ', () => {
        const r = splitProviderBalances([
            tx({ source: 'neo_corp', dest: 'hub_nw', qty: 600 }),
            tx({ type: 'OUT', source: 'hub_nw', dest: 'loscam_wangnoi', qty: 49 }),
        ], ['loscam_wangnoi'], ['loscam_red']);
        expect(r.owed.map(d => [d.partnerId, d.qty])).toEqual([['loscam_wangnoi', 551]]);
    });

    it('ปรับยอดคู่ค้าที่เรายืมมาเป็นบวก = ห้าม (กันพิมพ์ยอดค้างเป็นบวก) · 0 / ติดลบ / ลูกค้า ผ่าน', () => {
        expect(partnerAdjustSignError('sino', 500)).toMatch(/ติดลบ/);
        expect(partnerAdjustSignError('loscam_wangnoi', 1)).toMatch(/ติดลบ/);
        expect(partnerAdjustSignError('sino', -656)).toBeNull();
        expect(partnerAdjustSignError('sino', 0)).toBeNull();
        expect(partnerAdjustSignError('hub_nw', 500)).toBeNull(); // สาขา ไม่ใช่คู่ค้า
    });

    it('อายุค้าง / ขั้นราคาเช่า : ยอดคู่ค้าเป็นบวก (คืนเกิน) ไม่นับเป็นยอดยืม', () => {
        // Loscam หลัก : รับ 0 คืน 2,500 → ยอด +2,500 ต้องไม่ลดขั้นราคาเป็น 1.19
        const a = getAgingRentalAnalysis([
            tx({ type: 'OUT', source: 'hub_nw', dest: 'loscam_wangnoi', qty: 2500 }),
        ], new Date('2026-12-10T00:00:00Z'));
        expect(a.partnerSummaries['loscam_wangnoi_loscam_red'].openQty).toBe(2500);
        expect(a.partnerSummaries['loscam_wangnoi_loscam_red'].currentRate).toBe(1.40);
    });

    it('หน้ารายงานใช้ตัวแยกนี้ ไม่ใช้ Math.abs กับยอดคู่ค้าฝั่งผู้ให้เช่าแล้ว', () => {
        const src = readFileSync(resolve(__dirname, '../components/reports/PalletReportTab.tsx'), 'utf8');
        const start = src.indexOf('group.providerPartners'), end = src.indexOf('const totalCustomerDebt');
        expect(start).toBeGreaterThan(0);
        expect(end).toBeGreaterThan(start);
        const provider = src.slice(start, end);
        expect(src).toContain('splitProviderBalances(transactions, group.providerPartners, group.pallets)');
        expect(provider).not.toContain('Math.abs');
    });
});
