import React, { useMemo, useState } from 'react';
import { Trash2, TrendingUp, Package, History, ShoppingCart, XCircle, DollarSign } from 'lucide-react';
import { Transaction, Stock, PalletId } from '../../types';
import { PALLET_TYPES } from '../../constants';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import ScrappedReportTable from './ScrappedReportTable';
// @ts-ignore
import Swal from 'sweetalert2';

interface ScrapSalesTabProps {
    transactions: Transaction[];
    stock: Stock;
    processScrapSale: (data: { palletId: PalletId; qty: number; revenue: number; note?: string }) => Promise<void>;
    processScrapDiscard: (data: { palletId: PalletId; qty: number; note?: string }) => Promise<void>;
}

const ScrapSalesTab: React.FC<ScrapSalesTabProps> = ({ transactions, stock, processScrapSale, processScrapDiscard }) => {
    const [actionPalletId, setActionPalletId] = useState<PalletId>('loscam_red');
    const [actionQty, setActionQty] = useState('');
    const [actionRevenue, setActionRevenue] = useState('');
    const [actionNote, setActionNote] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);

    // Parse scrap quantity helper
    const getScrapQty = (noteExtended: string) => {
        const match = noteExtended.match(/SCRAP:\s*(\d+)/);
        return match ? parseInt(match[1]) : 0;
    };

    // Real scrap stock from context
    const scrapStock = stock['scrap_stock'] || {};
    const totalScrapStock = Object.values(scrapStock).reduce((s, q) => s + q, 0);
    const scrapItems = PALLET_TYPES.filter(p => (scrapStock[p.id] || 0) > 0);

    // Calculate Metrics
    const metrics = useMemo(() => {
        // Total scrapped ever (from MAINTENANCE SCRAP notes)
        const totalScrapped = transactions
            .filter(tx => tx.type === 'MAINTENANCE' && tx.status === 'COMPLETED' && tx.noteExtended?.includes('SCRAP:'))
            .reduce((sum, tx) => sum + getScrapQty(tx.noteExtended || ''), 0);

        // Sold qty and revenue (from SCRAP_SALE transactions)
        const saleTxs = transactions.filter(tx => tx.type === 'SCRAP_SALE' && tx.status === 'COMPLETED');
        const soldQty = saleTxs.reduce((sum, tx) => sum + tx.qty, 0);
        const totalRevenue = saleTxs.reduce((sum, tx) => sum + (tx.scrapRevenue || 0), 0);

        // Discarded qty (from SCRAP_DISCARD transactions)
        const discardedQty = transactions
            .filter(tx => tx.type === 'SCRAP_DISCARD' && tx.status === 'COMPLETED')
            .reduce((sum, tx) => sum + tx.qty, 0);

        // Also count old-style revenue from MAINTENANCE transactions
        const oldRevenue = transactions
            .filter(tx => tx.type === 'MAINTENANCE' && tx.status === 'COMPLETED' && tx.scrapRevenue)
            .reduce((sum, tx) => sum + (tx.scrapRevenue || 0), 0);

        return { totalScrapped, soldQty, discardedQty, totalRevenue: totalRevenue + oldRevenue, waitingForSale: totalScrapStock };
    }, [transactions, totalScrapStock]);

    const handleSale = async () => {
        const qty = parseInt(actionQty);
        const revenue = parseFloat(actionRevenue);
        if (!qty || qty <= 0 || isNaN(revenue) || revenue < 0) {
            Swal.fire({ icon: 'warning', title: 'ข้อมูลไม่ครบ', text: 'กรุณาระบุจำนวนและราคาขาย' });
            return;
        }
        const available = scrapStock[actionPalletId] || 0;
        if (qty > available) {
            Swal.fire({ icon: 'error', title: 'สต๊อกไม่พอ', text: `มีในคลังซาก ${available} ตัว` });
            return;
        }
        try {
            setIsProcessing(true);
            await processScrapSale({ palletId: actionPalletId, qty, revenue, note: actionNote || undefined });
            setActionQty(''); setActionRevenue(''); setActionNote('');
            Swal.fire({ icon: 'success', title: 'สำเร็จ', text: `ขายซาก ${qty} ตัว รายได้ ${revenue.toLocaleString()} บาท`, timer: 2000, showConfirmButton: false });
        } catch (err: any) {
            Swal.fire({ icon: 'error', title: 'ผิดพลาด', text: err.message || 'ไม่สามารถดำเนินการได้' });
        } finally { setIsProcessing(false); }
    };

    const handleDiscard = async () => {
        const qty = parseInt(actionQty);
        if (!qty || qty <= 0) {
            Swal.fire({ icon: 'warning', title: 'ข้อมูลไม่ครบ', text: 'กรุณาระบุจำนวน' });
            return;
        }
        const available = scrapStock[actionPalletId] || 0;
        if (qty > available) {
            Swal.fire({ icon: 'error', title: 'สต๊อกไม่พอ', text: `มีในคลังซาก ${available} ตัว` });
            return;
        }
        const result = await Swal.fire({
            icon: 'warning', title: 'ยืนยันทิ้ง?',
            text: `ทิ้งพาเลท ${PALLET_TYPES.find(p => p.id === actionPalletId)?.name} จำนวน ${qty} ตัว (ไม่มีรายได้)`,
            showCancelButton: true, confirmButtonText: 'ยืนยันทิ้ง', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#ef4444',
        });
        if (!result.isConfirmed) return;
        try {
            setIsProcessing(true);
            await processScrapDiscard({ palletId: actionPalletId, qty, note: actionNote || undefined });
            setActionQty(''); setActionNote('');
            Swal.fire({ icon: 'success', title: 'สำเร็จ', text: `ทิ้งพาเลท ${qty} ตัว`, timer: 2000, showConfirmButton: false });
        } catch (err: any) {
            Swal.fire({ icon: 'error', title: 'ผิดพลาด', text: err.message || 'ไม่สามารถดำเนินการได้' });
        } finally { setIsProcessing(false); }
    };

    return (
        <div className="pm-page space-y-4 animate-in fade-in duration-500">
            <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)' }}>
                    <ShoppingCart size={22} />
                </div>
                <div>
                    <h2 className="text-[20px] md:text-[22px] font-semibold leading-tight" style={{ color: 'var(--pm-navy)' }}>ขายซาก / ทิ้งพาเลท</h2>
                    <p className="pm-sub" style={{ fontSize: 13 }}>พาเลทที่ซ่อมไม่ได้ รอขายซากหรือทิ้ง และรายได้ที่บันทึกไว้</p>
                </div>
            </div>

            {/* ตัวเลขสรุป */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="pm-tile pm-bad" style={{ cursor: 'default' }}>
                    <Trash2 size={22} color="var(--pm-bad)" />
                    <div className="min-w-0">
                        <div className="pm-l">พาเลทเสียสะสม</div>
                        <div className="pm-v pm-num" style={{ color: 'var(--pm-bad)' }}>{metrics.totalScrapped.toLocaleString()}</div>
                        <div className="pm-sub">ตัว</div>
                    </div>
                </div>

                <div className="pm-tile pm-warn" style={{ cursor: 'default' }}>
                    <Package size={22} color="var(--pm-warn)" />
                    <div className="min-w-0">
                        <div className="pm-l">รอขายซาก</div>
                        <div className="pm-v pm-num" style={{ color: 'var(--pm-warn)' }}>{metrics.waitingForSale.toLocaleString()}</div>
                        <div className="pm-sub">ตัว</div>
                        {scrapItems.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1">
                                {scrapItems.map(p => (
                                    <span key={p.id} className="inline-flex items-center gap-1 text-[12px]">
                                        <i className="pm-dot" style={{ background: PALLET_DOT[p.id as PalletId] || '#667085', width: 8, height: 8, borderRadius: 2 }} />
                                        {PALLET_SHORT[p.id as PalletId] || p.name} <b className="pm-num">{(scrapStock[p.id] || 0).toLocaleString()}</b>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="pm-tile" style={{ cursor: 'default' }}>
                    <History size={22} color="var(--pm-blue)" />
                    <div className="min-w-0">
                        <div className="pm-l">ขายซากไปแล้ว</div>
                        <div className="pm-v pm-num" style={{ color: 'var(--pm-blue)' }}>{metrics.soldQty.toLocaleString()}</div>
                        <div className="pm-sub">ตัว{metrics.discardedQty > 0 ? ` · ทิ้ง ${metrics.discardedQty.toLocaleString()} ตัว` : ''}</div>
                    </div>
                </div>

                <div className="pm-tile pm-ok" style={{ cursor: 'default' }}>
                    <TrendingUp size={22} color="var(--pm-ok)" />
                    <div className="min-w-0">
                        <div className="pm-l">รายได้รวมจากการขาย</div>
                        <div className="pm-v pm-num" style={{ color: 'var(--pm-ok)' }}>{metrics.totalRevenue.toLocaleString()}</div>
                        <div className="pm-sub">บาท</div>
                    </div>
                </div>
            </div>

            {/* จัดการคลังซาก */}
            {totalScrapStock > 0 && (
                <div className="pm-card" style={{ padding: 18 }}>
                    <h3 className="pm-h mb-3 flex items-center gap-2">
                        <ShoppingCart size={20} style={{ color: 'var(--pm-warn)' }} />
                        จัดการคลังซาก
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
                        <div>
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ชนิดพาเลท</label>
                            <select
                                title="เลือกประเภทพาเลท"
                                value={actionPalletId}
                                onChange={(e) => setActionPalletId(e.target.value as PalletId)}
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                            >
                                {scrapItems.map(p => (
                                    <option key={p.id} value={p.id}>{p.name} ({(scrapStock[p.id] || 0)} ตัว)</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">จำนวน (ตัว)</label>
                            <input
                                type="number" value={actionQty} onChange={(e) => setActionQty(e.target.value)}
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                                placeholder="จำนวน" min="1" max={scrapStock[actionPalletId] || 0}
                            />
                        </div>
                        <div>
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ราคาขาย (บาท)</label>
                            <input
                                type="number" value={actionRevenue} onChange={(e) => setActionRevenue(e.target.value)}
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                                placeholder="0 = ทิ้ง" min="0"
                            />
                        </div>
                        <div>
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">หมายเหตุ</label>
                            <input
                                type="text" value={actionNote} onChange={(e) => setActionNote(e.target.value)}
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                                placeholder="(ไม่บังคับ)"
                            />
                        </div>
                    </div>
                    <div className="flex gap-3">
                        <button
                            onClick={handleSale} disabled={isProcessing}
                            className="pm-btn pm-btn-primary flex-1"
                        >
                            <DollarSign size={18} /> ขายซาก
                        </button>
                        <button
                            onClick={handleDiscard} disabled={isProcessing}
                            className="pm-btn pm-btn-danger flex-1"
                        >
                            <XCircle size={18} /> ทิ้ง / เสีย
                        </button>
                    </div>
                </div>
            )}

            {/* ตารางรายละเอียด */}
            <ScrappedReportTable transactions={transactions} />
        </div>
    );
};

export default ScrapSalesTab;
