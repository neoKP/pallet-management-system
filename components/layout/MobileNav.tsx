import React from 'react';
import { House, ArrowDownToLine, ArrowUpFromLine, ScanLine, List } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { BranchId, User } from '../../types';
import type { MovementJob } from '../movements/MovementTab';

type Tab = 'home' | 'inventory' | 'dashboard' | 'record' | 'maintenance' | 'settings' | 'analytics' | 'history' | 'scrapsales' | 'report';

interface MobileNavProps {
    activeTab: Tab;
    setActiveTab: (tab: Tab) => void;
    selectedBranch: BranchId | 'ALL';
    currentUser: User | null;
    movementJob?: MovementJob;
    setMovementJob?: (j: MovementJob) => void;
    onScan?: () => void;
}

/**
 * แถบล่างมือถือ (แบบ M1–M5) : หน้าแรก · รับเข้า · [สแกน สีทอง] · ส่งออก · เอกสาร
 * ข้อแตกต่างจากแบบที่ตั้งใจ : แบบมีปุ่ม "นับ" แต่หน้านับสต็อกเป็นงานระยะ 2 ยังไม่มี → ใช้ "เอกสาร" ไว้ก่อน
 */
const MobileNav: React.FC<MobileNavProps> = ({ activeTab, setActiveTab, selectedBranch, movementJob, setMovementJob, onScan }) => {
    const goJob = (j: MovementJob) => {
        if (selectedBranch === 'ALL') {
            Swal.fire({ icon: 'info', title: 'เลือกสาขาก่อน', text: 'ที่หน้าแรก กดชิปสาขา แล้วเลือกสาขาที่จะทำรายการ', confirmButtonColor: '#0A4FE0' });
            setActiveTab('home');
            return;
        }
        setMovementJob?.(j);
        setActiveTab('record');
    };
    const onRecv = activeTab === 'record' && movementJob === 'receive';
    const onSend = activeTab === 'record' && movementJob === 'send';
    return (
        <nav className="pm-nav md:hidden fixed bottom-0 left-0 right-0 z-50" style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }} aria-label="เมนูหลัก">
            <button type="button" className={`pm-tab ${activeTab === 'home' ? 'pm-on' : ''}`} onClick={() => setActiveTab('home')}><House size={22} />หน้าแรก</button>
            <button type="button" className={`pm-tab ${onRecv ? 'pm-on' : ''}`} onClick={() => goJob('receive')}><ArrowDownToLine size={22} />รับเข้า</button>
            <button type="button" className="pm-fab" onClick={onScan} aria-label="สแกน QR ใบโอนเพื่อรับของ" title="สแกน QR"><ScanLine size={28} /></button>
            <button type="button" className={`pm-tab ${onSend ? 'pm-on' : ''}`} onClick={() => goJob('send')}><ArrowUpFromLine size={22} />ส่งออก</button>
            <button type="button" className={`pm-tab ${activeTab === 'history' ? 'pm-on' : ''}`} onClick={() => setActiveTab('history')}><List size={22} />เอกสาร</button>
        </nav>
    );
};

export default MobileNav;
