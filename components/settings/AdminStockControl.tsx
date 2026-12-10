import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, RefreshCw, History, Search, AlertCircle, Building2, Truck } from 'lucide-react';
import { useStock } from '../../contexts/StockContext';
import { BRANCHES, EXTERNAL_PARTNERS, PALLET_TYPES } from '../../constants';
import { PalletId, BranchId } from '../../types';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import Swal from 'sweetalert2';
import { format } from 'date-fns';
import { calculatePartnerBalance } from '../../utils/businessLogic';
import { ADJUST_REF_MAX_LENGTH, ADJUST_REF_MIN_LENGTH } from '../../utils/auditControls';
import { AuditToolsPanel } from './AuditToolsPanel';
import { isBorrowFromPartner, partnerAdjustSignError } from '../../utils/partnerDebt';


interface AdminStockControlProps {
    userName: string;
}

export const AdminStockControl: React.FC<AdminStockControlProps> = ({ userName }) => {
    const { stock, transactions, adjustStock } = useStock();
    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState<'ALL' | 'BRANCH' | 'PARTNER'>('ALL');
    const [showAuditOnly, setShowAuditOnly] = useState(false);

    // Get all entities (Branches + Partners) - ROBUST & STRICT
    const entities = useMemo(() => {
        // 1. Internal Branches
        const branches = BRANCHES.map(b => ({ id: b.id, name: b.name, type: 'BRANCH' as const }));

        // 2. Virtual Loscam Main Account (Manually Added)
        const loscamMain = { id: 'loscam_wangnoi', name: 'Loscam (Main Account)', type: 'PARTNER' as const };

        // 3. External Partners (Filter out Blocked IDs)
        // BLOCK: 'neo_corp' (Hidden), 'loscam_wangnoi' (Replaced by Virtual Main)
        const BLOCKED_IDS = ['neo_corp', 'loscam_wangnoi'];
        const partners = EXTERNAL_PARTNERS
            .filter(p => !BLOCKED_IDS.includes(p.id))
            .map(p => ({ id: p.id, name: p.name, type: 'PARTNER' as const }));

        // 4. Combine
        const all = [...branches, loscamMain, ...partners];

        return all.filter(e => {
            const matchesSearch = e.name.toLowerCase().includes(searchQuery.toLowerCase()) || e.id.toLowerCase().includes(searchQuery.toLowerCase());
            const matchesFilter = filterType === 'ALL' || e.type === filterType;
            return matchesSearch && matchesFilter;
        });
    }, [searchQuery, filterType]);

    // Calculate Partner Balances using unified logic
    const getPartnerBalance = (partnerId: string, palletId: PalletId) => {
        return calculatePartnerBalance(transactions, partnerId, palletId);
    };

    const handleAdjust = async (targetId: string, palletId: PalletId, currentQty: number) => {
        let extraInfoHtml = '';
        // คู่ค้าที่เรายืมพาเลทมา : ยอดติดลบ = เรายังต้องคืน (สูตร getPartnerBalanceContribution)
        // กันพิมพ์ยอดค้างเป็นบวก ซึ่งระบบจะอ่านว่า "คืนเกิน" และไม่นับเป็นยอดยืม
        const signHintHtml = isBorrowFromPartner(targetId)
            ? `<div class="bg-amber-50 p-3 rounded-lg border border-amber-200 text-[13px] text-amber-800">ยอดคู่ค้า : <b>ติดลบ = เรายังต้องคืน</b> เช่น ค้างคืน 500 ตัว ให้ใส่ <b>-500</b> · คืนครบแล้วใส่ 0</div>`
            : '';

        // Special logic to show breakdown for Loscam Main Account
        if (targetId === 'loscam_wangnoi' && palletId === 'loscam_red') {
            const totalBorrowed = transactions
                .filter(t => t.status === 'COMPLETED' && t.palletId === 'loscam_red' && t.source === 'neo_corp')
                .reduce((sum, t) => sum + t.qty, 0);

            const totalReturned = transactions
                .filter(t => t.status === 'COMPLETED' && t.palletId === 'loscam_red' && t.dest === 'loscam_wangnoi')
                .reduce((sum, t) => sum + t.qty, 0);

            extraInfoHtml = `
                <div class="bg-blue-50 p-3 rounded-lg mb-4 border border-blue-100">
                    <p class="text-[12px] font-bold text-blue-600 mb-2">ยอดค้างคืน Loscam</p>
                    <div class="flex justify-between items-center mb-1">
                        <span class="text-xs text-slate-600">รับจาก Neo Corp (หนี้):</span>
                        <span class="text-xs font-black text-slate-900">${totalBorrowed.toLocaleString()}</span>
                    </div>
                    <div class="flex justify-between items-center border-b border-blue-200 pb-1 mb-1">
                        <span class="text-xs text-slate-600">คืน Loscam Wangnoi (ใช้หนี้):</span>
                        <span class="text-xs font-black text-emerald-600">-${totalReturned.toLocaleString()}</span>
                    </div>
                    <div class="flex justify-between items-center pt-1">
                        <span class="text-xs font-bold text-slate-800">คงเหลือต้องคืน:</span>
                        <span class="text-sm font-black text-blue-700">${(totalBorrowed - totalReturned).toLocaleString()}</span>
                    </div>
                </div>
            `;
        }

        const { value: formValues } = await Swal.fire({
            title: 'ปรับยอดสต็อก (Admin)',
            html:
                `<div class="text-left space-y-4">
                    ${extraInfoHtml}
                    ${signHintHtml}
                    <p class="text-xs text-slate-500 mb-4">ปรับปรุงสต๊อกของ: <b>${[...BRANCHES, ...EXTERNAL_PARTNERS, { id: 'loscam_wangnoi', name: 'Loscam (Main Account)' }].find(e => e.id === targetId)?.name}</b><br/>ประเภทพาเลท: <b>${PALLET_TYPES.find(p => p.id === palletId)?.name}</b></p>
                    <label class="block text-sm font-bold text-slate-700 mb-1">ยอดปัจจุบัน: ${currentQty}</label>
                    <input id="swal-new-qty" type="number" class="swal2-input w-full m-0" placeholder="ระบุจำนวนที่ถูกต้อง (ยอดใหม่)" value="${currentQty}">
                    <label class="block text-sm font-bold text-slate-700 mt-4 mb-1">เหตุผลการปรับปรุง <span class="text-red-500">*</span></label>
                    <textarea id="swal-reason" class="swal2-textarea w-full m-0" placeholder="เช่น นับจริงหายไป 5 ใบ, แก้ไขยอดเริ่มต้น"></textarea>
                    <label class="block text-sm font-bold text-slate-700 mt-4 mb-1">เลขที่อ้างอิง (CAR/PAR หรือใบตรวจนับ) <span class="text-red-500">*</span></label>
                    <input id="swal-reference" type="text" maxlength="${ADJUST_REF_MAX_LENGTH}" class="swal2-input w-full m-0" placeholder="เช่น CAR-26-001">
                    <p class="text-[10px] text-slate-400 mt-1">ไม่บังคับเฉพาะกรณีตั้งยอดเริ่มต้นระบบ</p>
                    <div class="flex items-center gap-2 mt-4">
                        <input type="checkbox" id="swal-is-initial" class="w-4 h-4">
                        <label for="swal-is-initial" class="text-sm font-bold text-slate-600">เป็นยอดเริ่มต้นระบบ</label>
                    </div>
                    <div id="lot-date-container" class="mt-4 hidden animate-in fade-in slide-in-from-top-1">
                        <label class="block text-sm font-bold text-slate-700 mb-1">วันที่เริ่มนับวันยืม</label>
                        <input id="swal-custom-date" type="date" class="swal2-input w-full m-0" value="${new Date().toISOString().split('T')[0]}">
                        <p class="text-[11px] text-blue-500 mt-1">ใช้เป็นวันเริ่มต้นคำนวณอายุค้าง</p>
                    </div>
                </div>`,
            didOpen: () => {
                const checkbox = document.getElementById('swal-is-initial') as HTMLInputElement;
                const container = document.getElementById('lot-date-container');
                checkbox.addEventListener('change', (e: any) => {
                    if (e.target.checked) {
                        container?.classList.remove('hidden');
                    } else {
                        container?.classList.add('hidden');
                    }
                });
            },
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'บันทึกการปรับปรุง',
            cancelButtonText: 'ยกเลิก',
            preConfirm: () => {
                const newQtyStr = (document.getElementById('swal-new-qty') as HTMLInputElement).value;
                const reason = (document.getElementById('swal-reason') as HTMLTextAreaElement).value;
                const isInitial = (document.getElementById('swal-is-initial') as HTMLInputElement).checked;
                const customDate = (document.getElementById('swal-custom-date') as HTMLInputElement).value;
                const referenceDocNo = (document.getElementById('swal-reference') as HTMLInputElement).value.trim();

                if (!newQtyStr || reason.length < 5) {
                    Swal.showValidationMessage('กรุณากรอกจำนวนและเหตุผล (อย่างน้อย 5 ตัวอักษร)');
                    return false;
                }
                const newQty = Number(newQtyStr);
                if (!Number.isInteger(newQty)) {
                    Swal.showValidationMessage('ยอดใหม่ต้องเป็นจำนวนเต็ม');
                    return false;
                }
                const signError = partnerAdjustSignError(targetId, newQty);
                if (signError) {
                    Swal.showValidationMessage(signError);
                    return false;
                }
                if (!isInitial && referenceDocNo.length < ADJUST_REF_MIN_LENGTH) {
                    Swal.showValidationMessage('กรุณาระบุเลขที่อ้างอิง เช่น เลขที่ CAR/PAR หรือเลขที่ใบตรวจนับ');
                    return false;
                }
                return { newQty, reason, isInitial, customDate, referenceDocNo };
            }
        });

        if (formValues) {
            try {
                await adjustStock({
                    expectedQty: currentQty, // ยอดที่เห็นตอนเปิดหน้าต่าง
                    targetId,
                    palletId,
                    newQty: formValues.newQty,
                    reason: formValues.reason,
                    userName,
                    isInitial: formValues.isInitial,
                    customDate: formValues.isInitial ? formValues.customDate : undefined,
                    referenceDocNo: formValues.referenceDocNo
                });
                Swal.fire({ icon: 'success', title: 'ปรับปรุงสำเร็จ', text: 'อัปเดตยอดสต็อก และบันทึกประวัติการปรับยอดแล้ว', timer: 2000 });
            } catch (error: any) {
                Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: error.message });
            }
        }
    };

    const auditLogs = useMemo(() => {
        return transactions
            .filter(t => t.type === 'ADJUST' || t.isInitial)
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [transactions]);

    // ชื่อเป้าหมายในประวัติ — หาแบบเดิม (สาขา + คู่ค้า ไม่พบใช้รหัส)
    const placeNameOf = (id: string) => [...BRANCHES, ...EXTERNAL_PARTNERS].find(x => x.id === id)?.name || id;

    return (
        <div className="space-y-4">
            <AuditToolsPanel userName={userName} />

            <div className="pm-card" style={{ padding: 14 }}>
                <div className="flex flex-col md:flex-row md:items-center gap-3">
                    <div className="grid grid-cols-2 gap-2 md:w-auto">
                        <button
                            type="button"
                            onClick={() => setShowAuditOnly(false)}
                            className={`pm-chip ${!showAuditOnly ? 'pm-on' : ''}`}
                        >
                            ยอดปัจจุบัน / ปรับยอด
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowAuditOnly(true)}
                            className={`pm-chip ${showAuditOnly ? 'pm-on' : ''}`}
                        >
                            ประวัติการปรับยอด ({auditLogs.length})
                        </button>
                    </div>

                    {!showAuditOnly && (
                        <div className="flex items-center gap-2 md:ml-auto">
                            <div className="relative flex-1 md:w-64">
                                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pm-muted)' }} />
                                <input
                                    type="text"
                                    placeholder="ค้นสาขา / คู่ค้า"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    className="w-full h-11 pl-9 pr-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[14px] focus:border-[#0A4FE0] outline-none"
                                />
                            </div>
                            <select
                                value={filterType}
                                onChange={(e: any) => setFilterType(e.target.value)}
                                className="h-11 px-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[14px] focus:border-[#0A4FE0] outline-none"
                                aria-label="กรองกลุ่ม"
                            >
                                <option value="ALL">ทั้งหมด</option>
                                <option value="BRANCH">สาขาของบริษัท</option>
                                <option value="PARTNER">คู่ค้าภายนอก</option>
                            </select>
                        </div>
                    )}
                </div>
            </div>

            {showAuditOnly ? (
                <div className="pm-card overflow-hidden">
                    <div className="flex items-center gap-2" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                        <History size={20} style={{ color: 'var(--pm-navy)' }} />
                        <h3 className="pm-h">ประวัติการปรับยอด</h3>
                    </div>
                    {auditLogs.length === 0 ? (
                        <div className="py-16 text-center pm-sub" style={{ fontSize: 14 }}>ยังไม่มีประวัติการปรับยอด</div>
                    ) : (
                        <>
                            {/* มือถือ */}
                            <div className="md:hidden">
                                {auditLogs.map(log => {
                                    const targetId = log.source === 'SYSTEM_ADJUSTMENT' ? log.dest : log.source;
                                    const delta = log.source === 'SYSTEM_ADJUSTMENT' ? log.qty : -log.qty;
                                    return (
                                        <div key={log.id} className="pm-line" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                                            <div className="flex items-center gap-2">
                                                <b className="text-[15px] truncate">{placeNameOf(targetId)}</b>
                                                <span className={`ml-auto pm-pill ${delta > 0 ? 'pm-p-ok' : 'pm-p-bad'} pm-num`}>{delta > 0 ? '+' : ''}{delta}</span>
                                            </div>
                                            <div className="flex items-center gap-2 text-[13px]">
                                                <i className="pm-dot" style={{ background: PALLET_DOT[log.palletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                                                {PALLET_SHORT[log.palletId] || PALLET_TYPES.find(p => p.id === log.palletId)?.name}
                                                <span className="pm-sub" style={{ textDecoration: 'line-through' }}>{log.previousQty}</span>→<b className="pm-num">{(log.previousQty || 0) + delta}</b>
                                            </div>
                                            <div className="text-[13px]">{log.note}</div>
                                            <div className="pm-sub">
                                                {format(new Date(log.date), 'dd/MM/yyyy HH:mm')} · {log.docNo}{log.referenceDocNo ? ` · อ้างอิง ${log.referenceDocNo}` : ''} · {log.adjustedBy || 'SYSTEM'}
                                                {log.isInitial && <span className="pm-pill pm-p-blue ml-1" style={{ fontSize: 11, padding: '0 8px' }}>ยอดเริ่มต้น</span>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {/* จอใหญ่ */}
                            <div className="hidden md:block overflow-x-auto">
                                <table className="pm-table">
                                    <thead>
                                        <tr>
                                            <th style={{ paddingLeft: 16 }}>วันที่ / เลขที่</th>
                                            <th>สาขา / คู่ค้า</th>
                                            <th>เปลี่ยนจาก → เป็น</th>
                                            <th>เหตุผล / ผู้ปรับ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {auditLogs.map(log => {
                                            const targetId = log.source === 'SYSTEM_ADJUSTMENT' ? log.dest : log.source;
                                            const delta = log.source === 'SYSTEM_ADJUSTMENT' ? log.qty : -log.qty;

                                            return (
                                                <tr key={log.id}>
                                                    <td className="whitespace-nowrap" style={{ paddingLeft: 16 }}>
                                                        <div style={{ fontWeight: 600 }}>{format(new Date(log.date), 'dd/MM/yyyy HH:mm')}</div>
                                                        <div className="pm-sub">{log.docNo}</div>
                                                    </td>
                                                    <td>
                                                        <b>{placeNameOf(targetId)}</b>
                                                        <div className="inline-flex items-center gap-1.5 pm-sub" style={{ display: 'flex' }}>
                                                            <i className="pm-dot" style={{ background: PALLET_DOT[log.palletId] || '#667085', width: 9, height: 9, borderRadius: 2 }} />
                                                            {PALLET_SHORT[log.palletId] || PALLET_TYPES.find(p => p.id === log.palletId)?.name}
                                                        </div>
                                                    </td>
                                                    <td className="whitespace-nowrap">
                                                        <span className="pm-sub" style={{ textDecoration: 'line-through', fontSize: 14 }}>{log.previousQty}</span>
                                                        {' → '}
                                                        <b className="pm-num">{(log.previousQty || 0) + delta}</b>
                                                        {' '}
                                                        <span className={`pm-pill ${delta > 0 ? 'pm-p-ok' : 'pm-p-bad'} pm-num`} style={{ fontSize: 12 }}>{delta > 0 ? '+' : ''}{delta}</span>
                                                    </td>
                                                    <td>
                                                        <div>{log.note}</div>
                                                        {log.referenceDocNo && <div className="text-[12px]" style={{ color: 'var(--pm-blue)' }}>อ้างอิง : {log.referenceDocNo}</div>}
                                                        <div className="pm-sub flex items-center gap-1 mt-0.5">
                                                            <ShieldAlert size={11} /> {log.adjustedBy || 'SYSTEM'}
                                                            {log.isInitial && <span className="pm-pill pm-p-blue ml-1" style={{ fontSize: 11, padding: '0 8px' }}>ยอดเริ่มต้น</span>}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3">
                    {entities.map(e => (
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            key={e.id}
                            className="pm-card flex flex-col xl:flex-row xl:items-center gap-4"
                            style={{ padding: 16 }}
                        >
                            <div className="flex items-center gap-3 xl:w-56 shrink-0">
                                <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={e.type === 'BRANCH' ? { background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)' } : { background: 'var(--pm-warn-soft)', color: 'var(--pm-warn)' }}>
                                    {e.type === 'BRANCH' ? <Building2 size={20} /> : <Truck size={20} />}
                                </div>
                                <div className="min-w-0">
                                    <h4 className="font-semibold text-[16px] leading-tight" style={{ color: 'var(--pm-navy)' }}>{e.name}</h4>
                                    <p className="pm-sub">{e.id} · {e.type === 'BRANCH' ? 'สาขา' : 'คู่ค้า'}</p>
                                </div>
                            </div>

                            <div className={`flex-1 grid gap-2 ${e.id === 'loscam_wangnoi' ? 'grid-cols-1 max-w-[260px]' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6'}`}>
                                {PALLET_TYPES.map(pt => {
                                    // STRICT RULE FOR LOSCAM MAIN ACCOUNT: ONLY RED
                                    if (e.id === 'loscam_wangnoi') {
                                        if (pt.id !== 'loscam_red') return null;
                                    }

                                    // STRICT RULE: Filter Allowed Pallets for Other Partners
                                    else if (e.type === 'PARTNER') {
                                        const partnerDef = EXTERNAL_PARTNERS.find(p => p.id === e.id);
                                        if (partnerDef && !partnerDef.allowedPallets?.includes(pt.id)) {
                                            return null;
                                        }
                                    }

                                    const currentQty = e.type === 'BRANCH' ? (stock[e.id as BranchId]?.[pt.id] || 0) : getPartnerBalance(e.id, pt.id);

                                    // Create filtered transaction sets for specific branch breakdowns
                                    const sai3Txs = transactions.filter(t => t.source === 'sai3' || t.dest === 'sai3');
                                    const hubTxs = transactions.filter(t => t.source === 'hub_nw' || t.dest === 'hub_nw');

                                    // Calculate specific balances
                                    const sai3Balance = e.type === 'PARTNER' ? calculatePartnerBalance(sai3Txs, e.id, pt.id) : 0;
                                    const hubBalance = e.type === 'PARTNER' ? calculatePartnerBalance(hubTxs, e.id, pt.id) : 0;
                                    const showBreakdown = e.type === 'PARTNER' && (sai3Balance !== 0 || hubBalance !== 0);

                                    return (
                                        <div key={pt.id} className="rounded-xl" style={{ padding: '10px 12px', background: '#F8FAFE', border: '1px solid #EDF1F8' }}>
                                            <div className="flex items-center gap-1.5 text-[13px] mb-1 min-w-0">
                                                <i className="pm-dot" style={{ background: PALLET_DOT[pt.id as PalletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                                                <span className="truncate">{PALLET_SHORT[pt.id as PalletId] || pt.name}</span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="pm-num text-[22px] font-bold" style={{ color: String(currentQty) !== '0' ? 'var(--pm-ink)' : '#B4BCCF' }}>{currentQty}</span>
                                                <button
                                                    onClick={() => handleAdjust(e.id, pt.id, currentQty)}
                                                    className="w-11 h-11 md:w-9 md:h-9 rounded-xl grid place-items-center border transition-colors shrink-0"
                                                    style={{ background: '#fff', color: 'var(--pm-blue)', borderColor: '#D5E3FF' }}
                                                    title="ปรับยอด"
                                                    aria-label={`ปรับยอด ${pt.name} ของ ${e.name}`}
                                                >
                                                    <RefreshCw size={15} />
                                                </button>
                                            </div>

                                            {/* แยกยอดคู่ค้าตามสาขา */}
                                            {showBreakdown && (
                                                <div className="flex flex-col gap-0.5 mt-1.5 pt-1.5" style={{ borderTop: '1px solid var(--pm-line)' }}>
                                                    {sai3Balance !== 0 && (
                                                        <div className="flex justify-between items-center text-[12px]">
                                                            <span className="pm-sub">สาย 3</span>
                                                            <b className="pm-num">{sai3Balance}</b>
                                                        </div>
                                                    )}
                                                    {hubBalance !== 0 && (
                                                        <div className="flex justify-between items-center text-[12px]">
                                                            <span className="pm-sub">NW</span>
                                                            <b className="pm-num">{hubBalance}</b>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            {/* ยอดหนี้ Loscam บัญชีหลัก */}
                            {e.id === 'loscam_wangnoi' && (
                                <div className="rounded-2xl flex flex-col gap-1.5 xl:min-w-[260px]" style={{ padding: 14, background: 'var(--pm-blue-soft)' }}>
                                    {(() => {
                                        // 1. Borrowed from Neo Corp (Standard IN)
                                        const totalBorrowed = transactions
                                            .filter(t => t.status === 'COMPLETED' && t.palletId === 'loscam_red' && t.source === 'neo_corp')
                                            .reduce((sum, t) => sum + t.qty, 0);

                                        // 2. Returned to Loscam Wangnoi (Standard OUT)
                                        const totalReturned = transactions
                                            .filter(t => t.status === 'COMPLETED' && t.palletId === 'loscam_red' && t.dest === 'loscam_wangnoi')
                                            .reduce((sum, t) => sum + t.qty, 0);

                                        // 3. Adjustments / Initial Balance (Specific to Loscam Main Account)
                                        // Note: For Partners, Adjustments affect the balance directly.
                                        // Positive Adjust = Increase Debt/Stock (Treat as Borrowed/Opening)
                                        // Negative Adjust = Decrease Debt/Stock (Treat as Returned/Correction)
                                        const totalAdjust = transactions
                                            .filter(t => (t.type === 'ADJUST' || t.isInitial) && t.palletId === 'loscam_red' && (t.source === 'loscam_wangnoi' || t.dest === 'loscam_wangnoi'))
                                            .reduce((sum, t) => {
                                                // If 'dest' is loscam_wangnoi, it means stock added TO it (positive)
                                                if (t.dest === 'loscam_wangnoi') return sum + t.qty;
                                                // If 'source' is loscam_wangnoi, it means stock removed FROM it (negative)
                                                return sum - t.qty;
                                            }, 0);

                                        const netDebt = totalBorrowed - totalReturned + totalAdjust;

                                        return (
                                            <>
                                                <div className="flex justify-between items-center text-[13px]">
                                                    <span className="pm-sub" style={{ fontSize: 13 }}>รับจาก Neo Corp</span>
                                                    <b className="pm-num">{totalBorrowed.toLocaleString()}</b>
                                                </div>
                                                <div className="flex justify-between items-center text-[13px]">
                                                    <span className="pm-sub" style={{ fontSize: 13 }}>ยอดยกมา / ปรับปรุง</span>
                                                    <b className="pm-num" style={{ color: totalAdjust >= 0 ? 'var(--pm-blue)' : 'var(--pm-bad)' }}>
                                                        {totalAdjust > 0 ? '+' : ''}{totalAdjust.toLocaleString()}
                                                    </b>
                                                </div>
                                                <div className="flex justify-between items-center text-[13px]">
                                                    <span className="pm-sub" style={{ fontSize: 13 }}>คืน Loscam</span>
                                                    <b className="pm-num" style={{ color: 'var(--pm-ok)' }}>-{totalReturned.toLocaleString()}</b>
                                                </div>
                                                <div className="w-full h-px my-1" style={{ background: '#C9D9FB' }} />
                                                <div className="flex justify-between items-center">
                                                    <span className="font-semibold text-[14px]" style={{ color: 'var(--pm-navy)' }}>คงค้างต้องคืน</span>
                                                    <b className="pm-num text-[18px]" style={{ color: netDebt > 0 ? 'var(--pm-bad)' : 'var(--pm-blue)' }}>{netDebt.toLocaleString()}</b>
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>
                            )}
                        </motion.div>
                    ))}

                    {entities.length === 0 && (
                        <div className="pm-card py-16 text-center">
                            <AlertCircle className="mx-auto mb-3" size={40} style={{ color: '#B4BCCF' }} />
                            <p className="pm-sub" style={{ fontSize: 14 }}>ไม่พบสาขา / คู่ค้าที่ค้นหา</p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
