import React, { useMemo } from 'react';
import {
    House, ScanLine, Send, PackagePlus, Undo2, Wrench, Hand, Boxes, CircleAlert, History, ChartColumn, FileBarChart2,
    Settings, ChevronLeft, ChevronRight, Trash2,
} from 'lucide-react';
import { BranchId, User } from '../../types';
import { useStock } from '../../contexts/StockContext';
import { pendingDocsFor } from '../movements/v2/ReceiveJob';
import type { MovementJob } from '../movements/MovementTab';

type Tab = 'home' | 'inventory' | 'dashboard' | 'record' | 'maintenance' | 'settings' | 'analytics' | 'history' | 'scrapsales' | 'report';

interface SidebarProps {
    activeTab: Tab;
    setActiveTab: (tab: Tab) => void;
    currentUser: User | null;
    selectedBranch: BranchId | 'ALL';
    isCollapsed: boolean;
    setIsCollapsed: (collapsed: boolean) => void;
    movementJob?: MovementJob;
    setMovementJob?: (j: MovementJob) => void;
}

type Item = { key: string; label: string; icon: React.ElementType; tab: Tab; job?: MovementJob; badge?: number; show?: boolean };

/**
 * แถบเมนูซ้าย (แบบ W1) : กลุ่ม งานประจำวัน · ควบคุมยอด · ผู้บริหาร
 * งานรับ - ส่งแยกเป็นเมนูละงาน (1 งาน 1 ปุ่ม) · เมนูที่เลือก = แถบทองด้านซ้าย · สิทธิ์เห็นเมนูเหมือนเดิม
 * ข้อแตกต่างจากแบบที่ตั้งใจ : "นับสต็อก" (ระยะ 2) ยังไม่มีหน้า → ใช้ "ยอดพาเลทคงเหลือ" ไว้ก่อน
 */
