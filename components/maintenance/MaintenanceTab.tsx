import React from 'react';
import { ArrowDownToLine, Settings, Wrench } from 'lucide-react';
import { Stock, BranchId, Transaction } from '../../types';
import { useMaintenanceLogic } from '../../hooks/useMaintenanceLogic';
import RepairInboundForm from './RepairInboundForm';
import RepairProcessForm from './RepairProcessForm';
import ScrappedReportTable from './ScrappedReportTable';

interface MaintenanceTabProps {
    stock: Stock;
    selectedBranch: BranchId;
    transactions: Transaction[];
    onBatchMaintenance: (data: any) => void;
    onAddTransaction: (transaction: Partial<Transaction>) => void;
}

const MaintenanceTab: React.FC<MaintenanceTabProps> = ({ stock, selectedBranch, transactions, onBatchMaintenance, onAddTransaction }) => {
    const logic = useMaintenanceLogic(stock, selectedBranch, onBatchMaintenance, onAddTransaction);

    return (
        <div className="pm-page max-w-4xl mx-auto space-y-4">
            <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)' }}>
                    <Wrench size={22} />
                </div>
                <div>
                    <h2 className="text-[20px] md:text-[22px] font-semibold leading-tight" style={{ color: 'var(--pm-navy)' }}>คลังซ่อมพาเลท</h2>
                    <p className="pm-sub" style={{ fontSize: 13 }}>รับพาเลทเสียเข้าคลังซ่อม แล้วบันทึกผลซ่อม / ทิ้ง</p>
                </div>
            </div>

            {/* ขั้นตอน 1 / 2 */}
            <div className="grid grid-cols-2 gap-2">
                <button
                    type="button"
                    onClick={() => logic.setSubTab('inbound')}
                    className={`pm-chip ${logic.subTab === 'inbound' ? 'pm-on' : ''}`}
                >
                    <ArrowDownToLine size={18} />
                    1. รับเข้าคลังซ่อม
                </button>
                <button
                    type="button"
                    onClick={() => logic.setSubTab('process')}
                    className={`pm-chip ${logic.subTab === 'process' ? 'pm-on' : ''}`}
                >
                    <Settings size={18} />
                    2. บันทึกผลการซ่อม
                </button>
            </div>

            {logic.subTab === 'inbound' ? (
                <RepairInboundForm
                    form={logic.inboundForm}
                    onChange={logic.setInboundForm}
                    onSubmit={logic.handleInboundSubmit}
                    isProcessing={logic.isProcessing}
                />
            ) : (
                <RepairProcessForm
                    pendingStock={logic.pendingStock}
                    batchItems={logic.batchItems}
                    addBatchItem={logic.addBatchItem}
                    removeBatchItem={logic.removeBatchItem}
                    updateBatchItem={logic.updateBatchItem}
                    fixedQty={logic.fixedQty}
                    setFixedQty={logic.setFixedQty}
                    scrappedQty={logic.scrappedQty}
                    setScrappedQty={logic.setScrappedQty}
                    targetPalletId={logic.targetPalletId}
                    setTargetPalletId={logic.setTargetPalletId}
                    targetBranchId={logic.targetBranchId}
                    setTargetBranchId={logic.setTargetBranchId}
                    totalProcessed={logic.totalProcessed}
                    scrapRevenue={logic.scrapRevenue}
                    setScrapRevenue={logic.setScrapRevenue}
                    onSubmit={logic.handleSubmit}
                    isProcessing={logic.isProcessing}
                />
            )}
        </div>
    );
};

export default MaintenanceTab;
