import React, { useState, useEffect } from 'react';
import { X, Check, ArrowUp, ArrowDown, Info } from 'lucide-react';
import { PalletId, BranchId } from '../../types';
import { PALLET_TYPES, BRANCHES } from '../../constants';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import Swal from 'sweetalert2';
import { ADJUST_REF_MAX_LENGTH, ADJUST_REF_MIN_LENGTH } from '../../utils/auditControls';

interface StockAdjustmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (data: {
        type: 'IN' | 'OUT' | 'ABSOLUTE';
        branchId: string;
        palletId: PalletId;
        qty: number;
        note: string;
        referenceDocNo: string;
    }) => void;
    currentBranch: BranchId | 'ALL';
    stock: any;
    transactions: any[];
}

const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
    isOpen,
    onClose,
    onSubmit,
    currentBranch,
    stock,
    transactions
}) => {
    const [adjType, setAdjType] = useState<'IN' | 'OUT' | 'ABSOLUTE'>('IN');
    const [selectedBranch, setSelectedBranch] = useState<string>(currentBranch === 'ALL' ? 'hub_nw' : currentBranch);
    const [selectedPallet, setSelectedPallet] = useState<PalletId>('loscam_red');
    const [qty, setQty] = useState<string>('');
    const [note, setNote] = useState<string>('');
    const [referenceDocNo, setReferenceDocNo] = useState<string>('');

    // --- Helper to calculate current balance ---
    const currentBalance = React.useMemo(() => {
        const isBranch = BRANCHES.some(b => b.id === selectedBranch);
        if (isBranch) {
            return stock[selectedBranch as BranchId]?.[selectedPallet as PalletId] || 0;
        } else {
            // For partners, calculate from transactions
            const { calculatePartnerBalance } = require('../../utils/businessLogic');
            return calculatePartnerBalance(transactions, selectedBranch, selectedPallet);
        }
    }, [selectedBranch, selectedPallet, stock, transactions]);

    const expectedTotal = React.useMemo(() => {
        const amount = parseInt(qty) || 0;
        if (adjType === 'ABSOLUTE') return amount;
        if (adjType === 'IN') return currentBalance + amount;
        return currentBalance - amount;
    }, [currentBalance, qty, adjType]);

    useEffect(() => {
        if (isOpen) {
            setAdjType('IN');
            setSelectedBranch(currentBranch === 'ALL' ? 'hub_nw' : currentBranch);
            setSelectedPallet('loscam_red');
            setQty('');
            setNote('');
            setReferenceDocNo('');
        }
    }, [isOpen, currentBranch]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const quantity = parseInt(qty);
        if (!quantity || quantity <= 0) {
            Swal.fire({
                icon: 'error',
                title: 'Invalid Quantity',
                text: 'Please enter a valid positive number.',
                confirmButtonColor: '#3b82f6'
            });
            return;
        }

        if (!note.trim()) {
            Swal.fire({
                icon: 'warning',
                title: 'Note Required',
                text: 'Please provide a reason for the adjustment.',
                confirmButtonColor: '#f59e0b'
            });
            return;
        }

        // ทุกการปรับยอดต้องสอบกลับได้ว่ามาจากใบตรวจนับหรือ CAR/PAR ใบไหน
        if (referenceDocNo.trim().length < ADJUST_REF_MIN_LENGTH) {
            Swal.fire({
                icon: 'warning',
                title: 'ต้องระบุเลขที่อ้างอิง',
                text: 'กรุณาระบุเลขที่ CAR/PAR หรือเลขที่ใบตรวจนับ ของการปรับยอดครั้งนี้',
                confirmButtonColor: '#f59e0b'
            });
            return;
        }

        onSubmit({
            type: adjType,
            branchId: selectedBranch,
            palletId: selectedPallet,
            qty: quantity,
            note: note.trim(),
            referenceDocNo: referenceDocNo.trim()
        });
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center md:p-4 transition-opacity" style={{ background: 'rgba(11,31,94,.45)' }}>
            <div className="pm-page bg-white w-full max-w-md overflow-hidden flex flex-col max-h-[92vh] rounded-t-2xl md:rounded-2xl shadow-2xl">
                {/* หัว */}
                <div className="flex justify-between items-center shrink-0" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                    <h2 className="pm-h flex items-center gap-2">
                        <Info size={20} style={{ color: 'var(--pm-blue)' }} />
                        ปรับยอดสต็อก
                    </h2>
                    <button
                        onClick={onClose}
                        aria-label="ปิด"
                        className="w-11 h-11 rounded-xl grid place-items-center"
                        style={{ color: 'var(--pm-muted)' }}
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* เนื้อหา */}
                <form onSubmit={handleSubmit} className="overflow-y-auto space-y-4" style={{ padding: 16 }}>

                    {/* วิธีปรับ */}
                    <div className="grid grid-cols-3 gap-2">
                        <button
                            type="button"
                            onClick={() => setAdjType('IN')}
                            className={`pm-chip ${adjType === 'IN' ? 'pm-on' : ''}`}
                            style={adjType === 'IN' ? { borderColor: 'var(--pm-ok)', background: 'var(--pm-ok-soft)', color: 'var(--pm-ok)' } : undefined}
                        >
                            <ArrowUp size={16} />
                            เพิ่ม
                        </button>
                        <button
                            type="button"
                            onClick={() => setAdjType('OUT')}
                            className={`pm-chip ${adjType === 'OUT' ? 'pm-on' : ''}`}
                            style={adjType === 'OUT' ? { borderColor: 'var(--pm-bad)', background: 'var(--pm-bad-soft)', color: 'var(--pm-bad)' } : undefined}
                        >
                            <ArrowDown size={16} />
                            ลด
                        </button>
                        <button
                            type="button"
                            onClick={() => setAdjType('ABSOLUTE')}
                            className={`pm-chip ${adjType === 'ABSOLUTE' ? 'pm-on' : ''}`}
                        >
                            <Check size={16} />
                            ตั้งยอดใหม่
                        </button>
                    </div>

                    {/* ยอดก่อน / หลัง */}
                    <div className="rounded-2xl flex justify-between items-center" style={{ padding: 14, background: 'var(--pm-blue-soft)' }}>
                        <div>
                            <p className="pm-sub" style={{ fontSize: 13 }}>ยอดตอนนี้</p>
                            <div className="pm-num text-[24px] font-bold" style={{ color: 'var(--pm-navy)' }}>{currentBalance.toLocaleString()}</div>
                        </div>
                        <div className="text-[20px]" style={{ color: 'var(--pm-muted)' }}>→</div>
                        <div className="text-right">
                            <p className="pm-sub" style={{ fontSize: 13 }}>ยอดหลังปรับ</p>
                            <div className="pm-num text-[24px] font-bold" style={{ color: adjType === 'ABSOLUTE' ? 'var(--pm-blue)' : (expectedTotal > currentBalance ? 'var(--pm-ok)' : 'var(--pm-bad)') }}>
                                {expectedTotal.toLocaleString()}
                            </div>
                        </div>
                    </div>

                    {/* สาขา */}
                    <div>
                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">สาขา</label>
                        <select
                            aria-label="เลือกสาขา"
                            value={selectedBranch}
                            onChange={(e) => setSelectedBranch(e.target.value)}
                            disabled={currentBranch !== 'ALL'} // Lock if user is not viewing ALL (implies they are branch user)
                            className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors disabled:opacity-75 disabled:cursor-not-allowed disabled:bg-[#F3F6FB]"
                        >
                            {BRANCHES.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* ชนิดพาเลท */}
                    <div>
                        <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">ชนิดพาเลท</label>
                        <div className="grid grid-cols-2 gap-2">
                            {PALLET_TYPES.map(pallet => (
                                <button
                                    key={pallet.id}
                                    type="button"
                                    onClick={() => setSelectedPallet(pallet.id)}
                                    className={`pm-chip ${selectedPallet === pallet.id ? 'pm-on' : ''}`}
                                    style={{ justifyContent: 'flex-start' }}
                                >
                                    <i className="pm-dot" style={{ background: PALLET_DOT[pallet.id as PalletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                                    <span className="truncate">{PALLET_SHORT[pallet.id as PalletId] || pallet.name}</span>
                                    {selectedPallet === pallet.id && <Check size={14} style={{ marginLeft: 'auto' }} />}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* จำนวน / เหตุผล / อ้างอิง */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-1">
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">จำนวน</label>
                            <input
                                type="number"
                                value={qty}
                                onChange={(e) => setQty(e.target.value)}
                                placeholder="0"
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors pm-num font-semibold"
                            />
                        </div>
                        <div className="col-span-2">
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">
                                เหตุผล <span style={{ color: 'var(--pm-bad)' }}>*</span>
                            </label>
                            <textarea
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="ทำไมต้องปรับยอดนี้"
                                rows={2}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors resize-none"
                            />
                        </div>
                        <div className="col-span-2">
                            <label className="block text-[13px] font-medium text-[#5B6785] mb-1.5">
                                เลขที่อ้างอิง (CAR/PAR หรือใบตรวจนับ) <span style={{ color: 'var(--pm-bad)' }}>*</span>
                            </label>
                            <input
                                type="text"
                                value={referenceDocNo}
                                onChange={(e) => setReferenceDocNo(e.target.value)}
                                maxLength={ADJUST_REF_MAX_LENGTH}
                                placeholder="เช่น CAR-26-001"
                                className="w-full h-12 px-3.5 rounded-xl bg-white border-[1.5px] border-[#E3E8F2] text-[15px] text-[#16213E] focus:border-[#0A4FE0] outline-none transition-colors"
                            />
                        </div>
                    </div>

                    {/* ปุ่ม */}
                    <div className="pt-1 flex gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="pm-btn pm-btn-ghost flex-1"
                        >
                            ยกเลิก
                        </button>
                        <button
                            type="submit"
                            className="pm-btn pm-btn-primary flex-1"
                        >
                            ยืนยันปรับยอด
                        </button>
                    </div>

                </form>
            </div>
        </div>
    );
};

export default StockAdjustmentModal;
