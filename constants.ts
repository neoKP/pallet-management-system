import { PalletType, Branch, Partner, Stock, Transaction, User } from './types';

export const PALLET_TYPES: PalletType[] = [
  { id: 'loscam_red', name: 'Loscam (สีแดง)', color: 'bg-red-600', isRental: true, material: 'wood' },
  { id: 'loscam_yellow', name: 'Loscam (สีเหลือง)', color: 'bg-yellow-400', isRental: false, material: 'wood' },
  { id: 'loscam_blue', name: 'Loscam (สีฟ้า)', color: 'bg-blue-400', isRental: false, material: 'wood' },
  { id: 'hiq', name: 'HI-Q', color: 'bg-orange-500', isRental: false, material: 'wood' },
  { id: 'general', name: 'พาเลทหมุนเวียน (ไม้/คละสี)', color: 'bg-gray-400', isRental: false, material: 'wood' },
  { id: 'plastic_circular', name: 'พาเลทพลาสติก (หมุนเวียน)', color: 'bg-teal-500', isRental: false, material: 'plastic' },
  { id: 'cargo_net', name: 'ตาข่ายคลุมสินค้า (Cargo Net)', color: 'bg-indigo-500', isRental: false, material: 'net' },
];

export const BRANCHES: Branch[] = [
  { id: 'hub_nw', name: 'ศูนย์ฯ NW (Hub)', type: 'HUB' },
  { id: 'sai3', name: 'สาขาพุทธมณฑลสาย 3', type: 'BRANCH' },
  { id: 'kpp', name: 'สาขากำแพงเพชร', type: 'BRANCH' },
  { id: 'plk', name: 'สาขาพิษณุโลก', type: 'BRANCH' },
  { id: 'cm', name: 'สาขาเชียงใหม่', type: 'BRANCH' },
  { id: 'ekp', name: 'EKP', type: 'BRANCH' },
  { id: 'ms', name: 'สาขาแม่สอด', type: 'BRANCH' },
  // สาขาเชียงราย (เชียงราย + พะเยา) เปิด 2 ธ.ค. 69 · ไม่ได้สิทธิ์คู่ค้าแทน EKP (คุณเท็นตัดสิน 28 ต.ค. 69)
  { id: 'cri', name: 'สาขาเชียงราย', type: 'BRANCH' },
  { id: 'maintenance_stock', name: 'คลังซ่อมบำรุง (Maintenance Stock)', type: 'BRANCH' },
  { id: 'scrap_stock', name: 'คลังซาก (Scrap Stock)', type: 'BRANCH' },
];

export const EXTERNAL_PARTNERS: Partner[] = [
  { id: 'neo_corp', name: 'บ. นีโอ คอร์ปอเรท', type: 'customer', allowedPallets: ['loscam_red'], rentalFee: 0, gracePeriod: 0, branchRestriction: { in: 'all', out: 'none' } },
  // หน้าซีโน่ : แสดงเฉพาะยอด "นีโอสยามต้องคืน" (คุณเท็นอนุญาตเปิด 11 ธ.ค. 69)
  //   ยอดตั้งต้นจากทีม 10 ธ.ค. 69 : ADJ-20261210-004 แดง -656 · ADJ-20261210-005 ฟ้า -185 (ล้างยอดคืนอัตโนมัติ -AUTO ที่นับซ้ำ)
  //   11 ธ.ค. 69 10:46 ตรวจกับฐานจริง (/transactions ทั้งหมด อ่านด้วยกุญแจเซิร์ฟเวอร์) : ยอดระบบ แดง -660 = -656 + เอกสาร 4 ใบหลังลงยอด (-4)
  //   · ฟ้า -189 = -185 + (-4) · ไม่มีแถว -AUTO ใหม่ตั้งแต่ขึ้นเว็บ bc2d5c6 · ไม่มีเอกสารลงย้อนหลังก่อนวันตั้งยอด
  //   portalReconciledAt = วันกระทบยอด แสดงใต้ยอดบนหน้าซีโน่ (ประวัติที่ซีโน่เห็นไม่มีใบปรับยอด)
  //   ความหมายยอด (คุณเท็นยืนยัน 10 ธ.ค. 69) : ยอดติดลบ = นีโอสยามยืมอยู่ / ต้องคืน · คืนแล้วหนี้ลด
  //   portalBalanceOnly = แสดงเฉพาะยอดที่ต้องคืน ไม่แสดงรวมส่ง/คืน/อายุค้าง · ประวัติเฉพาะเอกสารจริง (ไม่มีปรับยอด / -AUTO)
  //   คืนซีโน่ได้ที่ NW · เชียงใหม่ · กำแพงเพชร · พิษณุโลก · แม่สอด (คุณเท็นตัดสิน 28 ต.ค. 69 · สาย 3 คืนไม่ได้ · EKP เลิกแล้ว)
  { id: 'sino', name: 'บ. ซีโน-แปซิฟิค', type: 'provider', allowedPallets: ['loscam_red', 'loscam_blue'], rentalFee: 1.0, gracePeriod: 10, branchRestriction: { in: 'all', out: ['hub_nw', 'cm', 'kpp', 'plk', 'ms'] }, portalShowTotals: true, portalBalanceOnly: true, portalReconciledAt: '2026-12-10' },
  // ล่ำสูง : รับเข้าเฉพาะสาย 3 · คืนได้ที่สาย 3 และ NW (ตรงกับฟอร์มเดิมและข้อมูลจริง 2 ธ.ค. 69 : รับเข้า 378 ครั้งที่สาย 3 เท่านั้น)
  { id: 'lamsoon', name: 'บ. ล่ำสูง', type: 'provider', allowedPallets: ['loscam_red'], branchRestriction: { in: ['sai3'], out: ['sai3', 'hub_nw'] } },
  { id: 'ufc', name: 'บ. UFC', type: 'provider', allowedPallets: ['loscam_red', 'loscam_blue'], branchRestriction: { in: ['sai3'], out: ['sai3'] } },
  { id: 'loxley', name: 'บ. Loxley', type: 'provider', allowedPallets: ['loscam_red', 'loscam_blue', 'loscam_yellow'], branchRestriction: { in: ['sai3'], out: ['sai3'] } },
  { id: 'kopee', name: 'บ. โคพี่', type: 'provider', allowedPallets: ['loscam_red'], branchRestriction: { in: ['sai3'], out: ['sai3'] } },
  { id: 'loscam_wangnoi', name: 'Loscam วังน้อย', type: 'provider', allowedPallets: ['loscam_red'], rentalFee: 1.4, gracePeriod: 0, mappingName: 'บ. นีโอ คอร์ปอเรท', branchRestriction: { in: 'none', out: ['hub_nw'] } },
  // HI-Q: เดิมทำได้เฉพาะสาย 3 ต่อมาเปิดให้ศูนย์ฯ นครสวรรค์ (hub_nw) รับเข้า-จ่ายออกได้ด้วย
  { id: 'hiq_th', name: 'HI-Q', type: 'provider', allowedPallets: ['hiq'], branchRestriction: { in: ['sai3', 'hub_nw'], out: ['sai3', 'hub_nw'] } },
];

