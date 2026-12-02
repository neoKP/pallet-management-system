import React from 'react';
import { ArrowDownToLine } from 'lucide-react';
import { PALLET_TYPES, BRANCHES } from '../../constants';
import { PalletId, BranchId } from '../../types';

interface RepairInboundFormProps {
    form: { palletId: PalletId; qty: string; note: string; sourceBranchId: BranchId };
    onChange: (form: any) => void;
    onSubmit: (e: React.FormEvent) => void;
    isProcessing?: boolean;
}

const RepairInboundForm: React.FC<RepairInboundFormProps> = ({ form, onChange, onSubmit, isProcessing }) => {
    return (
        <div className="pm-card" style={{ padding: 18 }}>
            <h3 className="pm-h mb-4 flex items-center gap-2">
                <ArrowDownToLine size={20} style={{ color: 'var(--pm-blue)' }} />
                รับพาเลทเสียเข้าคลังซ่อม
            </h3>
            <form onSubmit={onSubmit} className="space-y-4">
                <div>
                    <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ต้นทาง (จากสาขา)</label>
                    <select
                        value={form.sourceBranchId}
                        onChange={e => onChange({ ...form, sourceBranchId: e.target.value as BranchId })}
                        className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                        title="สาขาที่ส่งพาเลทเสียมา"
                    >
                        {BRANCHES.map(b => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ประเภทพาเลทเสีย</label>
                    <select
                        value={form.palletId}
                        onChange={e => onChange({ ...form, palletId: e.target.value as PalletId })}
                        className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                        title="เลือกประเภทพาเลทเสีย"
                    >
                        {PALLET_TYPES.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">จำนวน</label>
                    <input
                        type="number"
                        value={form.qty}
                        onChange={e => onChange({ ...form, qty: e.target.value })}
                        className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                        placeholder="0"
                        required
                        min="1"
                    />
                </div>
                <div>
                    <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">หมายเหตุ</label>
                    <input
                        type="text"
                        value={form.note}
                        onChange={e => onChange({ ...form, note: e.target.value })}
                        className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                        placeholder="เช่น พาเลทแตกหักจาก Hub"
                    />
                </div>
                <button
                    type="submit"
                    disabled={isProcessing}
                    className="pm-btn pm-btn-primary w-full"
                >
                    {isProcessing ? (
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                        null
                    )}
                    {isProcessing ? 'กำลังบันทึก...' : 'ยืนยันรับเข้า'}
                </button>
            </form>
        </div>
    );
};

export default RepairInboundForm;
