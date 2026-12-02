/**
 * ชื่อ / สี ของชนิดพาเลทและสาขา สำหรับหน้าจอ (ใช้ร่วมกันทุกหน้า — แบบ M1–M5 / W1–W4)
 */
import { PalletId } from '../types';
import { BRANCHES, EXTERNAL_PARTNERS } from '../constants';

export const PALLET_DOT: Record<PalletId, string> = {
    loscam_red: '#D92D20', loscam_blue: '#2E90FA', loscam_yellow: '#F5B800', hiq: '#F97316',
    general: '#8B6B4A', plastic_circular: '#0E9F9A', cargo_net: '#667085',
};

export const PALLET_SHORT: Record<PalletId, string> = {
    loscam_red: 'Loscam แดง', loscam_blue: 'Loscam ฟ้า', loscam_yellow: 'Loscam เหลือง', hiq: 'HI-Q',
    general: 'พาเลททั่วไป', plastic_circular: 'พลาสติก', cargo_net: 'ตาข่าย',
};

/** ลำดับแสดงผล (เหมือนแบบ) */
export const PALLET_ORDER: PalletId[] = ['loscam_red', 'loscam_blue', 'loscam_yellow', 'hiq', 'general', 'plastic_circular', 'cargo_net'];

const BRANCH_SHORT: Record<string, string> = {
    hub_nw: 'ศูนย์ NW', sai3: 'สาย 3', kpp: 'กำแพงเพชร', plk: 'พิษณุโลก', cm: 'เชียงใหม่', ms: 'แม่สอด', cri: 'เชียงราย',
    ekp: 'EKP', maintenance_stock: 'คลังซ่อม', scrap_stock: 'คลังซาก',
};

/** รหัสระบบที่ไม่ใช่สาขา / คู่ค้า — แสดงเป็นคำไทย (ห้ามโชว์รหัสดิบให้ผู้ใช้) */
const SYSTEM_PLACE: Record<string, string> = {
    DIFF_PENDING: 'รอตรวจสอบ', SYSTEM_ADJUSTMENT: 'ปรับยอด', ADJUSTMENT: 'ปรับยอด', SYSTEM: 'ระบบ',
    SOLD: 'ขายแล้ว', DISCARDED: 'ทิ้ง / ทำลาย',
};

/** ชื่อสั้นของสาขา / คู่ค้า (ใช้บนชิปและการ์ด) */
export const placeShort = (id: string): string =>
    SYSTEM_PLACE[id] || BRANCH_SHORT[id] || EXTERNAL_PARTNERS.find(p => p.id === id)?.name || BRANCHES.find(b => b.id === id)?.name || id;

/** ชื่อเต็ม */
export const placeName = (id: string): string =>
    SYSTEM_PLACE[id] || BRANCHES.find(b => b.id === id)?.name || EXTERNAL_PARTNERS.find(p => p.id === id)?.name || id;

/** วันที่ / เวลาแบบไทย เช่น "1 ธ.ค. 2569 16:51" */
export const thaiDateTime = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.';
};
