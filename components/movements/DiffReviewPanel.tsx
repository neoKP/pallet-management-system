import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { Transaction } from '../../types';
import { BRANCHES, PALLET_TYPES } from '../../constants';
import { useStock } from '../../contexts/StockContext';
import { useAuth } from '../../contexts/AuthContext';
import { DiffResolution } from '../../utils/stockMutation';
import { bangkokDate } from '../../utils/ledger';
import { PALLET_SHORT } from '../../utils/palletUi';

/**
 * "รอตรวจสอบ" (แผนพัฒนา P1-3) : ส่วนขาด / เกิน / ผิดชนิด จากการรับโอน
 * เดิมส่วนขาดถูกบวกคืนต้นทางเงียบ ๆ — ตอนนี้ค้างไว้ที่นี่ให้ Admin ปิดเรื่องพร้อมเหตุผล
 * ทุกคนในสาขาที่เกี่ยวข้องเห็นรายการ (ปิดเรื่องได้เฉพาะ Admin)
 */
const branchName = (id?: string) => BRANCHES.find(b => b.id === id)?.name || id || '-';
const palletName = (id: string) => (PALLET_SHORT as Record<string, string>)[id] || PALLET_TYPES.find(p => p.id === id)?.name || id;

const OPTIONS: Record<'SHORT' | 'OVER', { value: DiffResolution; label: string }[]> = {
    SHORT: [
        { value: 'LOST', label: 'ยืนยันว่าหาย (ต้นทางถูกหักตามเดิม)' },
        { value: 'RETURN_SOURCE', label: 'ของยังอยู่ต้นทาง (คืนยอดต้นทาง)' },
        { value: 'FOUND_DEST', label: 'เจอที่ปลายทางภายหลัง (บวกยอดปลายทาง)' },
    ],
    OVER: [
        { value: 'ACCEPT', label: 'รับไว้ตามจริง (ไม่หักใคร)' },
        { value: 'FROM_SOURCE', label: 'ต้นทางส่งเกินจริง (หักยอดต้นทาง)' },
    ],
};

interface Props { selectedBranch: string }

const DiffReviewPanel: React.FC<Props> = ({ selectedBranch }) => {
    const { transactions, resolveDiff } = useStock();
    const { currentUser } = useAuth();
    const [busy, setBusy] = useState(false);
    const isAdmin = currentUser?.role === 'ADMIN';

    const open = useMemo(() => transactions
        .filter((t: Transaction) => t && (t.difKind === 'SHORT' || t.difKind === 'OVER') && t.difStatus === 'OPEN'
            && (t.difFrom === selectedBranch || t.difTo === selectedBranch || isAdmin && selectedBranch === ('ALL' as any)))
        .sort((a, b) => a.id - b.id), [transactions, selectedBranch, isAdmin]);

    if (!open.length) return null;

    const close = async (t: Transaction) => {
        const kind = t.difKind as 'SHORT' | 'OVER';
        const { value } = await Swal.fire({
            title: `ปิดเรื่อง ${t.difOf}`,
            html: `${kind === 'SHORT' ? 'ส่วนขาด' : 'ส่วนเกิน / ผิดชนิด'} <b>${palletName(t.palletId)} ${t.qty} ตัว</b><br/>` +
                `<small>${branchName(t.difFrom)} → ${branchName(t.difTo)}</small>` +
                `<select id="dif-res" class="swal2-select" style="width:90%">${OPTIONS[kind].map(o => `<option value="${o.value}">${o.label}</option>`).join('')}</select>` +
                `<input id="dif-reason" class="swal2-input" placeholder="เหตุผล / สิ่งที่ตรวจพบ (อย่างน้อย 5 ตัวอักษร)">`,
            showCancelButton: true,
            confirmButtonText: 'ปิดเรื่อง',
            cancelButtonText: 'ยกเลิก',
            focusConfirm: false,
            preConfirm: () => {
                const res = (document.getElementById('dif-res') as HTMLSelectElement).value as DiffResolution;
                const reason = (document.getElementById('dif-reason') as HTMLInputElement).value.trim();
                if (reason.length < 5) { Swal.showValidationMessage('กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร'); return false; }
                return { res, reason };
            },
        });
        if (!value || busy) return;
        try {
            setBusy(true);
            await resolveDiff(t.id, value.res, value.reason);
            Swal.fire({ icon: 'success', title: 'ปิดเรื่องแล้ว', timer: 1500, showConfirmButton: false });
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'ปิดเรื่องไม่สำเร็จ', text: e?.message || 'กรุณาลองใหม่' });
        } finally {
            setBusy(false);
        }
    };

    const today = bangkokDate();
    return (
        <div className="pm-card" style={{ padding: 14, borderColor: '#F8D9AE', background: 'var(--pm-warn-soft)' }}>
            <div className="mb-3">
                <div className="flex items-center gap-2">
                    <AlertTriangle className="text-amber-600 shrink-0" size={20} />
                    <h3 className="whitespace-nowrap" style={{ fontWeight: 600, fontSize: 17, color: '#8A4B00' }}>รอตรวจสอบ ({open.length})</h3>
                </div>
                <div className="text-xs text-amber-700 mt-0.5">ส่วนขาด / เกิน / ผิดชนิดจากการรับโอน · {isAdmin ? 'กดปิดเรื่องพร้อมเหตุผล' : 'Admin เป็นผู้ปิดเรื่อง'}</div>
            </div>
            <div className="space-y-2">
                {open.map(t => {
                    const days = Math.max(0, Math.round((Date.parse(today) - Date.parse(bangkokDate(Date.parse(t.createdAt || t.date)))) / 86400000));
                    return (
                        <div key={t.id} className="flex flex-wrap items-center gap-3 bg-white rounded-xl px-3 py-3" style={{ border: '1px solid #F8D9AE' }}>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${t.difKind === 'SHORT' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                                {t.difKind === 'SHORT' ? 'ขาด' : 'เกิน / ผิดชนิด'}
                            </span>
                            <span className="font-bold text-slate-800">{palletName(t.palletId)} {t.qty} ตัว</span>
                            <span className="text-sm text-slate-500">{t.difOf} · {branchName(t.difFrom)} → {branchName(t.difTo)}</span>
                            <span className={`text-xs ${days > 3 ? 'text-red-600 font-bold' : 'text-slate-400'}`}>ค้าง {days} วัน</span>
                            {isAdmin ? (
                                <button onClick={() => close(t)} disabled={busy}
                                    className="ml-auto pm-btn pm-btn-gold" style={{ minHeight: 40, padding: '6px 14px', fontSize: 14 }}>
                                    <CheckCircle2 size={16} /> ปิดเรื่อง
                                </button>
                            ) : null}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default DiffReviewPanel;
