import React, { useMemo, useState, useCallback, useRef } from 'react';
import {
    Clock,
    Truck,
    FileSpreadsheet,
    FileText
} from 'lucide-react';
import { Transaction, BranchId, User, PalletId } from '../../types';
import { useStock } from '../../contexts/StockContext';
import RecentTransactionsTable from '../dashboard/RecentTransactionsTable';
import InTransitTable from '../dashboard/InTransitTable';
import TransactionTimelineModal from '../movements/TransactionTimelineModal';
import DocumentPreviewModal from '../movements/DocumentPreviewModal';
import { handleExportToExcel } from '../../utils/excelExport';
import { exportTransactionDocToPDF } from '../../utils/exportUtils';
import StockAdjustmentModal from '../dashboard/StockAdjustmentModal';
import { askCancelReason } from '../../hooks/useMovementLogic';
// @ts-ignore
import Swal from 'sweetalert2';

interface HistoryTabProps {
    transactions: Transaction[];
    selectedBranch: BranchId | 'ALL';
    currentUser: User | null;
}

const HistoryTab: React.FC<HistoryTabProps> = ({ transactions, selectedBranch, currentUser }) => {
    const { deleteTransaction, adjustStock, stock } = useStock();

    // Timeline State
    const [timelineTxs, setTimelineTxs] = useState<Transaction[] | null>(null);

    // Print State
    const [isPrintOpen, setIsPrintOpen] = useState(false);
    const [printData, setPrintData] = useState<any>(null);

    // Adjustment Modal State
    const [isAdjModalOpen, setIsAdjModalOpen] = useState(false);
    const adjOpenStock = useRef<typeof stock | null>(null);

    const displayTransactions = useMemo(() => {
        let filtered = [...transactions];
        if (selectedBranch !== 'ALL') {
            filtered = filtered.filter(t => t.source === selectedBranch || t.dest === selectedBranch);
        }
        return filtered.sort((a, b) => b.id - a.id);
    }, [transactions, selectedBranch]);

    const handleViewTimeline = (tx: Transaction) => {
        const group = transactions.filter(t => t.docNo === tx.docNo);
        setTimelineTxs(group.length > 0 ? group : [tx]);
    };

    const handlePrintDoc = useCallback((mainTx: Transaction) => {
        const group = transactions.filter(t => t.docNo === mainTx.docNo);
        const data = {
            source: mainTx.source,
            dest: mainTx.dest,
            docNo: mainTx.docNo,
            date: mainTx.date,
            carRegistration: mainTx.carRegistration,
            driverName: mainTx.driverName,
            transportCompany: mainTx.transportCompany,
            referenceDocNo: mainTx.referenceDocNo,
            note: mainTx.note,
            items: group.map(t => ({ palletId: t.palletId, qty: t.qty }))
        };
        setPrintData(data);
        setIsPrintOpen(true);
    }, [transactions]);

    // Export to Excel handler with useCallback for stable reference
    const handleExport = useCallback(() => {
        handleExportToExcel(displayTransactions, selectedBranch);
    }, [displayTransactions, selectedBranch]);

    const handleDelete = (txId: number) => {
        if (Swal) {
            const docNo = displayTransactions.find(t => t.id === txId)?.docNo || '';
            askCancelReason(docNo).then(async (reason) => {
                if (!reason) return;

                try {
                    // ต้องรอผลจริงก่อนแจ้งสำเร็จ เพราะการยกเลิกอาจถูกปฏิเสธได้
                    // (เอกสารซ่อมรุ่นเก่า / ยกเลิกแล้วสต็อกจะติดลบ / ไม่มีสิทธิ์)
                    await deleteTransaction(txId, reason);
                    Swal.fire(
                        'ยกเลิกสำเร็จ!',
                        'เอกสารและรายการพาเลททั้งหมดถูกยกเลิกแล้ว',
                        'success'
                    );
                } catch (error: any) {
                    console.error('Cancel document failed:', error);
                    Swal.fire({
                        icon: 'error',
                        title: 'ยกเลิกไม่สำเร็จ',
                        text: error?.message || 'ไม่สามารถยกเลิกเอกสารได้ กรุณาลองใหม่อีกครั้ง',
                        confirmButtonText: 'รับทราบ',
                        confirmButtonColor: '#d33',
                    });
                }
            });
        }
    };

    const handleAdjustmentSubmit = async (data: { type: 'IN' | 'OUT' | 'ABSOLUTE'; branchId: string; palletId: PalletId; qty: number; note: string; referenceDocNo: string }) => {
        try {
            // Calculate the target stock value based on adjustment type
            // ยอดตอนเปิดหน้าต่าง (ไม่ใช่ตอนกด) — ถ้ามีการเคลื่อนไหวระหว่างกรอก ระบบจะหยุดให้ตรวจใหม่
            const currentQty = (adjOpenStock.current || stock)[data.branchId as BranchId]?.[data.palletId] || 0;
            let finalQty: number;

            if (data.type === 'ABSOLUTE') {
                finalQty = data.qty; // Set directly to the input value
            } else if (data.type === 'IN') {
                finalQty = currentQty + data.qty; // Add to current
            } else {
                finalQty = currentQty - data.qty; // Subtract from current
            }

            // Always use adjustStock for stability - it directly updates Firebase stock
            await adjustStock({
                targetId: data.branchId,
                palletId: data.palletId,
                newQty: finalQty,
                expectedQty: currentQty,
                reason: `[${data.type}] ${data.note}`,
                userName: currentUser?.name || 'Unknown',
                referenceDocNo: data.referenceDocNo
            });

            setIsAdjModalOpen(false);
            Swal.fire({
                icon: 'success',
                title: 'สำเร็จ',
                text: `ปรับปรุงสต็อกเรียบร้อยแล้ว (${currentQty} → ${finalQty})`,
                timer: 2000,
                showConfirmButton: false
            });
        } catch (error: any) {
            Swal.fire({
                icon: 'error',
                title: 'ไม่สามารถปรับปรุงสต็อกได้!',
                text: error.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูล',
                confirmButtonText: 'ตกลง',
                confirmButtonColor: '#d33',
            });
        }
    };

    return (
        <div className="pm-page space-y-4 md:space-y-6 animate-in fade-in duration-500">
            <StockAdjustmentModal
                isOpen={isAdjModalOpen}
                onClose={() => setIsAdjModalOpen(false)}
                onSubmit={handleAdjustmentSubmit}
                currentBranch={selectedBranch}
                stock={stock}
                transactions={transactions}
            />

            <div className="hidden md:flex items-center gap-3 mb-1">
                <div className="w-11 h-11 rounded-xl grid place-items-center bg-[#EAF1FF] text-[#0A4FE0]">
                    <Clock size={22} />
                </div>
                <div>
                    <h2 className="text-[22px] font-semibold text-[#0B1F5E] leading-tight">เอกสาร / ประวัติ</h2>
                    <p className="text-sm text-[#5B6785]">ใบระหว่างทาง และประวัติการเคลื่อนย้ายทั้งหมด</p>
                </div>
            </div>

            <InTransitTable
                transactions={transactions}
                selectedBranch={selectedBranch}
            />

            <RecentTransactionsTable
                displayTransactions={displayTransactions}
                selectedBranch={selectedBranch}
                currentUser={currentUser}
                onViewTimeline={handleViewTimeline}
                onPrintDoc={handlePrintDoc}
                onDelete={handleDelete}
                onExport={handleExport}
                onOpenAdjModal={() => { adjOpenStock.current = stock; setIsAdjModalOpen(true); }}
            />

            {timelineTxs && (
                <TransactionTimelineModal
                    isOpen={!!timelineTxs}
                    onClose={() => setTimelineTxs(null)}
                    transactions={timelineTxs}
                />
            )}

            <DocumentPreviewModal
                isOpen={isPrintOpen}
                onClose={() => {
                    setIsPrintOpen(false);
                    setPrintData(null);
                }}
                onConfirm={() => {
                    setIsPrintOpen(false);
                    setPrintData(null);
                }}
                data={printData}
            />
        </div>
    );
};

export default HistoryTab;