const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab, currentUser, selectedBranch, isCollapsed, setIsCollapsed, movementJob, setMovementJob }) => {
    const { transactions } = useStock();
    const isAdmin = currentUser?.role === 'ADMIN';
    const canMaintenance = isAdmin || currentUser?.branchId === 'hub_nw' || currentUser?.branchId === 'maintenance_stock';
    const canScrap = isAdmin || currentUser?.branchId === 'maintenance_stock';
    const hasBranch = selectedBranch !== 'ALL';
    const pendingIn = useMemo(() => (hasBranch ? pendingDocsFor(transactions, selectedBranch).length : 0), [transactions, selectedBranch, hasBranch]);

    const groups: { title: string; items: Item[] }[] = [
        {
            title: 'งานประจำวัน',
            items: [
                { key: 'home', label: 'หน้าแรก', icon: House, tab: 'home' },
                { key: 'receive', label: 'รับของเข้า (สแกน)', icon: ScanLine, tab: 'record', job: 'receive', badge: pendingIn, show: hasBranch },
                { key: 'send', label: 'ส่งไปสาขาอื่น', icon: Send, tab: 'record', job: 'send', show: hasBranch },
                { key: 'partnerIn', label: 'รับจากคู่ค้า', icon: PackagePlus, tab: 'record', job: 'partnerIn', show: hasBranch },
                { key: 'partnerOut', label: 'คืนคู่ค้า', icon: Undo2, tab: 'record', job: 'partnerOut', show: hasBranch },
                { key: 'maintenance', label: 'ส่งซ่อม / ซาก', icon: Wrench, tab: 'maintenance', show: canMaintenance },
                { key: 'requests', label: 'ใบขอพาเลท', icon: Hand, tab: 'record', job: 'requests', show: hasBranch },
            ],
        },
        {
            title: 'ควบคุมยอด',
            items: [
                { key: 'inventory', label: 'ยอดพาเลทคงเหลือ', icon: Boxes, tab: 'inventory' },
                { key: 'review', label: 'รอตรวจสอบ', icon: CircleAlert, tab: 'record', job: 'hub', show: hasBranch },
                { key: 'history', label: 'เอกสาร / ประวัติ', icon: History, tab: 'history' },
            ],
        },
        {
            title: 'ผู้บริหาร',
            items: [
                { key: 'dashboard', label: 'ภาพรวม / แดชบอร์ด', icon: ChartColumn, tab: 'dashboard' },
                { key: 'report', label: 'รายงานพาเลท', icon: FileBarChart2, tab: 'report' },
                { key: 'scrapsales', label: 'ขายซาก', icon: Trash2, tab: 'scrapsales', show: canScrap },
                { key: 'settings', label: 'ตั้งค่า / กติกา', icon: Settings, tab: 'settings', show: isAdmin },
            ],
        },
    ];

    const isOn = (it: Item) => activeTab === it.tab && (it.tab !== 'record' || it.job === movementJob);
    const go = (it: Item) => { if (it.job) setMovementJob?.(it.job); setActiveTab(it.tab); };

    return (
        <aside
            className={`fixed left-0 top-0 h-screen z-50 hidden md:flex flex-col transition-all duration-300 ${isCollapsed ? 'w-20' : 'w-64'}`}
            style={{ background: 'linear-gradient(180deg, #0B1F5E 0%, #061545 100%)', fontFamily: "'Kanit', sans-serif" }}
            aria-label="Main Sidebar"
        >
            {/* โลโก้บนกล่องขาว */}
            <div className={`shrink-0 ${isCollapsed ? 'p-3' : 'p-4'}`}>
                <div className={`bg-white rounded-2xl shadow-lg flex flex-col items-center justify-center ${isCollapsed ? 'h-14 px-1' : 'px-3 py-3'}`}>
                    <img src={isCollapsed ? '/brand/neo-mark.png' : '/brand/neo-siam-logo.png'} alt="NEO SIAM Logistics & Transport"
                        className={isCollapsed ? 'w-full h-auto' : 'w-full h-auto max-h-[78px] object-contain'} draggable={false} />
                    {!isCollapsed && <span className="mt-1 text-[12px] font-semibold text-[#0B1F5E] tracking-wide">ระบบบริหารพาเลท</span>}
                </div>
            </div>

            <button
                onClick={() => setIsCollapsed(!isCollapsed)}
                className="absolute -right-3 top-24 w-8 h-8 bg-white border border-slate-200 rounded-full flex items-center justify-center text-slate-500 hover:text-[#0A4FE0] shadow-lg z-50 cursor-pointer"
                aria-label={isCollapsed ? 'ขยายแถบข้าง' : 'พับแถบข้าง'}
                title={isCollapsed ? 'ขยาย' : 'พับ'}
            >
                {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>

            <nav className="flex-1 overflow-y-auto overflow-x-hidden pb-4">
                {groups.map(g => {
                    const items = g.items.filter(i => i.show !== false);
                    if (!items.length) return null;
                    return (
                        <div key={g.title}>
                            {!isCollapsed ? <div className="px-5 pt-3 pb-1 text-[11px] tracking-wider text-[#7F8DB8]">{g.title}</div>
                                : <div className="mx-4 my-2 border-t border-white/10" />}
                            {items.map(it => {
                                const on = isOn(it);
                                return (
                                    <button
                                        key={it.key}
                                        onClick={() => go(it)}
                                        title={isCollapsed ? it.label : undefined}
                                        className={`relative w-full flex items-center gap-3 py-2.5 text-[15px] transition-colors cursor-pointer
                                            ${isCollapsed ? 'justify-center px-0' : 'px-5'}
                                            ${on ? 'bg-white/10 text-white font-semibold' : 'text-[#C9D3EE] hover:bg-white/5 hover:text-white'}`}
                                    >
                                        {on && <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#F5C518]" />}
                                        <it.icon size={20} className={on ? 'text-[#F5C518]' : ''} />
                                        {!isCollapsed && <span className="whitespace-nowrap">{it.label}</span>}
                                        {!!it.badge && (
                                            <span className={`${isCollapsed ? 'absolute top-1 right-3' : 'ml-auto'} bg-[#F5C518] text-[#2B1D00] rounded-full text-[12px] font-bold px-2`}>{it.badge}</span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    );
                })}
            </nav>

            <div className={`border-t border-white/10 text-[#7F8DB8] ${isCollapsed ? 'px-2 py-3 text-center text-[10px]' : 'px-5 py-4 text-[11px] leading-relaxed'}`}>
                {isCollapsed ? 'NEO' : (
                    <>
                        <div>ตรวจยอดกับประวัติ : ทุกคืน 02:00 น.</div>
                        <div className="opacity-80">© NEO SIAM Logistics &amp; Transport</div>
                    </>
                )}
            </div>
        </aside>
    );
};

export default Sidebar;