export const INITIAL_STOCK: Stock = {
  hub_nw: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  sai3: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  kpp: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  plk: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  cm: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  ekp: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  ms: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  cri: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  maintenance_stock: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
  scrap_stock: { loscam_red: 0, loscam_yellow: 0, loscam_blue: 0, hiq: 0, general: 0, plastic_circular: 0, cargo_net: 0 },
};

/**
 * Modern Business Logic v2.0.0
 * Automation Rules
 */
export const AUTOMATION_RULES = {
  sai3: {
    partnersWithAutoFlow: ['lamsoon', 'ufc', 'loxley', 'kopee', 'hiq_th'],
    action: 'AUTO_FLOW', // Auto Receive & Dispatch at Sai 3 only
  },
  allBranches: {
    partnersWithAutoFlow: ['sino'], // Sino auto-confirm OUT at all branches
  },
  hub_nw: { // Nakhon Sawan Hub
    // จ่ายออกให้คู่ค้าเหล่านี้จากนครสวรรค์ ยืนยันอัตโนมัติเหมือนสาย 3
    partnersWithAutoFlow: ['hiq_th'],
    // Loscam Main (neo_corp/loscam_wangnoi) - NO auto-transaction, manual process only
    sino: {
      provider: 'sino',
      autoReceiveAt: 'hub_nw',
      autoDispatchAs: 'sino'
    }
  }
};

export const RENTAL_FREE_DAYS = 10;

export const INITIAL_TRANSACTIONS: Transaction[] = [];

export const AUTHORIZED_USERS: User[] = [
  { username: 'admin', role: 'ADMIN', name: 'System Administrator' },
  { username: 'user_nw', role: 'USER', branchId: 'hub_nw', name: 'Operator - Hub NW' },
  { username: 'user_sai3', role: 'USER', branchId: 'sai3', name: 'Staff - Sai 3 (BKK)' },
  { username: 'user_cm', role: 'USER', branchId: 'cm', name: 'Staff - Chiang Mai' },
  { username: 'user_kpp', role: 'USER', branchId: 'kpp', name: 'Staff - Kamphaeng Phet' },
  { username: 'user_plk', role: 'USER', branchId: 'plk', name: 'Staff - Phitsanulok' },
  { username: 'user_ekp', role: 'USER', branchId: 'ekp', name: 'Staff - EKP' },
  { username: 'user_ms', role: 'USER', branchId: 'ms', name: 'Staff - Mae Sot' },
  { username: 'user_cri', role: 'USER', branchId: 'cri', name: 'Staff - Chiang Rai' },
  { username: 'user_maintenance', role: 'USER', branchId: 'maintenance_stock', name: 'Staff - Maintenance' },
  // ผู้ใช้คู่ค้า (คนนอกบริษัท) — ดูอย่างเดียว เฉพาะข้อมูลคู่ค้าตัวเอง
  // รายชื่อนี้ใช้แสดงในหน้า Login เท่านั้น — สิทธิ์จริงมาจากบัตรผ่าน Firebase (สร้างด้วย scripts/firebase-accounts.ts)
  { username: 'user_sino', role: 'PARTNER', partnerId: 'sino', name: 'คู่ค้า - บ. ซีโน-แปซิฟิค (ดูอย่างเดียว)' },
];

export const VEHICLE_TYPES = [
  { id: '4w', name: 'รถ 4 ล้อ' },
  { id: '6w', name: 'รถ 6 ล้อ' },
  { id: '10w', name: 'รถ 10 ล้อ' },
  { id: 'trailer', name: 'รถเทรลเลอร์' },
  { id: 'truck_trailer', name: 'รถพ่วง แม่ลูก' },
  { id: 'container', name: 'รถตู้คอนเทนเนอร์' },
];

export const DEFAULT_THRESHOLDS: any = {
  hub_nw: {
    loscam_red: { min: 100, max: 500 },
    loscam_blue: { min: 10, max: 100 },
  },
  sai3: {
    loscam_red: { min: 50, max: 300 },
  }
};
