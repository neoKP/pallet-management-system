import React from 'react';
import { Hammer, Plus, Trash2, CheckCircle2, XCircle, Save } from 'lucide-react';
import { PALLET_TYPES, BRANCHES } from '../../constants';
import { PalletId, BranchId } from '../../types';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';

interface RepairProcessFormProps {
    pendingStock: Record<string, number>;
    batchItems: { palletId: PalletId; qty: number }[];
    addBatchItem: () => void;
    removeBatchItem: (index: number) => void;
    updateBatchItem: (index: number, field: 'palletId' | 'qty', value: any) => void;
    fixedQty: number;
    setFixedQty: (val: number) => void;
    scrappedQty: number;
    setScrappedQty: (val: number) => void;
    targetPalletId: PalletId;
    setTargetPalletId: (val: PalletId) => void;
    targetBranchId: BranchId;
    setTargetBranchId: (val: BranchId) => void;
    totalProcessed: number;
    scrapRevenue: number;
    setScrapRevenue: (val: number) => void;
    onSubmit: (e: React.FormEvent) => void;
    isProcessing?: boolean;
}

const RepairProcessForm: React.FC<RepairProcessFormProps> = ({
    pendingStock,
    batchItems,
    addBatchItem,
    removeBatchItem,
    updateBatchItem,
    fixedQty,
    setFixedQty,
    scrappedQty,
    setScrappedQty,
    targetPalletId,
    setTargetPalletId,
    targetBranchId,
    setTargetBranchId,
    totalProcessed,
    scrapRevenue,
    setScrapRevenue,
    onSubmit,
    isProcessing
}) => {
    return (
        <div className="pm-card" style={{ padding: 18 }}>
            <h3 className="pm-h mb-4 flex items-center gap-2">
                <Hammer size={20} style={{ color: 'var(--pm-blue)' }} />
                บันทึกผลการซ่อม (ตัดจากคลังซ่อม)
            </h3>

            {/* Pending Stock Display */}
            <div className="mb-5 rounded-2xl" style={{ padding: 14, background: 'var(--pm-warn-soft)' }}>
                <div className="font-semibold mb-2.5 text-[14px]" style={{ color: 'var(--pm-warn)' }}>ของเสียรอซ่อม</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PALLET_TYPES.map(p => {
                        const qty = pendingStock[p.id] || 0;
                        if (qty === 0 && !['loscam_red', 'loscam_blue', 'loscam_yellow'].includes(p.id)) return null;
                        return (
                            <div key={p.id} className="flex items-center justify-between gap-2 bg-white rounded-xl" style={{ padding: '8px 10px' }}>
                                <span className="inline-flex items-center gap-1.5 text-[13px] min-w-0"><i className="pm-dot" style={{ background: PALLET_DOT[p.id as PalletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} /><span className="truncate">{PALLET_SHORT[p.id as PalletId] || p.name}</span></span>
                                <b className="pm-num text-[16px]">{qty}</b>
                            </div>
                        );
                    })}
                </div>
            </div>

            <form onSubmit={onSubmit} className="space-y-6">
                <div>
                    <div className="flex justify-between items-center mb-4">
                        <label className="pm-h" style={{ fontSize: 15 }}>รายการที่จะซ่อม</label>
                        <button
                            type="button"
                            onClick={addBatchItem}
                            className="pm-btn pm-btn-ghost"
                            style={{ minHeight: 44, padding: '6px 14px', fontSize: 14, color: 'var(--pm-blue)' }}
                        >
                            <Plus size={16} />
                            เพิ่มรายการ
                        </button>
                    </div>

                    <div className="space-y-3">
                        {batchItems.map((item, idx) => {
                            const pallet = PALLET_TYPES.find(p => p.id === item.palletId);
                            return (
                                <div key={idx} className="flex gap-2 items-center rounded-2xl" style={{ padding: 10, background: '#F8FAFE', border: '1px solid #EDF1F8' }}>
                                    <i className="pm-dot" style={{ background: PALLET_DOT[item.palletId] || '#667085', width: 12, height: 40, borderRadius: 6 }} title={pallet?.name} />
                                    <select
                                        value={item.palletId}
                                        onChange={(e) => updateBatchItem(idx, 'palletId', e.target.value)}
                                        className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[14px] text-[#16213E] focus:border-[#0A4FE0] outline-none"
                                        title="เลือกประเภทพาเลท"
                                    >
                                        {PALLET_TYPES.map(p => (
                                            <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                    </select>
                                    <input
                                        type="number"
                                        value={item.qty}
                                        onChange={(e) => updateBatchItem(idx, 'qty', parseInt(e.target.value) || 0)}
                                        className="w-20 h-11 px-2 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[16px] font-semibold text-[#16213E] text-center focus:border-[#0A4FE0] outline-none"
                                        placeholder="จำนวน"
                                        min="0"
                                        title="จำนวน"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => removeBatchItem(idx)}
                                        className="w-11 h-11 grid place-items-center rounded-xl text-[#5B6785] hover:text-[#D92D20] transition-colors"
                                        title="ลบรายการ"
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                </div>
                            );
                        })}
                        {batchItems.length === 0 && (
                            <div className="py-8 text-center text-sm" style={{ color: 'var(--pm-muted)' }}>
                                ยังไม่มีรายการซ่อม กรุณากดเพิ่มรายการ
                            </div>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-2xl flex flex-col gap-3" style={{ padding: 14, background: 'var(--pm-ok-soft)' }}>
                        <div>
                            <label className="flex items-center gap-1.5 text-[14px] font-semibold mb-1.5" style={{ color: 'var(--pm-ok)' }}>
                                <CheckCircle2 size={16} />
                                ซ่อมเสร็จแล้ว (คลังปกติ)
                            </label>
                            <input
                                type="number"
                                value={fixedQty}
                                onChange={(e) => {
                                    const val = parseInt(e.target.value) || 0;
                                    setFixedQty(val);
                                    if (val <= totalProcessed) setScrappedQty(totalProcessed - val);
                                }}
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#BFE6CF] text-[#12A150] font-semibold text-[18px] focus:border-[#12A150] outline-none"
                                placeholder="0"
                            />
                        </div>
                        <div>
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1">ประเภทเมื่อซ่อมเสร็จ</label>
                            <select
                                value={targetPalletId}
                                onChange={(e) => setTargetPalletId(e.target.value as PalletId)}
                                className="w-full h-11 px-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[14px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                                title="เลือกประเภทพาเลทเมื่อซ่อมเสร็จ"
                            >
                                {PALLET_TYPES.filter(p => {
                                    // Logic: เฉพาะพาเลทไม้เท่านั้นที่แปลงได้หลากหลาย
                                    // ถ้าของที่เอามาซ่อมเป็นไม้ ให้เลือกไม้ได้ทุุกอัน
                                    // ถ้าเป็นพลาสติก ให้ล็อกไว้ที่พลาสติก
                                    const firstItemMaterial = PALLET_TYPES.find(pt => pt.id === batchItems[0]?.palletId)?.material || 'wood';
                                    return p.material === firstItemMaterial;
                                }).map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1">สาขาปลายทาง</label>
                            <select
                                value={targetBranchId}
                                onChange={(e) => setTargetBranchId(e.target.value as BranchId)}
                                className="w-full h-11 px-3 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[14px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                                title="เลือกสาขาที่จะรับเข้า"
                            >
                                {BRANCHES.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                                <option value="maintenance_stock">คลังซ่อม (คงสต๊อกไว้ที่เดิม)</option>
                            </select>
                        </div>
                    </div>

                    <div className="rounded-2xl flex flex-col justify-center" style={{ padding: 14, background: 'var(--pm-bad-soft)' }}>
                        <label className="flex items-center gap-1.5 text-[14px] font-semibold mb-1.5" style={{ color: 'var(--pm-bad)' }}>
                            <XCircle size={16} />
                            เสีย/ทิ้ง
                        </label>
                        <input
                            type="number"
                            value={scrappedQty}
                            onChange={(e) => {
                                const val = parseInt(e.target.value) || 0;
                                setScrappedQty(val);
                                if (val <= totalProcessed) setFixedQty(totalProcessed - val);
                            }}
                            className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#F6C9C4] text-[#D92D20] font-semibold text-[18px] focus:border-[#D92D20] outline-none"
                            placeholder="0"
                        />
                    </div>

                    {scrappedQty > 0 && (
                        <div className="rounded-2xl animate-in fade-in slide-in-from-top-2 duration-300" style={{ padding: 14, background: 'var(--pm-gold-soft)' }}>
                            <label className="block text-[14px] font-semibold mb-1.5" style={{ color: '#8A6200' }}>
                                รายได้จากการขายซาก (บาท)
                            </label>
                            <input
                                type="number"
                                value={scrapRevenue}
                                onChange={(e) => setScrapRevenue(parseInt(e.target.value) || 0)}
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#F2DC9B] text-[#8A6200] font-semibold text-[18px] focus:border-[#E0A100] outline-none pm-num"
                                placeholder="0.00"
                            />
                            <p className="text-[12px] mt-1.5" style={{ color: '#8A6200' }}>* บันทึกยอดเงินรวมจากการขายไม้/พลาสติกที่ทิ้งรอบนี้</p>
                        </div>
                    )}
                </div>

                <div className="rounded-2xl" style={{ padding: 14, background: 'var(--pm-blue-soft)' }}>
                    <div className="grid grid-cols-3 gap-2 text-center">
                        <div>
                            <div className="pm-sub" style={{ fontSize: 13 }}>รวมนำเข้า</div>
                            <div className="pm-num text-[22px] font-bold" style={{ color: 'var(--pm-navy)' }}>{totalProcessed}</div>
                        </div>
                        <div>
                            <div className="pm-sub" style={{ fontSize: 13 }}>รวมออก</div>
                            <div className={`pm-num text-[22px] font-bold ${totalProcessed > 0 && fixedQty + scrappedQty === totalProcessed ? 'text-[#0B1F5E]' : 'text-[#D92D20]'}`}>
                                {fixedQty + scrappedQty}
                            </div>
                        </div>
                        <div>
                            <div className="pm-sub" style={{ fontSize: 13 }}>ซ่อมได้ (%)</div>
                            <div className={`pm-num text-[22px] font-bold ${(() => {
                                if (totalProcessed === 0) return 'text-[#5B6785]';
                                const yieldVal = (fixedQty / totalProcessed) * 100;
                                if (yieldVal >= 80) return 'text-[#12A150]';
                                if (yieldVal >= 50) return 'text-[#E07B00]';
                                return 'text-[#D92D20]';
                            })()}`}>
                                {totalProcessed > 0 ? ((fixedQty / totalProcessed) * 100).toFixed(1) : 0}%
                            </div>
                        </div>
                    </div>
                </div>

                <button
                    type="submit"
                    disabled={isProcessing || totalProcessed === 0 || fixedQty + scrappedQty !== totalProcessed}
                    className="pm-btn pm-btn-primary w-full"
                >
                    {isProcessing ? (
                        <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                        <Save size={20} />
                    )}
                    {isProcessing ? 'กำลังบันทึก...' : 'บันทึกผลการซ่อม'}
                </button>
            </form>
        </div>
    );
};

export default RepairProcessForm;
