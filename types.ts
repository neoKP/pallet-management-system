// Enhanced types with better type safety and documentation

/**
 * Pallet Type Identifiers
 */
export type PalletId =
  | 'loscam_red'
  | 'loscam_yellow'
  | 'loscam_blue'
  | 'hiq'
  | 'general'
  | 'plastic_circular'
  | 'cargo_net';

/**
 * Branch Identifiers
 */
export type BranchId =
  | 'hub_nw'
  | 'kpp'
  | 'plk'
  | 'cm'
  | 'ekp'
  | 'ms'
  | 'cri'
  | 'sai3'
  | 'maintenance_stock'
  | 'scrap_stock';

/**
 * Transaction Types
 */
export type TransactionType = 'IN' | 'OUT' | 'MAINTENANCE' | 'ADJUST' | 'SCRAP_SALE' | 'SCRAP_DISCARD';

/**
 * Maintenance Action Types
 */
export type MaintenanceAction = 'REPAIR_CONVERT' | 'DISCARD';

/**
 * User Role Types
 */
export type UserRole = 'ADMIN' | 'USER' | 'PARTNER';

/**
 * User Interface
 */
export interface User {
  username: string;
  role: UserRole;
  branchId?: BranchId;
  /**
   * ใช้กับ role PARTNER เท่านั้น — id ของคู่ค้าใน EXTERNAL_PARTNERS
   * ผู้ใช้คู่ค้าเห็นเฉพาะหน้าสรุปของคู่ค้ารายนี้ (ดูอย่างเดียว)
   */
  partnerId?: string;
  name: string;
}

/**
 * Pallet Type Definition
 */
export interface PalletType {
  id: PalletId;
  name: string;
  color: string;
  isRental: boolean;
  material: 'wood' | 'plastic' | 'net';
}

/**
 * Branch Definition
 */
export interface Branch {
  id: BranchId;
  name: string;
  type: 'HUB' | 'BRANCH';
}

/**
 * External Partner Definition
 */
export interface Partner {
  id: string;
  name: string;
  type: 'customer' | 'provider';
  allowedPallets: PalletId[];
  rentalFee?: number; // Daily rate after free period
  gracePeriod?: number; // Free days before billing starts
  mappingName?: string; // Display mapping (e.g., Lascam -> Neo Corporate)
  /**
   * หน้าคู่ค้า (ผู้ใช้ role PARTNER): แสดงยอดคงค้างรวม + อายุค้างหรือไม่
   * ค่าเริ่มต้น = ไม่แสดง (เห็นแค่ประวัติรับ-คืนรายใบ)
   * เปิดเป็น true หลังทีมกระทบยอดกับคู่ค้ารายนั้นแล้วเท่านั้น
   */
  portalShowTotals?: boolean;
  /**
   * หน้าคู่ค้า: แสดงเฉพาะ "ยอดที่ต้องคืน" (ไม่แสดงรวมส่งให้ / คืนแล้ว / อายุค้าง)
   * ใช้เมื่อยอดในระบบถูกทีมปรับให้ตรงของจริงเป็นระยะ ตัวเลขส่วนประกอบจึงบวกลบไม่ตรงยอด
   */
  portalBalanceOnly?: boolean;
  /**
   * หน้าคู่ค้า: วันที่กระทบยอดร่วมกับคู่ค้าล่าสุด (YYYY-MM-DD) — แสดงใต้ยอดว่า
   * "ยอดคิดจากยอดคงค้างที่กระทบร่วมกัน ณ วันนั้น บวกเอกสารรับ-คืนหลังจากนั้น"
   * (ประวัติที่คู่ค้าเห็นไม่มีใบปรับยอด จึงบวกลบเอกสารบนจอให้ได้ยอดเองไม่ได้)
   */
  portalReconciledAt?: string;
  branchRestriction?: {
    in: 'all' | 'none' | string[];  // Branches allowed for IN transactions
    out: 'all' | 'none' | string[]; // Branches allowed for OUT transactions
  };
}

/**
 * Transaction Record
 */
export interface Transaction {
  id: number;
  date: string;
  docNo: string; // Document Number
  type: TransactionType;
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED';
  source: string;
  dest: string;
  palletId: PalletId;
  qty: number;
  note?: string;
  action?: MaintenanceAction;
  targetPallet?: PalletId;
  noteExtended?: string;
  qtyRepaired?: number;
  scrapRevenue?: number;
  carRegistration?: string;
  vehicleType?: string;
  driverName?: string;
  transportCompany?: string;
  referenceDocNo?: string;
  receivedAt?: string;
  originalPalletId?: PalletId;
  originalQty?: number;
  display_source?: string; // Virtual mapping for documents
  display_dest?: string;   // Virtual mapping for documents
  previousQty?: number;     // For audit log in adjustments
  adjustedBy?: string;     // User who performed the adjustment
  isInitial?: boolean;      // Mark as initial balance setup

  /**
   * รายละเอียดการเคลื่อนไหวสต็อกของงานซ่อมบำรุง (เก็บเพื่อให้ยกเลิกเอกสารแล้วย้อนได้ครบ)
   *
   * เอกสาร MAINTENANCE หนึ่งใบกระทบสต็อกหลายช่องพร้อมกัน (หักของเข้าซ่อม
   * บวกของที่ซ่อมเสร็จ ย้ายของเสียเข้าคลังซาก) แต่ Transaction มีช่อง
   * palletId/qty ได้ชุดเดียว จึงต้องเก็บส่วนที่เหลือไว้ที่นี่
   * ถ้าไม่มีข้อมูลนี้ การยกเลิกจะย้อนได้ไม่ครบและทำให้สต็อกเพี้ยน
   */
  maintenanceItems?: { palletId: PalletId; qty: number }[];  // ของที่นำเข้าซ่อม (หักจากสาขา)
  scrapAllocations?: { palletId: PalletId; qty: number }[];  // ของเสียที่ย้ายเข้าคลังซาก

