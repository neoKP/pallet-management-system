import React, { useMemo, useState } from 'react';
import { Trash2, Pencil } from 'lucide-react';
import { Transaction, PalletId } from '../../types';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import { PALLET_TYPES } from '../../constants';
import { useStock } from '../../contexts/StockContext';
import { summarizeScrapByPallet } from '../../utils/stockMutation';
// @ts-ignore
import Swal from 'sweetalert2';

interface ScrappedReportTableProps {
    transactions: Transaction[];
}

const formatDate = (dateStr: string) => {
    try {
        if (!dateStr) return '-';
        return new Date(dateStr).toLocaleDateString('th-TH', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (e) {
        return dateStr;
    }
};

const ScrappedReportTable: React.FC<ScrappedReportTableProps> = ({ transactions }) => {
    const { updateTransaction } = useStock();
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editValue, setEditValue] = useState<string>('');

    // Filter only MAINTENANCE transactions that have scrapped quantity
    const scrappedTransactions = useMemo(() => {
        return transactions
            .filter((tx: Transaction) =>
                tx.type === 'MAINTENANCE' &&
                tx.status === 'COMPLETED' &&
                tx.noteExtended?.includes('SCRAP:')
            )
            .sort((a: Transaction, b: Transaction) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [transactions]);

    const handleSaveRevenue = async (tx: Transaction) => {
        const revenue = parseFloat(editValue);
        if (isNaN(revenue)) return;

        try {
            await updateTransaction({ ...tx, scrapRevenue: revenue });
            setEditingId(null);
            Swal.fire({
                icon: 'success',
                title: 'สำเร็จ',
                text: 'บันทึกรายได้เรียบร้อยแล้ว',
                timer: 1500,
                showConfirmButton: false
            });
        } catch (error: any) {
            // แสดงสาเหตุจริง เพื่อให้ผู้ใช้รู้ว่าติดอะไร (เช่น สต็อกไม่พอ)
            console.error('Save scrap revenue failed:', error);
            Swal.fire({
                icon: 'error',
                title: 'บันทึกไม่สำเร็จ',
                text: error?.message || 'ไม่สามารถบันทึกข้อมูลได้'
            });
        }
    };

    // Parse scrap quantity from noteExtended: "REPAIR: 5, SCRAP: 2"
    const getScrapQty = (noteExtended: string) => {
        const match = noteExtended.match(/SCRAP:\s*(\d+)/);
        return match ? parseInt(match[1]) : 0;
    };

    const totalScrapped = scrappedTransactions.reduce((sum: number, tx: Transaction) => sum + getScrapQty(tx.noteExtended || ''), 0);
    const totalRevenue = scrappedTransactions.reduce((sum: number, tx: Transaction) => sum + (tx.scrapRevenue || 0), 0);

    // ชนิดพาเลทที่ทิ้ง (แสดงผลอย่างเดียว)
    const ScrapKinds: React.FC<{ tx: Transaction }> = ({ tx }) => {
        // null = เอกสารเก่าที่ไม่ได้บันทึกชนิดพาเลทไว้ (ต่างจากอาเรย์ว่างที่แปลว่าไม่ได้ทิ้งอะไร)
        const scrapBreakdown = summarizeScrapByPallet(tx);
        if (scrapBreakdown === null) {
            // เอกสารที่บันทึกก่อนระบบจะเก็บชนิดพาเลทที่ทิ้ง — เป็นข้อจำกัดของข้อมูลเดิม ไม่ใช่ระบบผิดพลาด
            return <span className="pm-sub" style={{ fontSize: 13 }} title="เอกสารนี้บันทึกไว้ก่อนระบบจะเก็บชนิดพาเลทที่ทิ้ง จึงย้อนดูไม่ได้">ข้อมูลเดิม (ไม่ได้บันทึกชนิดไว้)</span>;
        }
        if (scrapBreakdown.length === 0) return <span className="pm-sub">—</span>;
        return (
            <span className="flex flex-wrap gap-x-3 gap-y-1">
                {scrapBreakdown.map(s => (
                    <span key={s.palletId} className="inline-flex items-center gap-1.5 text-[14px]">
                        <i className="pm-dot" style={{ background: PALLET_DOT[s.palletId as PalletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                        {PALLET_SHORT[s.palletId as PalletId] || PALLET_TYPES.find(p => p.id === s.palletId)?.name || s.palletId}
                        {scrapBreakdown.length > 1 && <b className="pm-num">× {s.qty}</b>}
                    </span>
                ))}
            </span>
        );
    };

    const revenueCell = (tx: Transaction) => editingId === tx.id ? (
        <div className="flex items-center justify-end gap-2">
            <input
                type="number"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                className="w-28 h-11 px-2.5 rounded-xl bg-white border-[1.5px] border-[#12A150] text-[15px] font-semibold outline-none pm-num"
                placeholder="บาท"
                autoFocus
            />
            <button onClick={() => handleSaveRevenue(tx)} className="pm-btn pm-btn-primary" style={{ minHeight: 44, padding: '6px 12px', fontSize: 14 }}>
                บันทึก
            </button>
            <button onClick={() => setEditingId(null)} className="pm-btn pm-btn-ghost" style={{ minHeight: 44, padding: '6px 12px', fontSize: 14 }}>
                ยกเลิก
            </button>
        </div>
    ) : (
        <div className="flex items-center justify-end gap-2">
            {tx.scrapRevenue ? (
                <span className="pm-pill pm-p-ok pm-num" style={{ fontWeight: 600 }}>{tx.scrapRevenue.toLocaleString()} บาท</span>
            ) : (
                <span className="pm-sub" style={{ fontSize: 13 }}>ยังไม่ได้ลงบันทึก</span>
            )}
            <button
                onClick={() => {
                    setEditingId(tx.id);
                    setEditValue(tx.scrapRevenue?.toString() || '');
                }}
                className="w-11 h-11 md:w-9 md:h-9 rounded-xl grid place-items-center border transition-colors"
                style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)', borderColor: '#D5E3FF' }}
                title="แก้ไขรายได้"
                aria-label="แก้ไขรายได้"
            >
                <Pencil size={15} />
            </button>
        </div>
    );

    const rows = scrappedTransactions.filter(tx => getScrapQty(tx.noteExtended || '') > 0);

    return (
        <div className="pm-card overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center gap-3" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--pm-bad-soft)', color: 'var(--pm-bad)' }}>
                        <Trash2 size={22} />
                    </div>
                    <div className="min-w-0">
                        <h3 className="pm-h leading-tight">สรุปรายการเสีย / ทิ้ง</h3>
                        <p className="pm-sub" style={{ fontSize: 13 }}>รายการที่ตัดออกจากระบบถาวรจากการซ่อม</p>
                    </div>
                </div>
                <div className="flex gap-2 md:ml-auto">
                    <div className="flex-1 rounded-xl px-3 py-1.5" style={{ background: 'var(--pm-bad-soft)' }}>
                        <div className="pm-sub" style={{ fontSize: 12 }}>เสียสะสมรวม</div>
                        <b className="pm-num text-[18px]" style={{ color: 'var(--pm-bad)' }}>{totalScrapped.toLocaleString()}</b> <span className="pm-sub">ตัว</span>
                    </div>
                    <div className="flex-1 rounded-xl px-3 py-1.5" style={{ background: 'var(--pm-ok-soft)' }}>
                        <div className="pm-sub" style={{ fontSize: 12 }}>รายได้ขายซากรวม</div>
                        <b className="pm-num text-[18px]" style={{ color: 'var(--pm-ok)' }}>{totalRevenue.toLocaleString()}</b> <span className="pm-sub">บาท</span>
                    </div>
                </div>
            </div>

            {rows.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12" style={{ color: 'var(--pm-muted)' }}>
                    <Trash2 size={32} style={{ opacity: 0.3 }} />
                    ไม่พบรายการเสีย / ทิ้งในระบบ
                </div>
            ) : (
                <>
                    {/* มือถือ : การ์ดรายใบ */}
                    <div className="md:hidden">
                        {rows.map(tx => (
                            <div key={tx.id} className="pm-line" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                                <div className="flex items-center gap-2">
                                    <b className="text-[15px]">{tx.docNo}</b>
                                    <span className="ml-auto pm-pill pm-p-bad">ทิ้ง <b className="pm-num">{getScrapQty(tx.noteExtended || '').toLocaleString()}</b> ตัว</span>
                                </div>
                                <div className="pm-sub" style={{ fontSize: 12 }}>{formatDate(tx.date)} · คลัง {tx.source}</div>
                                <ScrapKinds tx={tx} />
                                {revenueCell(tx)}
                            </div>
                        ))}
                    </div>

                    {/* จอใหญ่ : ตาราง */}
                    <div className="hidden md:block overflow-x-auto">
                        <table className="pm-table">
                            <thead>
                                <tr>
                                    <th>วันที่บันทึก</th>
                                    <th>เลขที่เอกสาร</th>
                                    <th>
                                        ชนิดพาเลท / คลัง
                                        <div className="pm-sub" style={{ fontWeight: 400 }}>ใบเก่าไม่ได้บันทึกชนิดไว้ ใบใหม่แสดงครบ</div>
                                    </th>
                                    <th className="pm-r">จำนวนที่ทิ้ง</th>
                                    <th className="pm-r">รายได้จากการขาย</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(tx => (
                                    <tr key={tx.id}>
                                        <td className="whitespace-nowrap">{formatDate(tx.date)}</td>
                                        <td className="whitespace-nowrap"><b>{tx.docNo}</b></td>
                                        <td>
                                            <ScrapKinds tx={tx} />
                                            <div className="pm-sub">คลัง {tx.source}</div>
                                        </td>
                                        <td className="pm-r"><b className="pm-num text-[17px]" style={{ color: 'var(--pm-bad)' }}>{getScrapQty(tx.noteExtended || '').toLocaleString()}</b></td>
                                        <td className="pm-r">{revenueCell(tx)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
};

export default ScrappedReportTable;
