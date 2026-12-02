import React, { useState, useEffect, useMemo } from 'react';
import { BranchId } from './types';
import { useAuth } from './contexts/AuthContext';
import { useStock } from './contexts/StockContext';
import { useQRScanner } from './hooks/useQRScanner';
import LoginScreen from './components/auth/LoginScreen';
import HomePage from './components/home/HomePage';
import Dashboard from './components/dashboard/Dashboard';
import InventoryOverviewTab from './components/dashboard/InventoryOverviewTab';
import PalletReportTab from './components/reports/PalletReportTab';
import MovementTab, { MovementJob } from './components/movements/MovementTab';
import DiffReviewPanel from './components/movements/DiffReviewPanel';
import MaintenanceTab from './components/maintenance/MaintenanceTab';
import ScrapSalesTab from './components/maintenance/ScrapSalesTab.tsx';
import { AnalyticsDashboard } from './components/analytics/AnalyticsDashboard';
import Sidebar from './components/layout/Sidebar';
import Header from './components/layout/Header';
import MobileNav from './components/layout/MobileNav';
import CountFreezeBanner from './components/layout/CountFreezeBanner';
import SettingsTab from './components/settings/SettingsTab';
import HistoryTab from './components/history/HistoryTab';
import QRScannerModal from './components/common/QRScannerModal';
import PartnerPortal from './components/partner/PartnerPortal';
import { BRANCHES } from './constants';
// @ts-ignore
import Swal from 'sweetalert2';