  // ---- ใครทำ / เมื่อไร (แผนพัฒนา ระยะ 1 · 2 ธ.ค. 69) — รายการเก่าไม่มีช่องเหล่านี้ ----
  createdAt?: string;        // เวลาบันทึกจริง (date = วันที่เอกสาร ซึ่งเลือกย้อนหลังได้ตามสิทธิ์)
  createdBy?: string;        // บัญชีที่ล็อกอิน
  createdByName?: string;    // ชื่อคนกด (รหัสสาขาใช้ร่วมกัน)
  receivedBy?: string;
  receivedByName?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelledByName?: string;
  cancelReason?: string;
  /** รหัสของการกดบันทึกครั้งนั้น กันบันทึกซ้ำเมื่อเน็ตสะดุดแล้วระบบลองใหม่ */
  clientKey?: string;
  /** ใบคืนซีโน่อัตโนมัติ : เลขใบรับต้นทาง */
  autoOf?: string;

  // ---- ส่วนต่างรอตรวจสอบ (รับไม่ครบ / เกิน / ผิดชนิด) ----
  difKind?: 'SHORT' | 'OVER' | 'OVER_FROM_SOURCE';
  difOf?: string;      // เลขเอกสารที่รับ
  difFrom?: string;    // ต้นทางเดิม
  difTo?: string;      // ปลายทางเดิม
  difStatus?: 'OPEN' | 'CLOSED';
  difResolution?: 'LOST' | 'RETURN_SOURCE' | 'FOUND_DEST' | 'ACCEPT' | 'FROM_SOURCE';
  difReason?: string;
  difClosedAt?: string;
  difClosedBy?: string;
  difClosedByName?: string;
}

/**
 * Stock State Type
 * Maps each branch to its pallet inventory
 */
export type Stock = Record<BranchId, Record<PalletId, number>>;

/**
 * AI Chat Message
 */
export interface ChatMessage {
  role: 'user' | 'bot';
  text: string;
  timestamp?: string;
  links?: GroundingLink[];
}

/**
 * Grounding Link from AI Response
 */
export interface GroundingLink {
  web?: {
    uri: string;
    title: string;
  };
}

/**
 * Stock Alert Thresholds
 */
export interface StockThreshold {
  min: number;
  max: number;
}

export type BranchThresholds = Record<BranchId, Partial<Record<PalletId, StockThreshold>>>;

/**
 * โหมดตรวจนับสต็อก — ปิดรับการบันทึกชั่วคราวเพื่อให้ยอดในระบบนิ่งระหว่างนับของจริง
 * เก็บที่ config/countFreeze และหมดอายุเองเมื่อเลยเวลา until
 */
export interface CountFreeze {
  active: boolean;
  startedAt: string; // ISO
  until: string;     // ISO — เลยเวลานี้ถือว่าเปิดระบบแล้ว
  by: string;        // ผู้เปิดโหมด
  note?: string;
}

/**
 * System Config (config node)
 */
export interface SystemConfig {
  telegramChatId: string;
  countFreeze?: CountFreeze | null;
  /** รายชื่อพนักงานต่อสาขา ให้เลือกเป็น "ผู้ทำรายการ" (D4) — ว่าง = พิมพ์ชื่อเอง */
  staffNames?: Record<string, string[]>;
}

/**
 * Form State for Movement
 */
export interface MovementFormState {
  type: TransactionType;
  target: string;
  pallet: PalletId;
  qty: string;
}

/**
 * Batch Maintenance Data
 */
export interface BatchMaintenanceData {
  items: { palletId: PalletId; qty: number }[];
  fixedQty: number;
  scrappedQty: number;
  note: string;
  targetPalletId?: PalletId;
  scrapRevenue?: number;
}

/**
 * API Response Wrapper
 */
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/**
 * Loading State Type
 */
export type LoadingState = 'idle' | 'loading' | 'success' | 'error';

/**
 * Error Type
 */
export interface AppError {
  code: string;
  message: string;
  details?: unknown;
}

/**
 * Pallet Request Status Type
 */
export type PalletRequestStatus = 'PENDING' | 'APPROVED' | 'SHIPPED' | 'REJECTED';

/**
 * Pallet Request Type
 * PUSH: Requester sends pallets to Target
 * PULL: Requester requests pallets FROM Target
 */
export type PalletRequestType = 'PUSH' | 'PULL';

/**
 * Pallet Request Interface
 */
export interface PalletRequest {
  id: string;
  date: string;
  requestNo: string;
  branchId: BranchId; // Store branch that requested
  items: { palletId: PalletId; qty: number }[];
  purpose: string; // e.g., "ส่งคืนลำสูง"
  priority: 'NORMAL' | 'URGENT';
  status: PalletRequestStatus;
  requestType: PalletRequestType;
  targetBranchId?: string; // Specify destination (e.g., Lum Soon, Sino, CM)
  note?: string;
  processDocNo?: string; // Links to the OUT transaction once processed
}