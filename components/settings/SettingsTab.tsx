import React, { useState, useEffect, useMemo } from 'react';
import { Settings, MapPin, Package, Plus, Trash2, Save, Building2, Truck, X, Send, Wrench, ShieldCheck, Lock, SlidersHorizontal } from 'lucide-react';
import * as firebaseService from '../../services/firebase';
import { PalletType, Branch, Partner, BranchId, User } from '../../types';
import { useStock } from '../../contexts/StockContext';
import { useAuth } from '../../contexts/AuthContext';
import { confirmCurrentPassword } from '../../services/authService';
import { AdminStockControl } from './AdminStockControl';
import StockAnalyzer from '../debug/StockAnalyzer';
import * as telegramService from '../../services/telegramService';
import { isCountFreezeActive } from '../../utils/auditControls';
import { StockValidationError } from '../../utils/stockMutation';
import Swal from 'sweetalert2';
import StaffNamesEditor from './StaffNamesEditor';
import { BRANCHES, EXTERNAL_PARTNERS } from '../../constants';

type SettingsSection = 'pallets' | 'locations' | 'thresholds' | 'telegram' | 'admin' | 'developer';

const SettingsTab: React.FC = () => {
    const [activeSection, setActiveSection] = useState<SettingsSection>('pallets');
    // ผู้ใช้ปัจจุบันจากบัตรผ่าน Firebase (เดิมอ่านจาก localStorage ซึ่งแก้เองได้)
    const { currentUser } = useAuth();

    // Real-time data from Firebase
    const [pallets, setPallets] = useState<PalletType[]>([]);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [partners, setPartners] = useState<Partner[]>([]);
    const { config, updateSystemConfig, stock, transactions } = useStock();
    const [telegramChatId, setTelegramChatId] = useState(config.telegramChatId);

    useEffect(() => {
        setTelegramChatId(config.telegramChatId);
    }, [config.telegramChatId]);

    const [isAddModalOpen, setIsAddModalOpen] = useState(false);

    useEffect(() => {
        const unsubPallets = firebaseService.subscribeToPallets(setPallets);
        const unsubBranches = firebaseService.subscribeToBranches(setBranches);
        const unsubPartners = firebaseService.subscribeToPartners(setPartners);
        return () => {
            if (typeof unsubPallets === 'function') (unsubPallets as Function)();
            if (typeof unsubBranches === 'function') (unsubBranches as Function)();
            if (typeof unsubPartners === 'function') (unsubPartners as Function)();
        };
    }, []);

    // Temporary form state
    const [newPallet, setNewPallet] = useState<Partial<PalletType>>({ material: 'wood', isRental: false, color: '#cccccc' });
    const [newLocation, setNewLocation] = useState<{ name: string, type: 'internal' | 'external', subType: string }>({ name: '', type: 'internal', subType: 'BRANCH' });

    const handleAddPallet = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newPallet.id || !newPallet.name) return;

        const pallet: PalletType = {
            id: newPallet.id as any,
            name: newPallet.name,
            color: newPallet.color || 'bg-gray-400',
            isRental: newPallet.isRental || false,
            material: newPallet.material || 'wood'
        };

        try {
            await firebaseService.addMasterData('pallets', pallet);
            setIsAddModalOpen(false);
            Swal.fire('สำเร็จ', 'เพิ่มชนิดพาเลทแล้ว', 'success');
            setNewPallet({ material: 'wood', isRental: false, color: '#cccccc' }); // Reset form
        } catch (error) {
            console.error(error);
            Swal.fire('ผิดพลาด', 'เพิ่มชนิดพาเลทไม่สำเร็จ', 'error');
        }
    };

    const handleAddLocation = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newLocation.name) return;

        try {
            if (newLocation.type === 'internal') {
                const newBranch: Branch = {
                    id: newLocation.name.toLowerCase().replace(/\s+/g, '_') as BranchId,
                    name: newLocation.name,
                    type: newLocation.subType as 'HUB' | 'BRANCH'
                };
                await firebaseService.addMasterData('branches', newBranch);
            } else {
                const newPartner: Partner = {
                    id: newLocation.name.toLowerCase().replace(/\s+/g, '_'),
                    name: newLocation.name,
                    type: newLocation.subType as 'customer' | 'provider',
                    allowedPallets: [] // Default empty
                };
                await firebaseService.addMasterData('partners', newPartner);
            }
            setIsAddModalOpen(false);
            Swal.fire('สำเร็จ', 'เพิ่มสาขา / คู่ค้าแล้ว', 'success');
            setNewLocation({ name: '', type: 'internal', subType: 'BRANCH' }); // Reset form
        } catch (error) {
            console.error(error);
            Swal.fire('ผิดพลาด', 'เพิ่มสาขา / คู่ค้าไม่สำเร็จ', 'error');
        }
    };

    // ปุ่มกู้ข้อมูลเขียนสต็อกโดยตรง ไม่ผ่าน commitStockMutation จึงต้องกันโหมดตรวจนับเองที่นี่
    // มิฉะนั้นยอดในระบบจะขยับระหว่างที่ผู้ตรวจกำลังนับของจริง
    const isBlockedByCountFreeze = (): boolean => {
        if (!isCountFreezeActive(config.countFreeze, Date.now())) return false;
        Swal.fire({
            icon: 'warning',
            title: 'อยู่ระหว่างตรวจนับสต็อก',
            text: 'ไม่สามารถรีเซ็ตข้อมูลได้จนกว่าจะปิดโหมดตรวจนับ',
        });
        return true;
    };

    const handleSeedDemoData = async () => {
        if (isBlockedByCountFreeze()) return;
        const { value: password } = await Swal.fire({
            title: 'ยืนยันการล้างข้อมูลผ่านระบบ (Deep Reset)',
            text: 'ข้อมูลสต็อก ประวัติ และคำขอทั้งหมดจะถูกลบถาวร กรุณาใส่รหัสผ่านของบัญชีคุณ (รหัสเดียวกับตอนล็อกอิน) เพื่อดำเนินการ',
            input: 'password',
            inputLabel: 'Password',
            inputPlaceholder: 'ใส่รหัสผ่านเพื่อยืนยัน',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'ยืนยันและล้างข้อมูลทั้งหมด',
            cancelButtonText: 'ยกเลิก',
            inputAttributes: {
                autocapitalize: 'off',
                autocorrect: 'off'
            }
        });

        if (password && await confirmCurrentPassword(password)) {
            try {
                const { INITIAL_STOCK } = await import('../../constants');
                await firebaseService.resetAllData(INITIAL_STOCK);
                Swal.fire('สำเร็จ', 'ระบบถูกรีเซ็ตเป็น 0 และประวัติทั้งหมดถูกล้างเรียบร้อยแล้ว', 'success');
            } catch (error) {
                console.error(error);
                // ข้อจำกัดเชิงธุรกิจ (เช่นอยู่ระหว่างตรวจนับ) ต้องให้ผู้ใช้เห็นสาเหตุจริง
                Swal.fire('ผิดพลาด', error instanceof StockValidationError ? error.message : 'ไม่สามารถรีเซ็ตข้อมูลได้', 'error');
            }
        } else if (password) {
            Swal.fire('รหัสผ่านไม่ถูกต้อง', 'ไม่สามารถดำเนินการล้างข้อมูลได้เนื่องจากรหัสผ่านผิด', 'error');
        }
    };

    const handleRepairBranch = async (branchId?: BranchId) => {
        if (isBlockedByCountFreeze()) return;
        const { value: password } = await Swal.fire({
            title: 'ยืนยันการรีเซ็ตสต๊อกรายสาขา',
            text: 'กรุณาใส่รหัสผ่านของบัญชีคุณ (รหัสเดียวกับตอนล็อกอิน) เพื่อดำเนินการ (เพื่อความปลอดภัย)',
            input: 'password',
            inputLabel: 'Password',
            inputPlaceholder: 'ใส่รหัสผ่าน',
            showCancelButton: true,
            confirmButtonText: 'ตกลง',
            cancelButtonText: 'ยกเลิก'
        });

        if (!password || !(await confirmCurrentPassword(password))) {
            if (password) Swal.fire('รหัสผ่านไม่ถูกต้อง', 'ไม่สามารถดำเนินการได้', 'error');
            return;
        }

        const { INITIAL_STOCK, BRANCHES } = await import('../../constants');

        if (!branchId) {
            const { value: selected } = await Swal.fire({
                title: 'เลือกสาขาที่ต้องการล้างยอดเป็น 0',
                input: 'select',
                inputOptions: BRANCHES.reduce((acc, b) => ({ ...acc, [b.id]: b.name }), {}),
                showCancelButton: true,
                confirmButtonText: 'ยืนยันการรีเซ็ตสาขานี้'
            });

            if (selected) branchId = selected as BranchId; else return;
        }

        try {
            const nextStock = { ...stock };
            nextStock[branchId] = INITIAL_STOCK[branchId];
            await firebaseService.addMovementBatch([], nextStock);
            const branchName = BRANCHES.find(b => b.id === branchId)?.name || branchId;
            Swal.fire('สำเร็จ', `ยอดสต็อกของ ${branchName} ถูกรีเซ็ตเป็น 0 แล้ว`, 'success');
        } catch (error) {
            console.error(error);
            Swal.fire('ผิดพลาด', error instanceof StockValidationError ? error.message : 'ไม่สามารถดำเนินการได้', 'error');
        }
    };

    const handleSectionChange = async (section: SettingsSection) => {
        if (activeSection === section) return;

        if (section === 'telegram' || section === 'developer' || section === 'admin' || section === 'thresholds') {
            const { value: password } = await Swal.fire({
                title: 'การเข้าถึงส่วนที่จำกัด',
                text: `กรุณาใส่รหัสผ่านของบัญชีคุณ (รหัสเดียวกับตอนล็อกอิน) เพื่อเข้าใช้งานส่วน ${section === 'telegram' ? 'ตั้งค่า Telegram' : section === 'admin' ? 'ปรับยอด (Admin)' : section === 'thresholds' ? 'เกณฑ์สต็อก' : 'เครื่องมือผู้ดูแล'}`,
                input: 'password',
                inputPlaceholder: 'ใส่รหัสผ่าน',
                showCancelButton: true,
                confirmButtonText: 'ตกลง',
                cancelButtonText: 'ยกเลิก'
            });

            if (password && await confirmCurrentPassword(password)) {
                setActiveSection(section);
            } else if (password) {
                Swal.fire('รหัสผ่านไม่ถูกต้อง', '', 'error');
            }
        } else {
            setActiveSection(section);
        }
    };

    const handleDelete = async (type: 'pallets' | 'branches' | 'partners', id: string, name: string) => {
        const result = await Swal.fire({
            title: `ลบ ${name}?`,
            text: "การลบนี้ไม่สามารถกู้คืนได้ และอาจส่งผลกระทบต่อข้อมูลอดีต",
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            cancelButtonColor: '#3085d6',
            confirmButtonText: 'ใช่, ลบเลย',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            try {
                await firebaseService.deleteMasterData(type, id);
                Swal.fire('ลบสำเร็จ', `ลบ ${name} เรียบร้อยแล้ว`, 'success');
            } catch (error) {
                console.error(error);
                Swal.fire('ผิดพลาด', 'ไม่สามารถลบข้อมูลได้', 'error');
            }
        }
    };

    // ป้ายหัวข้อ (แสดงผลอย่างเดียว)
    const SECTIONS: { id: SettingsSection; label: string; icon: React.ReactNode; locked?: boolean }[] = [
        { id: 'pallets', label: 'ชนิดพาเลท', icon: <Package size={18} /> },
        { id: 'locations', label: 'สาขา / คู่ค้า', icon: <MapPin size={18} /> },
        { id: 'admin', label: 'ปรับยอด (Admin)', icon: <ShieldCheck size={18} />, locked: true },
        { id: 'thresholds', label: 'เกณฑ์สต็อก', icon: <SlidersHorizontal size={18} />, locked: true },
        { id: 'telegram', label: 'Telegram', icon: <Send size={18} />, locked: true },
        { id: 'developer', label: 'เครื่องมือผู้ดูแล', icon: <Wrench size={18} />, locked: true },
    ];
    const SECTION_TITLE: Record<SettingsSection, [string, string]> = {
        pallets: ['ชนิดพาเลทที่ใช้ในระบบ', 'รายชื่อชนิดพาเลทที่ระบบติดตามยอด'],
        locations: ['สาขาและคู่ค้า', 'สาขาของบริษัท และคู่ค้าภายนอก (ลูกค้า / ผู้ให้เช่า)'],
        thresholds: ['เกณฑ์แจ้งเตือนสต็อก', 'กำหนดยอดต่ำสุด / สูงสุด ของแต่ละสาขา เพื่อแจ้งเตือน'],
        telegram: ['แจ้งเตือนทาง Telegram', 'ตั้งค่ากลุ่มหรือแชทที่รับการแจ้งเตือน'],
        developer: ['เครื่องมือผู้ดูแลระบบ', 'ตรวจและกู้ข้อมูลสต็อก (ปุ่มที่เสี่ยงถูกปิดไว้)'],
        admin: ['', ''],
    };
    const materialTh = (m?: string) => m === 'wood' ? 'ไม้' : m === 'plastic' ? 'พลาสติก' : m === 'metal' ? 'เหล็ก' : (m || '-');
    const delBtn = 'w-11 h-11 md:w-9 md:h-9 rounded-xl grid place-items-center border transition-colors shrink-0';
    const delStyle = { background: '#fff', color: 'var(--pm-bad)', borderColor: '#F6C9C4' } as React.CSSProperties;
    const ColorDot: React.FC<{ color: string }> = ({ color }) => {
        const isHex = !color.startsWith('bg-');
        return <span className={`inline-block w-5 h-5 rounded-md shrink-0 ${!isHex ? color : ''}`} style={isHex ? { backgroundColor: color } : undefined} />;
    };

    return (
        <div className="pm-page space-y-4 animate-in fade-in duration-500">

            <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)' }}>
                    <Settings size={22} />
                </div>
                <div>
                    <h1 className="text-[20px] md:text-[22px] font-semibold leading-tight" style={{ color: 'var(--pm-navy)' }}>ตั้งค่าระบบ</h1>
                    <p className="pm-sub" style={{ fontSize: 13 }}>ข้อมูลหลัก · ปรับยอด · การแจ้งเตือน</p>
                </div>
            </div>

            {/* หัวข้อ */}
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                {SECTIONS.map(sec => (
                    <button
                        key={sec.id}
                        type="button"
                        onClick={() => handleSectionChange(sec.id)}
                        className={`pm-chip shrink-0 ${activeSection === sec.id ? 'pm-on' : ''}`}
                        title={sec.locked ? 'ต้องใส่รหัสผ่านอีกครั้ง' : undefined}
                    >
                        {sec.icon}
                        {sec.label}
                        {sec.locked && activeSection !== sec.id && <Lock size={13} style={{ opacity: 0.5 }} />}
                    </button>
                ))}
            </div>

            {/* เนื้อหา */}
            {activeSection === 'admin' ? (
                <div className="animate-in fade-in">
                    <AdminStockControl userName={currentUser?.name || 'Administrator'} />
                    <div className="mt-4"><StaffNamesEditor /></div>
                </div>
            ) : (
                <div className="pm-card overflow-hidden">
                    <div className="flex items-center gap-3 flex-wrap" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                        <div className="min-w-0">
                            <h2 className="pm-h leading-tight">{SECTION_TITLE[activeSection][0]}</h2>
                            <p className="pm-sub" style={{ fontSize: 13 }}>{SECTION_TITLE[activeSection][1]}</p>
                        </div>
                        {activeSection === 'pallets' && (
                            <button
                                onClick={() => setIsAddModalOpen(true)}
                                className="pm-btn pm-btn-primary ml-auto"
                                style={{ minHeight: 44, padding: '8px 16px', fontSize: 15 }}
                            >
                                <Plus size={18} />
                                เพิ่ม
                            </button>
                        )}
                    </div>

                    <div>
                        {activeSection === 'pallets' ? (
                            <>
                                {/* มือถือ */}
                                <div className="md:hidden">
                                    {pallets.map((p) => (
                                        <div key={p.id} className="pm-line">
                                            <ColorDot color={p.color} />
                                            <div className="min-w-0 flex-1">
                                                <div className="pm-nm truncate">{p.name}</div>
                                                <div className="pm-sub">{p.id} · {materialTh(p.material)}</div>
                                            </div>
                                            <span className={`pm-pill ${p.isRental ? 'pm-p-warn' : 'pm-p-blue'}`}>{p.isRental ? 'เช่า' : 'ของบริษัท'}</span>
                                            <button onClick={() => handleDelete('pallets', p.id, p.name)} aria-label="ลบชนิดพาเลท" title="ลบ" className={delBtn} style={delStyle}>
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                                {/* จอใหญ่ */}
                                <div className="hidden md:block overflow-x-auto">
                                    <table className="pm-table">
                                        <thead>
                                            <tr>
                                                <th style={{ paddingLeft: 16 }}>รหัส</th>
                                                <th>ชื่อ</th>
                                                <th>วัสดุ</th>
                                                <th>ประเภท</th>
                                                <th style={{ textAlign: 'center' }}>สี</th>
                                                <th style={{ textAlign: 'center' }}>ลบ</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {pallets.map((p) => (
                                                <tr key={p.id}>
                                                    <td className="pm-sub" style={{ paddingLeft: 16, fontSize: 13 }}>{p.id}</td>
                                                    <td><b>{p.name}</b></td>
                                                    <td>{materialTh(p.material)}</td>
                                                    <td><span className={`pm-pill ${p.isRental ? 'pm-p-warn' : 'pm-p-blue'}`}>{p.isRental ? 'เช่า' : 'ของบริษัท'}</span></td>
                                                    <td style={{ textAlign: 'center' }}><span className="inline-flex justify-center"><ColorDot color={p.color} /></span></td>
                                                    <td style={{ textAlign: 'center' }}>
                                                        <button onClick={() => handleDelete('pallets', p.id, p.name)} aria-label="ลบชนิดพาเลท" title="ลบ" className={`${delBtn} mx-auto`} style={delStyle}>
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        ) : activeSection === 'locations' ? (
                            <div>
                                {/* รายชื่อจริงที่ทั้งระบบใช้ (constants.ts) — เดิมหน้านี้เพิ่ม / ลบ ลงฐานข้อมูลที่ไม่มีหน้าไหนอ่าน (เพิ่มเชียงรายแล้วไม่ขึ้น 2 ธ.ค. 69) */}
                                <div className="pm-notice" style={{ margin: 16, background: 'var(--pm-blue-soft)', color: 'var(--pm-navy)' }}>
                                    <MapPin size={20} className="shrink-0" style={{ color: 'var(--pm-blue)', marginTop: 2 }} />
                                    <div style={{ fontSize: 14 }}>
                                        <div className="font-semibold mb-1">เพิ่ม / ลบ สาขาหรือคู่ค้า ต้องให้ทีมระบบทำ</div>
                                        สาขาและคู่ค้าผูกกับกติกาการรับ-คืน บัญชีล็อกอิน และการตรวจยอดทุกคืน จึงเพิ่มในโปรแกรมพร้อมกันทุกจุด (หน้านี้แสดงรายชื่อที่ใช้จริง)
                                    </div>
                                </div>
                                <div className="pm-sub" style={{ padding: '10px 16px', background: '#F8FAFE', fontSize: 13, fontWeight: 600 }}>สาขาของบริษัท ({BRANCHES.length})</div>
                                {BRANCHES.map((b) => (
                                    <div key={b.id} className="pm-line">
                                        <div className="w-9 h-9 rounded-lg grid place-items-center shrink-0" style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)' }}><Building2 size={18} /></div>
                                        <div className="min-w-0 flex-1">
                                            <div className="pm-nm truncate">{b.name}</div>
                                            <div className="pm-sub">{b.id}</div>
                                        </div>
                                        <span className="pm-pill pm-p-blue">{b.type === 'HUB' ? 'ศูนย์กระจาย' : b.type === 'BRANCH' ? 'สาขา' : b.type}</span>
                                    </div>
                                ))}

                                <div className="pm-sub" style={{ padding: '10px 16px', background: '#F8FAFE', fontSize: 13, fontWeight: 600, borderTop: '1px solid var(--pm-line)' }}>คู่ค้าภายนอก ({EXTERNAL_PARTNERS.length})</div>
                                {EXTERNAL_PARTNERS.map((p) => (
                                    <div key={p.id} className="pm-line">
                                        <div className="w-9 h-9 rounded-lg grid place-items-center shrink-0" style={{ background: 'var(--pm-warn-soft)', color: 'var(--pm-warn)' }}><Truck size={18} /></div>
                                        <div className="min-w-0 flex-1">
                                            <div className="pm-nm truncate">{p.name}</div>
                                            <div className="pm-sub">{p.id}</div>
                                        </div>
                                        <span className="pm-pill pm-p-warn">{p.type === 'customer' ? 'ลูกค้า' : p.type === 'provider' ? 'ผู้ให้บริการ' : p.type}</span>
                                    </div>
                                ))}
                            </div>
                        ) : activeSection === 'thresholds' ? (
                            <ThresholdsEditor branches={BRANCHES} pallets={pallets} />
                        ) : activeSection === 'telegram' ? (
                            <div className="max-w-2xl" style={{ padding: 16 }}>
                                <div className="pm-notice mb-5" style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-navy)' }}>
                                    <Send size={20} className="shrink-0" style={{ color: 'var(--pm-blue)', marginTop: 2 }} />
                                    <div>
                                        <div className="font-semibold mb-1">บอท Telegram : @NSPalletBot</div>
                                        <p className="text-[14px] leading-relaxed">
                                            บอทจะส่งการแจ้งเตือนเมื่อมีการทำรายการในระบบ หา <b>Chat ID</b> ได้โดยทักแชทบอท <b>@NSPalletBot</b> แล้วส่งข้อความอะไรก็ได้ จากนั้นใช้บอท <b>@userinfobot</b> ดูไอดีของคุณ ถ้าเป็นกลุ่มให้ใช้บอท <b>@GroupBuddy_Bot</b>
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-5">
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">Telegram Chat ID <span style={{ color: 'var(--pm-bad)' }}>*</span></label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors flex-1 min-w-0"
                                                placeholder="เช่น -100123456789"
                                                value={telegramChatId}
                                                onChange={(e) => setTelegramChatId(e.target.value)}
                                            />
                                            <button
                                                onClick={() => {
                                                    updateSystemConfig({ telegramChatId: telegramChatId });
                                                    Swal.fire('บันทึกสำเร็จ', 'Chat ID ถูกอัปเดตแล้ว', 'success');
                                                }}
                                                className="pm-btn pm-btn-primary shrink-0"
                                            >
                                                <Save size={18} /> บันทึก
                                            </button>
                                        </div>
                                        <p className="pm-sub mt-1.5">ถ้าจะส่งเข้ากลุ่ม ให้ดึงบอทเข้ากลุ่มก่อน แล้วหา Chat ID ของกลุ่มนั้น</p>
                                    </div>

                                    <div className="pt-5" style={{ borderTop: '1px solid var(--pm-line)' }}>
                                        <div className="pm-h mb-3" style={{ fontSize: 15 }}>ทดสอบการส่งข้อความ</div>
                                        <button
                                            onClick={async () => {
                                                if (!telegramChatId) return Swal.fire('ผิดพลาด', 'กรุณาระบุ Chat ID ก่อน', 'error');
                                                const res = await telegramService.sendMessage(telegramChatId, '🔔 *ทดสอบการแจ้งเตือน*\nระบบบริหารจัดการพาเลทเชื่อมต่อสำเร็จแล้ว!');
                                                if (res?.ok) {
                                                    Swal.fire('สำเร็จ', 'ส่งข้อความทดสอบแล้ว กรุณาเช็คที่ Telegram', 'success');
                                                } else {
                                                    Swal.fire('ส่งไม่สำเร็จ', 'ไม่สามารถส่งได้ กรุณาเช็ค Chat ID อีกครั้ง', 'error');
                                                }
                                            }}
                                            className="pm-btn pm-btn-ghost w-full"
                                        >
                                            <Send size={16} /> ส่งข้อความทดสอบ
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4" style={{ padding: 16 }}>
                                <div className="pm-notice" style={{ background: 'var(--pm-bad-soft)', color: '#8F1D14' }}>
                                    <Wrench size={20} className="shrink-0" style={{ color: 'var(--pm-bad)', marginTop: 2 }} />
                                    <div>
                                        <div className="font-semibold mb-1">กู้ข้อมูลสต็อก</div>
                                        <p className="text-[14px] leading-relaxed">ใช้ตรวจปัญหาข้อมูลไม่ถูกต้อง หรือสต็อกแสดงเป็น 0 ทั้งที่ควรมีของ</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="rounded-2xl flex flex-col gap-3" style={{ padding: 16, background: '#F8FAFE', border: '1px solid #EDF1F8' }}>
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-lg grid place-items-center bg-white" style={{ color: 'var(--pm-blue)' }}>
                                                <Package size={20} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-semibold">ล้างข้อมูลทั้งหมด</div>
                                                <p className="pm-sub" style={{ fontSize: 13 }}>ล้างยอดสต็อก ประวัติ และคำขอทั้งหมดเป็น 0 (เริ่มระบบใหม่)</p>
                                            </div>
                                        </div>
                                        {/* ปิดใช้งาน (แผนพัฒนา P0-3 · 2 ธ.ค. 69) : ล้างประวัติทั้งหมดในคลิกเดียว ตามย้อนไม่ได้ */}
                                        <button
                                            disabled
                                            title="ปิดใช้งานแล้ว — ถ้าจำเป็นจริง ให้กู้จากไฟล์สำรองโดยผู้ดูแลระบบ"
                                            className="pm-btn pm-btn-ghost w-full"
                                            style={{ minHeight: 44, fontSize: 14, color: 'var(--pm-muted)' }}
                                        >
                                            <Lock size={15} /> ปิดใช้งานแล้ว (ป้องกันประวัติหาย)
                                        </button>
                                    </div>

                                    <div className="rounded-2xl flex flex-col gap-3" style={{ padding: 16, background: '#F8FAFE', border: '1px solid #EDF1F8' }}>
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-lg grid place-items-center bg-white" style={{ color: 'var(--pm-warn)' }}>
                                                <Building2 size={20} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-semibold">ล้างสต็อกรายสาขาเป็น 0</div>
                                                <p className="pm-sub" style={{ fontSize: 13 }}>กรณีข้อมูลผิดพลาดรุนแรง</p>
                                            </div>
                                        </div>
                                        {/* ปิดใช้งาน (P0-3) : เขียนยอดเป็น 0 โดยไม่เกิดรายการ — ให้ใช้ใบปรับยอดที่มีเลขอ้างอิงแทน */}
                                        <button
                                            disabled
                                            title="ปิดใช้งานแล้ว — ใช้ปรับยอดใน Admin Control (ต้องอ้างเลขใบตรวจนับ)"
                                            className="pm-btn pm-btn-ghost w-full"
                                            style={{ minHeight: 44, fontSize: 14, color: 'var(--pm-muted)' }}
                                        >
                                            <Lock size={15} /> ปิดใช้งานแล้ว (ใช้ใบปรับยอดแทน)
                                        </button>
                                    </div>
                                </div>

                                {/* เครื่องมือวิเคราะห์สต็อก */}
                                <StockAnalyzer transactions={transactions} stock={stock} />
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* หน้าต่างเพิ่มข้อมูล */}
            {isAddModalOpen && (
                <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center md:p-4" style={{ background: 'rgba(11,31,94,.45)' }}>
                    <div className="pm-page bg-white w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] rounded-t-2xl md:rounded-2xl shadow-2xl">
                        <div className="flex justify-between items-center shrink-0" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                            <h2 className="pm-h flex items-center gap-2">
                                <Plus size={20} style={{ color: 'var(--pm-blue)' }} />
                                {activeSection === 'pallets' ? 'เพิ่มชนิดพาเลท' : 'เพิ่มสาขา / คู่ค้า'}
                            </h2>
                            <button
                                aria-label="ปิด"
                                onClick={() => setIsAddModalOpen(false)}
                                className="w-11 h-11 rounded-xl grid place-items-center"
                                style={{ color: 'var(--pm-muted)' }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={activeSection === 'pallets' ? handleAddPallet : handleAddLocation} className="space-y-4 overflow-y-auto" style={{ padding: 16 }}>
                            {activeSection === 'pallets' ? (
                                <>
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">รหัส (ห้ามซ้ำ)</label>
                                        <input required type="text" value={newPallet.id || ''} onChange={e => setNewPallet({ ...newPallet, id: e.target.value as any })} className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors" placeholder="เช่น plastic_blue" />
                                    </div>
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ชื่อที่แสดง</label>
                                        <input required type="text" value={newPallet.name || ''} onChange={e => setNewPallet({ ...newPallet, name: e.target.value })} className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors" placeholder="ชื่อพาเลท" />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">วัสดุ</label>
                                            <select aria-label="เลือกวัสดุ" value={newPallet.material} onChange={e => setNewPallet({ ...newPallet, material: e.target.value as any })} className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors">
                                                <option value="wood">ไม้</option>
                                                <option value="plastic">พลาสติก</option>
                                                <option value="metal">เหล็ก</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ประเภท</label>
                                            <select aria-label="เลือกประเภทพาเลท" value={newPallet.isRental ? 'rental' : 'owned'} onChange={e => setNewPallet({ ...newPallet, isRental: e.target.value === 'rental' })} className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors">
                                                <option value="owned">ของบริษัท</option>
                                                <option value="rental">เช่า</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">สี</label>
                                        <div className="grid grid-cols-8 gap-2">
                                            {[
                                                'bg-red-600', 'bg-orange-500', 'bg-amber-400', 'bg-green-600',
                                                'bg-blue-600', 'bg-indigo-600', 'bg-purple-600', 'bg-gray-400'
                                            ].map(color => (
                                                <button
                                                    key={color}
                                                    type="button"
                                                    onClick={() => setNewPallet({ ...newPallet, color })}
                                                    className={`w-9 h-9 rounded-lg border-2 transition-all ${newPallet.color === color ? 'border-[#0B1F5E] scale-110 shadow-md' : 'border-transparent'
                                                        } ${color}`}
                                                    aria-label={`เลือกสี ${color}`}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ชื่อสาขา / คู่ค้า</label>
                                        <input required type="text" value={newLocation.name} onChange={e => setNewLocation({ ...newLocation, name: e.target.value })} className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors" placeholder="เช่น สาขาบางนา" />
                                    </div>
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">กลุ่ม</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button type="button" onClick={() => setNewLocation({ ...newLocation, type: 'internal', subType: 'BRANCH' })} className={`pm-chip ${newLocation.type === 'internal' ? 'pm-on' : ''}`}>ของบริษัท</button>
                                            <button type="button" onClick={() => setNewLocation({ ...newLocation, type: 'external', subType: 'customer' })} className={`pm-chip ${newLocation.type === 'external' ? 'pm-on' : ''}`}>คู่ค้าภายนอก</button>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ประเภท</label>
                                        <select aria-label="เลือกประเภทสถานที่" value={newLocation.subType} onChange={e => setNewLocation({ ...newLocation, subType: e.target.value })} className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors">
                                            {newLocation.type === 'internal' ? (
                                                <>
                                                    <option value="BRANCH">สาขา</option>
                                                    <option value="HUB">ศูนย์กระจายสินค้า</option>
                                                </>
                                            ) : (
                                                <>
                                                    <option value="customer">ลูกค้า</option>
                                                    <option value="provider">ผู้ให้บริการ</option>
                                                </>
                                            )}
                                        </select>
                                    </div>
                                </>
                            )}
                            <button type="submit" className="pm-btn pm-btn-primary w-full">
                                <Save size={18} /> บันทึก
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

const ThresholdsEditor: React.FC<{ branches: Branch[], pallets: PalletType[] }> = ({ branches, pallets }) => {
    const { thresholds, updateThresholds } = useStock();
    const [localThresholds, setLocalThresholds] = useState<any>(null);

    const displayOptions = useMemo(() => {
        return [
            { id: 'ALL', name: 'ยอดรวมทั้งบริษัท' },
            ...branches.map(b => ({ id: b.id, name: b.name }))
        ];
    }, [branches]);

    useEffect(() => {
        if (thresholds) {
            setLocalThresholds(thresholds);
        } else {
            const initial: any = {};
            displayOptions.forEach(opt => {
                initial[opt.id] = {};
            });
            setLocalThresholds(initial);
        }
    }, [thresholds, displayOptions]);

    const handleUpdate = (branchId: string, palletId: string, field: 'min' | 'max', value: string) => {
        const numVal = parseInt(value) || 0;
        const next = { ...localThresholds };
        if (!next[branchId]) next[branchId] = {};
        if (!next[branchId][palletId]) next[branchId][palletId] = { min: 0, max: 0 };
        next[branchId][palletId] = { ...next[branchId][palletId], [field]: numVal };
        setLocalThresholds(next);
    };

    const handleSave = async () => {
        try {
            await updateThresholds(localThresholds);
            Swal.fire('สำเร็จ', 'บันทึกเกณฑ์สต็อกเรียบร้อยแล้ว', 'success');
        } catch (e) {
            Swal.fire('ผิดพลาด', 'ไม่สามารถบันทึกข้อมูลได้', 'error');
        }
    };

    if (!localThresholds) return <div className="p-8 text-center pm-sub" style={{ fontSize: 14 }}>กำลังโหลดเกณฑ์...</div>;

    return (
        <div style={{ padding: 16 }}>
            <div className="flex items-center gap-3 flex-wrap mb-4">
                <p className="pm-sub" style={{ fontSize: 13 }}>ใส่ยอดต่ำสุด / สูงสุดต่อชนิดพาเลท ระบบจะเตือนเมื่อยอดหลุดช่วงนี้</p>
                <button
                    onClick={handleSave}
                    className="pm-btn pm-btn-primary ml-auto"
                    style={{ minHeight: 44, padding: '8px 16px', fontSize: 15 }}
                >
                    <Save size={18} /> บันทึกทั้งหมด
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {displayOptions.map(option => (
                    <div key={option.id} className="rounded-2xl overflow-hidden" style={{ border: option.id === 'ALL' ? '1.5px solid var(--pm-blue)' : '1px solid #EDF1F8', background: '#fff' }}>
                        <div className="flex items-center justify-between gap-2" style={{ padding: '10px 14px', background: option.id === 'ALL' ? 'var(--pm-blue-soft)' : '#F8FAFE', borderBottom: '1px solid var(--pm-line)' }}>
                            <span className="font-semibold" style={{ color: 'var(--pm-navy)' }}>{option.name}</span>
                            <span className="pm-sub">{option.id === 'ALL' ? 'รวมทุกสาขา' : option.id}</span>
                        </div>
                        <div className="space-y-3" style={{ padding: 14 }}>
                            {pallets.map(pallet => {
                                const thresh = localThresholds[option.id]?.[pallet.id] || { min: 0, max: 0 };
                                const isHex = !pallet.color.startsWith('bg-');
                                const dotStyle = isHex ? { backgroundColor: pallet.color } : {};

                                return (
                                    <div key={pallet.id} className="space-y-1.5">
                                        <div className="flex items-center gap-2">
                                            <div
                                                className={`w-2.5 h-2.5 rounded-sm ${!isHex ? pallet.color : ''}`}
                                                {...(isHex ? { style: dotStyle } : {})}
                                            />
                                            <span className="text-[13px] font-medium">{pallet.name}</span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div className="relative">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] pm-sub">ต่ำสุด</span>
                                                <input
                                                    type="number"
                                                    title={`ยอดต่ำสุด ${pallet.name}`}
                                                    aria-label={`ยอดต่ำสุด ${pallet.name}`}
                                                    value={thresh.min}
                                                    onChange={(e) => handleUpdate(option.id, pallet.id, 'min', e.target.value)}
                                                    className="w-full h-11 pl-14 pr-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] font-semibold text-right focus:border-[#0A4FE0] outline-none pm-num"
                                                />
                                            </div>
                                            <div className="relative">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] pm-sub">สูงสุด</span>
                                                <input
                                                    type="number"
                                                    title={`ยอดสูงสุด ${pallet.name}`}
                                                    aria-label={`ยอดสูงสุด ${pallet.name}`}
                                                    value={thresh.max}
                                                    onChange={(e) => handleUpdate(option.id, pallet.id, 'max', e.target.value)}
                                                    className="w-full h-11 pl-14 pr-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] font-semibold text-right focus:border-[#0A4FE0] outline-none pm-num"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default SettingsTab;
