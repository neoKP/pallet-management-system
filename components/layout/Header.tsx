import React, { useMemo } from 'react';
import { LogOut, Warehouse, ChevronDown, ScanLine, CircleUserRound, ChevronLeft, Bell } from 'lucide-react';
import { useStock } from '../../contexts/StockContext';
import type { MovementJob } from '../movements/MovementTab';
import { BranchId, User } from '../../types';
import { BRANCHES } from '../../constants';

interface HeaderProps {
    activeTab: 'home' | 'inventory' | 'dashboard' | 'record' | 'maintenance' | 'settings' | 'analytics' | 'history' | 'scrapsales' | 'report';
    currentUser: User;
    selectedBranch: BranchId | 'ALL';
    setSelectedBranch: (branch: BranchId | 'ALL') => void;
    canViewAll: boolean;
    handleLogout: () => void;
    setIsScannerOpen: (open: boolean) => void;
    onHome?: () => void;
    movementJob?: MovementJob;
    onLate?: () => void;
}

const TITLES: Record<HeaderProps['activeTab'], { title: string; sub: string }> = {
    home: { title: 'หน้าแรก', sub: 'งานรอทำของสาขา' },
    inventory: { title: 'ยอดพาเลทคงเหลือ', sub: 'ยอดแยกชนิด · ระหว่างทาง · ใบค้างรับ' },
    dashboard: { title: 'แดชบอร์ด', sub: 'ภาพรวมสต็อกและความเคลื่อนไหว' },
    record: { title: 'รับ - ส่งพาเลท', sub: '1 งาน 1 หน้า · ปลายทางต้องกดรับ · เลขใบออกตอนบันทึก' },
    maintenance: { title: 'ซ่อมบำรุง', sub: 'ส่งซ่อม · บันทึกผลซ่อม · ส่งกลับสาขา' },
    settings: { title: 'ตั้งค่าระบบ', sub: 'ชนิดพาเลท · สาขา · ผู้ทำรายการ · ปรับยอด' },
    analytics: { title: 'วิเคราะห์', sub: 'ผลการดำเนินงาน' },
    history: { title: 'เอกสาร / ประวัติ', sub: 'ทุกรายการพร้อมผู้ทำ · ยกเลิกต้องมีเหตุผล' },
    scrapsales: { title: 'ขายซาก', sub: 'พาเลทเสียที่ซ่อมไม่ได้' },
    report: { title: 'รายงานพาเลท', sub: 'ยอดรายสาขา · ยอดค้างคู่ค้า' },
};

/**
 * แถบบน — ธีมเดียวทั้งระบบตามโลโก้ (D9 · แบบ W1 / M1)
 * พื้นน้ำเงินไล่สี + เส้นทองด้านล่าง · ชื่อหน้าเป็นภาษาไทย · ชิปสาขาสีขาว · ปุ่มสแกนสีทอง
 */