export default function App() {
  const { currentUser, login, logout, isInitialLoading } = useAuth();
  const { stock, transactions, addTransaction, processBatchMaintenance, confirmTransactionsBatch, processScrapSale, processScrapDiscard } = useStock();

  const [activeTab, setActiveTab] = useState<'home' | 'inventory' | 'dashboard' | 'record' | 'maintenance' | 'settings' | 'analytics' | 'history' | 'scrapsales' | 'report'>('home');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  // งานย่อยของเมนู รับ - ส่ง (แถบล่างมือถือ "รับเข้า" / "ส่งออก" เปิดงานตรง)
  const [movementJob, setMovementJob] = useState<MovementJob>('hub');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  // Memoize canViewAll for performance
  const canViewAll = useMemo(() => currentUser?.role === 'ADMIN', [currentUser]);

  // สาขาเริ่มต้นตั้งจากบัตรผ่านตอนล็อกอิน (ดู useEffect ด้านล่าง) — ไม่อ่านจาก localStorage แล้ว
  const [selectedBranch, setSelectedBranch] = useState<BranchId | 'ALL'>('hub_nw');

  const { isScannerOpen, setIsScannerOpen, handleScanSuccess } = useQRScanner(
    // ผู้ใช้คู่ค้าดูอย่างเดียว — ห้ามลิงก์ ?receive= ยืนยันรับของแทนสาขา
    (currentUser?.role === 'PARTNER' ? null : currentUser) as any,
    transactions,
    confirmTransactionsBatch,
    setActiveTab
  );

  // ตั้งสาขาเริ่มต้นเมื่อผู้ใช้เปลี่ยน (ล็อกอิน / สลับบัญชี)
  // ADMIN เห็นทุกสาขา · USER ล็อกที่สาขาตัวเอง (เหมือนพฤติกรรมเดิม)
  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.role === 'ADMIN') {
      setSelectedBranch('ALL');
    } else if (currentUser.branchId) {
      setSelectedBranch(currentUser.branchId as BranchId);
    }
    setActiveTab('home');
  }, [currentUser?.username, currentUser?.role, currentUser?.branchId]);

  const handleLogout = () => {
    Swal.fire({
      title: 'ยืนยันออกจากระบบ?',
      text: "คุณต้องการออกจากระบบใช่หรือไม่",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'ใช่, ออกจากระบบ',
      cancelButtonText: 'ยกเลิก',
      background: '#fff',
      customClass: {
        popup: 'rounded-[2rem] shadow-2xl border border-slate-100',
        title: 'font-black text-slate-800',
        htmlContainer: 'text-slate-600'
      }
    }).then((result: any) => {
      if (result.isConfirmed) {
        logout();
      }
    });
  };

  const handleNavigate = (tab: 'home' | 'inventory' | 'dashboard' | 'record' | 'maintenance' | 'settings' | 'analytics' | 'history' | 'scrapsales' | 'report') => {
    if (!currentUser && tab !== 'home') {
      setIsLoginModalOpen(true);
    } else {
      setActiveTab(tab);
    }
  };

  // Layer 0: รอ Firebase บอกสถานะล็อกอิน (กันหน้าจอกระพริบเป็นหน้า Login)
  if (isInitialLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 font-bold">
        กำลังตรวจสอบการเข้าสู่ระบบ…
      </div>
    );
  }

  // Layer 1: ต้องล็อกอินก่อนทุกหน้า (รวมหน้าแรก) — ข้อมูลสต็อกไม่แสดงให้คนที่ยังไม่ล็อกอิน
  if (!currentUser) {
    return <LoginScreen onLogin={login} />;
  }

  // Layer 2: ผู้ใช้คู่ค้า (คนนอกบริษัท) เห็นได้แค่หน้าคู่ค้าหน้าเดียว — ดูอย่างเดียว
  // ข้อมูลมาจากเซิร์ฟเวอร์ (api/partner/view) ไม่ได้อ่านฐานข้อมูลตรง
  if (currentUser.role === 'PARTNER') {
    return <PartnerPortal currentUser={currentUser} onLogout={handleLogout} onSessionExpired={logout} />;
  }

  return (
    <div className="flex min-h-screen bg-[#F3F6FB] font-sans text-[#16213E] selection:bg-blue-600/10">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        currentUser={currentUser}
        selectedBranch={selectedBranch}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        movementJob={movementJob}
        setMovementJob={setMovementJob}
      />

      <div className={`flex-1 min-w-0 flex flex-col transition-all duration-300 ease-in-out ${isSidebarCollapsed ? 'md:ml-20' : 'md:ml-64'}`}>
        <Header
          activeTab={activeTab}
          currentUser={currentUser}
          selectedBranch={selectedBranch}
          setSelectedBranch={setSelectedBranch}
          canViewAll={canViewAll}
          handleLogout={handleLogout}
          setIsScannerOpen={setIsScannerOpen}
          onHome={() => setActiveTab('home')}
          movementJob={movementJob}
          onLate={() => { if (selectedBranch !== 'ALL') { setMovementJob('send'); setActiveTab('record'); } else setActiveTab('history'); }}
        />

        <QRScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onScanSuccess={handleScanSuccess}
        />

        <CountFreezeBanner />

        <main className={`flex-1 overflow-y-auto w-full mx-auto pb-28 md:pb-8 ${activeTab === 'analytics' ? 'max-w-none p-0' : 'p-4 md:p-8 max-w-[1600px]'}`}>
          {activeTab === 'home' && (
            <HomePage
              currentUser={currentUser}
              selectedBranch={selectedBranch}
              stock={stock}
              transactions={transactions}
              onNavigate={(tab) => { if (tab === 'record') setMovementJob('hub'); handleNavigate(tab as any); }}
              onLogout={handleLogout}
              openLogin={() => {}}
              canViewAll={canViewAll}
              setSelectedBranch={setSelectedBranch}
              onScan={() => setIsScannerOpen(true)}
              onJob={(j) => { setMovementJob(j); setActiveTab('record'); }}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryOverviewTab
              stock={stock}
              selectedBranch={selectedBranch}
              transactions={transactions}
              currentUser={currentUser}
            />
          )}

          {activeTab === 'dashboard' && (
            <Dashboard
              stock={stock}
              selectedBranch={selectedBranch}
              transactions={transactions}
              addTransaction={addTransaction}
              currentUser={currentUser}
              showStockOverview={false}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsDashboard
              transactions={transactions}
              stock={stock}
            />
          )}

          {activeTab === 'record' && selectedBranch !== 'ALL' && (
            <MovementTab
              transactions={transactions}
              selectedBranch={selectedBranch}
              currentUser={currentUser}
              job={movementJob}
              onJobChange={setMovementJob}
              onScan={() => setIsScannerOpen(true)}
              onHome={() => setActiveTab('home')}
            />
          )}

          {activeTab === 'record' && selectedBranch === 'ALL' && (
            // ดูทุกสาขา : เห็นรายการรอตรวจสอบทุกสาขา (Admin ปิดเรื่องได้) · รับ / ส่งต้องเลือกสาขาก่อน
            <div className="pm-page max-w-[1100px] mx-auto space-y-3">
              <DiffReviewPanel selectedBranch={'ALL' as BranchId} />
              <div className="pm-card" style={{ padding: 16 }}>
                <div className="pm-h">เลือกสาขาก่อนทำรายการ</div>
                <div className="pm-sub" style={{ marginTop: 4 }}>รับของ / ส่งของ / คู่ค้า ต้องเลือกสาขาที่แถบด้านบนก่อน</div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <HistoryTab
              transactions={transactions}
              selectedBranch={selectedBranch}
              currentUser={currentUser}
            />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceTab
              stock={stock}
              selectedBranch={selectedBranch === 'ALL' ? (currentUser?.branchId || 'hub_nw') : selectedBranch}
              transactions={transactions}
              onBatchMaintenance={processBatchMaintenance}
              onAddTransaction={addTransaction}
            />
          )}

          {activeTab === 'scrapsales' && (currentUser?.role === 'ADMIN' || currentUser?.branchId === 'maintenance_stock') && (
            <ScrapSalesTab
              transactions={transactions}
              stock={stock}
              processScrapSale={processScrapSale}
              processScrapDiscard={processScrapDiscard}
            />
          )}

          {activeTab === 'settings' && currentUser?.role === 'ADMIN' && (
            <SettingsTab />
          )}

          {activeTab === 'report' && (
            <PalletReportTab
              stock={stock}
              transactions={transactions}
            />
          )}
        </main>
      </div>

      <MobileNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        selectedBranch={selectedBranch}
        currentUser={currentUser}
        movementJob={movementJob}
        setMovementJob={setMovementJob}
        onScan={() => setIsScannerOpen(true)}
      />
      {/* ปุ่มลอย "บันทึกด่วน" (สายฟ้า) เดิมถูกนำออก : งานเดียวกันอยู่ที่ "รับจากคู่ค้า / คืนคู่ค้า" ตามแบบ (ไม่ลอยทับฟอร์ม) */}
    </div>
  );
}