const Header: React.FC<HeaderProps> = ({ activeTab, currentUser, selectedBranch, setSelectedBranch, canViewAll, handleLogout, setIsScannerOpen, onHome, movementJob, onLate }) => {
    const JOB_TITLES: Partial<Record<MovementJob, { title: string; sub: string }>> = {
        receive: { title: 'รับของเข้า', sub: 'สแกน QR หรือเลือกใบรอรับ · ส่วนต่างไป "รอตรวจสอบ"' },
        send: { title: 'ส่งไปสาขาอื่น', sub: '1 งาน 1 หน้า · ปลายทางต้องกดรับ · เลขใบออกตอนบันทึก' },
        partnerIn: { title: 'รับจากคู่ค้า', sub: 'แสดงเฉพาะคู่ค้าที่สาขานี้รับได้' },
        partnerOut: { title: 'คืนคู่ค้า', sub: 'แสดงเฉพาะคู่ค้า / จุดคืนที่กติกาอนุญาต' },
        requests: { title: 'ใบขอพาเลท', sub: 'ขอให้ส่ง / ขอให้มาเก็บ' },
    };
    const t = (activeTab === 'record' && movementJob && JOB_TITLES[movementJob]) || TITLES[activeTab] || TITLES.home;
    // กระดิ่ง (แบบ W1) : ใบที่ส่งออกจากสาขานี้แล้วปลายทางยังไม่รับเกิน 24 ชม.
    const { transactions } = useStock();
    const lateCount = useMemo(() => {
        const docs = new Set<string>();
        const now = Date.now();
        transactions.forEach(x => {
            if (!x || x.status !== 'PENDING' || x.difKind) return;
            if (selectedBranch !== 'ALL' && x.source !== selectedBranch) return;
            if (now - Date.parse(x.createdAt || x.date) > 24 * 3600 * 1000) docs.add(`${x.docNo}|${x.date}|${x.source}`);
        });
        return docs.size;
    }, [transactions, selectedBranch]);
    const branchName = selectedBranch === 'ALL' ? 'ทุกสาขา' : (BRANCHES.find(b => b.id === selectedBranch)?.name || selectedBranch);

    const branchControl = canViewAll ? (
        <div className="relative min-w-0 flex-1 md:flex-none">
            <Warehouse size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#0B1F5E] pointer-events-none" />
            <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value as BranchId | 'ALL')}
                className="w-full appearance-none bg-white text-[#0B1F5E] font-semibold text-sm rounded-xl h-11 md:h-10 pl-9 pr-9 md:min-w-[220px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#F5C518]"
                aria-label="เลือกสาขา"
            >
                <option value="ALL">ทุกสาขา</option>
                {BRANCHES.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        </div>
    ) : (
        <div className="min-w-0 flex-1 md:flex-none flex items-center gap-2 bg-white text-[#0B1F5E] rounded-xl h-11 md:h-10 px-3">
            <Warehouse size={18} className="shrink-0" />
            <span className="text-sm font-semibold truncate">{branchName}</span>
        </div>
    );
    return (
        <header
            className={`sticky top-0 z-40 text-white md:border-b-[3px] md:border-[#E0A100] md:rounded-none ${activeTab === 'record' || activeTab === 'home' ? 'hidden md:block' : 'rounded-b-[22px] border-b-[3px] border-[#E0A100]'}`}
            style={{ background: 'linear-gradient(90deg, #0B1F5E 0%, #123A9C 70%, #1B4FC4 100%)' }}
        >
            {/* มือถือ (แบบ M2–M4) : ปุ่มกลับหน้าแรก + ชื่อหน้า · หน้า รับ - ส่ง วาดหัวของตัวเอง จึงซ่อนแถบนี้
                สาขาเลือกที่ชิปหน้าแรก · สแกนอยู่ที่ปุ่มทองกลางแถบล่าง */}
            {activeTab !== 'record' && (
                <div className="md:hidden px-4 pt-3 pb-4 flex items-center gap-2.5">
                    <button type="button" className="pm-back shrink-0" onClick={onHome}><ChevronLeft size={18} /> หน้าแรก</button>
                    <div className="min-w-0">
                        <div className="text-[19px] font-semibold leading-tight truncate">{t.title}</div>
                        <div className="text-[12px] text-[#C9D3EE] truncate">{branchName}</div>
                    </div>
                </div>
            )}

            {/* จอใหญ่ : แถวเดียว */}
            <div className="hidden md:flex h-[72px] px-6 items-center gap-3">
                <div className="min-w-0">
                    <div className="text-lg font-semibold leading-tight truncate">{t.title}</div>
                    <div className="text-xs text-[#B9C6EC] truncate">{t.sub}</div>
                </div>

                <div className="flex-1" />

                {branchControl}

                {/* กระดิ่ง : ใบค้างรับเกิน 24 ชม. (แบบ W1) */}
                <button type="button" onClick={onLate} className="relative w-10 h-10 rounded-xl bg-white/15 grid place-items-center cursor-pointer shrink-0"
                    title={`ใบค้างรับเกิน 24 ชม. ${lateCount} ใบ`} aria-label="แจ้งเตือน">
                    <Bell size={20} />
                    {lateCount > 0 && <span className="absolute -top-1.5 -right-1.5 bg-[#D92D20] text-white text-[11px] font-bold rounded-full px-1.5">{lateCount}</span>}
                </button>

                {/* ผู้ใช้ */}
                <div className="flex shrink-0 items-center gap-2 bg-white/10 rounded-xl h-10 pl-3 pr-1">
                    <CircleUserRound size={20} className="text-[#F5C518]" />
                    <div className="leading-tight">
                        <div className="text-sm font-semibold max-w-[140px] truncate">{currentUser.name || currentUser.username}</div>
                        <div className="text-[10px] text-[#B9C6EC]">{currentUser.role === 'ADMIN' ? 'ผู้ดูแลระบบ' : 'ผู้ใช้สาขา'}</div>
                    </div>
                    <button
                        onClick={handleLogout}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-[#C9D3EE] hover:text-white hover:bg-white/10 cursor-pointer"
                        title="ออกจากระบบ"
                        aria-label="ออกจากระบบ"
                    >
                        <LogOut size={17} />
                    </button>
                </div>
            </div>
        </header>
    );
};

export default Header;
