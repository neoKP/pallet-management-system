import React, { useState, useMemo } from 'react';
import { BranchId, Transaction, TransactionType, PalletId, User } from '../types';
import { useStock } from '../contexts/StockContext';
// @ts-ignore
import Swal from 'sweetalert2';
import { EXTERNAL_PARTNERS, BRANCHES } from '../constants';
import { checkMovement } from '../utils/movementRules';
import { bangkokDate } from '../utils/ledger';

/** ถามเหตุผลการยกเลิก (บังคับ ≥ 5 ตัวอักษร) คืน null เมื่อไม่ยกเลิก */
export const askCancelReason = async (docNo: string): Promise<string | null> => {
    const result = await Swal.fire({
        title: 'ยืนยันการยกเลิกเอกสาร?',
        html: `ยกเลิก <b>${docNo}</b> ทั้งใบ · ยอดสต็อกจะถูกคืนอัตโนมัติ<br/><small>ใบรับซีโน่ที่ NW : ใบคืนอัตโนมัติถูกยกเลิกไปพร้อมกัน</small>`,
        icon: 'warning',
        input: 'text',
        inputPlaceholder: 'เหตุผลการยกเลิก เช่น บันทึกผิดสาขา',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: '#64748b',
        confirmButtonText: 'ยกเลิกเอกสาร',
        cancelButtonText: 'ไม่ยกเลิก',
        inputValidator: (v: string) => ((v || '').trim().length < 5 ? 'กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร' : undefined),
    });
    return result.isConfirmed ? String(result.value).trim() : null;
};

// Double-Deduction Alert: เวลาที่ตรวจสอบการทำรายการซ้ำ (1 นาที = 60000ms)
const DUPLICATE_CHECK_WINDOW_MS = 60000;

export function useMovementLogic(selectedBranch: BranchId, transactions: Transaction[]) {
    const { addMovementBatch, confirmTransactionsBatch, deleteTransaction, isDataLoaded } = useStock();

    const [subTab, setSubTab] = useState<'movement' | 'requests'>('movement');
    const [mode, setMode] = useState<'standard' | 'quick'>('standard');
    const [transactionType, setTransactionType] = useState<TransactionType>('IN');
    const [target, setTarget] = useState('');
    // วันที่เอกสารตามเวลาไทย (เดิมใช้เวลาสากล 00:00–06:59 น. ขึ้นวันก่อนหน้า)
    const [transactionDate, setTransactionDateRaw] = useState(bangkokDate());
    // ผู้ใช้ไม่ได้เลือกวันเอง = ใช้วันนี้ตอนกดบันทึก (เปิดหน้าค้างข้ามเที่ยงคืนแล้วบันทึกได้)
    const dateTouched = React.useRef(false);
    const setTransactionDate = (d: string) => { dateTouched.current = true; setTransactionDateRaw(d); };
    const effectiveDate = () => (dateTouched.current ? transactionDate : bangkokDate());
    const [referenceDocNo, setReferenceDocNo] = useState('');
    const [items, setItems] = useState<{ palletId: PalletId | ''; qty: string }[]>([
        { palletId: '', qty: '' }
    ]);

    const [transportInfo, setTransportInfo] = useState({
        carRegistration: '',
        vehicleType: '',
        driverName: '',
        transportCompany: ''
    });

    const [verifyingGroup, setVerifyingGroup] = useState<Transaction[] | null>(null);
    const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
    const [timelineTx, setTimelineTx] = useState<Transaction | null>(null);
    const [isTimelineOpen, setIsTimelineOpen] = useState(false);
    const [isPreviewOpen, setIsPreviewOpen] = useState(false);
    const [previewData, setPreviewData] = useState<any>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    const suggestions = useMemo(() => {
        const registrations = new Set<string>();
        const drivers = new Set<string>();
        const companies = new Set<string>();

        transactions.forEach(tx => {
            if (tx.carRegistration) registrations.add(tx.carRegistration);
            if (tx.driverName) drivers.add(tx.driverName);
            if (tx.transportCompany) companies.add(tx.transportCompany);
        });

        return {
            carRegistrations: Array.from(registrations).sort(),
            driverNames: Array.from(drivers).sort(),
            transportCompanies: Array.from(companies).sort()
        };
    }, [transactions]);

    const { pendingGroups, historyGroups } = useMemo(() => {
        const pGroups: Record<string, Transaction[]> = {};
        const hGroups: Record<string, Transaction[]> = {};

        const sorted = [...transactions].sort((a, b) => b.id - a.id);

        // เลขเอกสารเก่าซ้ำกันได้ จึงแยกใบด้วย เลข + เวลาสร้าง + ต้นทาง + ปลายทาง (ตรงกับตอนรับ / ยกเลิก)
        const docKey = (t: Transaction) => t.docNo ? `${t.docNo}|${t.date}|${t.source}|${t.dest}` : `UNKNOWN-${t.id}`;
        // ใบเก่าที่ถูกยกเลิกไม่ครบทุกแถว : ซ่อนแถวที่เหลือจากรายการรอรับ (เทียบทั้งเอกสาร ไม่ใช่เลขอย่างเดียว)
        const cancelledDocs = new Set(transactions.filter(t => t && t.status === 'CANCELLED' && t.docNo).map(docKey));

        sorted.forEach(tx => {
            const docNo = docKey(tx);

            if (tx.dest === selectedBranch && tx.status === 'PENDING' && !tx.difKind && !cancelledDocs.has(docNo)) {
                if (!pGroups[docNo]) pGroups[docNo] = [];
                pGroups[docNo].push(tx);
            }

            if (tx.status !== 'CANCELLED' && (tx.source === selectedBranch || tx.dest === selectedBranch)) {
                if (!hGroups[docNo]) hGroups[docNo] = [];
                hGroups[docNo].push(tx);
            }
        });

        return {
            pendingGroups: Object.values(pGroups),
            historyGroups: Object.values(hGroups).sort((a, b) => b[0].id - a[0].id),
        };
    }, [transactions, selectedBranch]);

    const handleAddItem = () => {
        setItems([...items, { palletId: '', qty: '' }]);
    };

    const handleRemoveItem = (index: number) => {
        if (items.length > 1) {
            setItems(items.filter((_, i) => i !== index));
        }
    };

    const handleItemChange = (index: number, field: 'palletId' | 'qty', value: string) => {
        const newItems = [...items];
        if (field === 'palletId') {
            newItems[index].palletId = value as PalletId;
        } else {
            newItems[index].qty = value;
        }
        setItems(newItems);
    };

    const handleViewTimeline = (tx: Transaction) => {
        setTimelineTx(tx);
        setIsTimelineOpen(true);
    };

    const handleVerifyDocument = (txGroup: Transaction[]) => {
        const tx = txGroup[0];
        const data = {
            type: tx.type,
            source: tx.source,
            dest: tx.dest,
            items: txGroup.map(t => ({ palletId: t.palletId, qty: t.qty })),
            docNo: tx.docNo,
            date: tx.date,
            carRegistration: tx.carRegistration,
            driverName: tx.driverName,
            transportCompany: tx.transportCompany,
            referenceDocNo: tx.referenceDocNo,
            note: tx.note
        };
        setPreviewData(data);
        setIsPreviewOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        // 🔒 Loading Guard: ป้องกันบันทึกก่อนข้อมูลโหลดเสร็จ
        if (!isDataLoaded) {
            Swal.fire({
                icon: 'warning',
                title: 'ระบบกำลังโหลดข้อมูล',
                text: 'ระบบกำลังโหลดข้อมูลประวัติ กรุณารอสักครู่แล้วลองใหม่',
                confirmButtonText: 'เข้าใจแล้ว',
                confirmButtonColor: '#0A4FE0',
            });
            return;
        }

        if (!target) {
            Swal.fire({
                icon: 'warning',
                title: 'ข้อมูลไม่ครบถ้วน',
                text: 'กรุณาเลือกปลายทาง/ต้นทาง',
                confirmButtonText: 'เข้าใจแล้ว',
                confirmButtonColor: '#0A4FE0',
            });
            return;
        }

        const validItems = items.filter(i => i.palletId && parseInt(i.qty) > 0);
        if (validItems.length === 0) {
            Swal.fire({
                icon: 'warning',
                title: 'ข้อมูลไม่ครบถ้วน',
                text: 'กรุณาระบุจำนวนและประเภทพาเลทอย่างน้อย 1 รายการ',
                confirmButtonText: 'เข้าใจแล้ว',
                confirmButtonColor: '#0A4FE0',
            });
            return;
        }

        const actualSource = transactionType === 'IN' ? target : selectedBranch;
        const actualDest = transactionType === 'IN' ? selectedBranch : target;

        // กติกาคู่ค้า × สาขา × ชนิด จากทะเบียนเดียว (utils/movementRules.ts)
        const ruleError = checkMovement({ source: actualSource, dest: actualDest, palletIds: validItems.map(i => i.palletId as PalletId) });
        if (ruleError) {
            Swal.fire({
                icon: 'error',
                title: 'ไม่สามารถทำรายการได้',
                text: ruleError,
                confirmButtonText: 'รับทราบ',
                confirmButtonColor: '#d33',
            });
            return;
        }

        // เลขเอกสารออกตอนบันทึก (จากข้อมูลสด ไม่ซ้ำ) · สถานะ : โอนระหว่างสาขา = รอรับ, เกี่ยวกับคู่ค้า = เสร็จทันที
        const docNo = '(ออกเลขตอนบันทึก)';
        const status: 'PENDING' | 'COMPLETED' =
            BRANCHES.some(b => b.id === actualSource) && BRANCHES.some(b => b.id === actualDest) ? 'PENDING' : 'COMPLETED';

        const srcPartner = EXTERNAL_PARTNERS.find(p => p.id === (transactionType === 'IN' ? target : selectedBranch));
        const dstPartner = EXTERNAL_PARTNERS.find(p => p.id === (transactionType === 'IN' ? selectedBranch : target));

        let display_source = srcPartner ? (srcPartner.name) : (BRANCHES.find(b => b.id === (transactionType === 'IN' ? target : selectedBranch))?.name || (transactionType === 'IN' ? target : selectedBranch));
        let display_dest = dstPartner ? (dstPartner.name) : (BRANCHES.find(b => b.id === (transactionType === 'IN' ? selectedBranch : target))?.name || (transactionType === 'IN' ? selectedBranch : target));

        // Special NW Hub Mapping for Lascam
        if (selectedBranch === 'hub_nw' && transactionType === 'OUT' && target === 'loscam_wangnoi') {
            display_dest = 'บ. นีโอ คอร์ปอเรท';
        }

        const data = {
            type: transactionType as TransactionType,
            source: transactionType === 'IN' ? target : selectedBranch,
            dest: transactionType === 'IN' ? selectedBranch : target,
            display_source,
            display_dest,
            items: validItems.map(i => ({
                palletId: i.palletId as PalletId,
                qty: parseInt(i.qty)
            })),
            docNo,
            date: effectiveDate(),
            referenceDocNo,
            status,
            ...transportInfo
        };

        if (transactionType === 'OUT' && status !== 'COMPLETED') {
            setPreviewData(data);
            setIsPreviewOpen(true);
        } else {
            saveTransaction(data);
        }
    };

    const saveTransaction = async (data: any) => {
        if (isProcessing) return;

        // ⚠️ Double-Deduction Alert: ตรวจสอบการทำรายการซ้ำภายใน 1 นาที
        const now = new Date().getTime();
        const recentDuplicates = transactions.filter(tx => {
            const txTime = new Date(tx.date).getTime();
            const isRecent = (now - txTime) < DUPLICATE_CHECK_WINDOW_MS;
            const isSameDocNo = data.referenceDocNo && tx.referenceDocNo === data.referenceDocNo;
            const isSameSourceDest = tx.source === data.source && tx.dest === data.dest;
            const isSameType = tx.type === data.type;
            return isRecent && (isSameDocNo || (isSameSourceDest && isSameType));
        });

        if (recentDuplicates.length > 0) {
            const lastTx = recentDuplicates[0];
            const result = await Swal.fire({
                icon: 'warning',
                title: '⚠️ คำเตือน: พบรายการที่อาจซ้ำ',
                html: `
                    <p>ระบบพบว่ามีการตัดสต็อกสำหรับรายการนี้เมื่อสักครู่นี้</p>
                    <p><strong>เลขที่เอกสาร:</strong> ${lastTx.docNo}</p>
                    <p><strong>เวลา:</strong> ${new Date(lastTx.date).toLocaleString('th-TH')}</p>
                    <hr/>
                    <p>คุณแน่ใจหรือไม่ว่าต้องการบันทึกซ้ำ?</p>
                `,
                showCancelButton: true,
                confirmButtonText: 'ยืนยันบันทึก',
                cancelButtonText: 'ยกเลิก',
                confirmButtonColor: '#d33',
                cancelButtonColor: '#64748b',
            });

            if (!result.isConfirmed) {
                return;
            }
        }

        try {
            setIsProcessing(true);
            // ใบรับซีโน่ที่ NW : ใบคืนอัตโนมัติบันทึกในคำสั่งเดียวกัน (ทำที่ StockContext ทุกหน้า)
            const savedDocNo = await addMovementBatch({
                type: data.type, source: data.source, dest: data.dest, items: data.items, date: data.date,
                carRegistration: data.carRegistration, vehicleType: data.vehicleType, driverName: data.driverName,
                transportCompany: data.transportCompany, referenceDocNo: data.referenceDocNo, note: data.note,
            });
            if (!savedDocNo) return; // ผู้ใช้กดยกเลิกตอนถามชื่อผู้ทำ — ไม่ได้บันทึก

            setTarget('');
            dateTouched.current = false;
            setTransactionDateRaw(bangkokDate());
            setReferenceDocNo('');
            setItems([{ palletId: '', qty: '' }]);
            setTransportInfo({
                carRegistration: '',
                vehicleType: '',
                driverName: '',
                transportCompany: ''
            });

            setIsPreviewOpen(false);
            setPreviewData(null);

            Swal.fire({
                icon: 'success',
                title: 'บันทึกสำเร็จ!',
                html: `เลขที่เอกสาร <b>${savedDocNo}</b>`,
                timer: 2500,
                showConfirmButton: false
            });
        } catch (error: any) {
            console.error("Save failed:", error);
            Swal.fire({
                icon: 'error',
                title: 'ไม่สามารถทำรายการได้!',
                text: error.message || 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง',
                confirmButtonText: 'ตกลง',
                confirmButtonColor: '#d33',
            });
        } finally {
            setIsProcessing(false);
        }
    };

    const handleConfirmSave = () => {
        if (previewData) {
            saveTransaction(previewData);
        }
    };

    const handleBatchConfirm = (txs: Transaction[]) => {
        setVerifyingGroup(txs);
        setIsReceiveModalOpen(true);
    };

    const handleConfirmReceive = async (txs: Transaction[]) => {
        if (isProcessing) return;
        try {
            setIsProcessing(true);
            await confirmTransactionsBatch(txs, verifyingGroup || undefined);
            Swal.fire({
                icon: 'success',
                title: 'เรียบร้อย!',
                text: 'ยืนยันการรับของเสร็จสมบูรณ์',
                timer: 1500,
                showConfirmButton: false
            });
            setVerifyingGroup(null);
            setIsReceiveModalOpen(false);
        } catch (error: any) {
            console.error("Confirm receive failed:", error);
            // แสดงสาเหตุจริงจากระบบ เดิมแสดงข้อความกลาง ๆ ทำให้ผู้ใช้หน้างาน
            // ไม่รู้ว่าติดอะไร และทีมงานตามหาสาเหตุไม่ได้
            Swal.fire({
                icon: 'error',
                title: 'ยืนยันรับของไม่สำเร็จ',
                text: error?.message || 'ไม่สามารถยืนยันการรับของได้ กรุณาลองใหม่อีกครั้ง',
                confirmButtonText: 'ตกลง',
                confirmButtonColor: '#d33',
            });
        } finally {
            setIsProcessing(false);
        }
    };

    const handleQuickSubmit = async (
        partnerId: string,
        palletId: PalletId,
        type: TransactionType,
        qty: number,
        additionalData?: {
            date: string;
            referenceDocNo: string;
            carRegistration: string;
            vehicleType: string;
            driverName: string;
            transportCompany: string;
        }
    ) => {
        if (!partnerId || !palletId || qty <= 0) return;

        // กติกาจากทะเบียนเดียว (เดิมหน้านี้ใช้กติกาซีโน่ "NW เท่านั้น" ไม่ตรงกับหน้าอื่น)
        const ruleError = checkMovement({
            source: type === 'IN' ? partnerId : selectedBranch,
            dest: type === 'IN' ? selectedBranch : partnerId,
            palletIds: [palletId],
        });
        if (ruleError) {
            Swal.fire({
                icon: 'error',
                title: 'ไม่สามารถทำรายการได้',
                text: ruleError,
                confirmButtonText: 'รับทราบ',
                confirmButtonColor: '#d33',
            });
            return;
        }

        const transactionDate = additionalData?.date || bangkokDate();
        const docNo = '(ออกเลขตอนบันทึก)';
        const status: 'PENDING' | 'COMPLETED' = 'COMPLETED'; // คู่ค้า = เสร็จทันที

        const srcPartner = EXTERNAL_PARTNERS.find(p => p.id === (type === 'IN' ? partnerId : selectedBranch));
        const dstPartner = EXTERNAL_PARTNERS.find(p => p.id === (type === 'IN' ? selectedBranch : partnerId));

        let display_source = srcPartner ? (srcPartner.name) : (BRANCHES.find(b => b.id === (type === 'IN' ? partnerId : selectedBranch))?.name || (type === 'IN' ? partnerId : selectedBranch));
        let display_dest = dstPartner ? (dstPartner.name) : (BRANCHES.find(b => b.id === (type === 'IN' ? selectedBranch : partnerId))?.name || (type === 'IN' ? selectedBranch : partnerId));

        // Special NW Hub Mapping for Lascam
        if (selectedBranch === 'hub_nw' && type === 'OUT' && partnerId === 'loscam_wangnoi') {
            display_dest = 'บ. นีโอ คอร์ปอเรท';
        }

        const data = {
            type,
            source: type === 'IN' ? partnerId : selectedBranch,
            dest: type === 'IN' ? selectedBranch : partnerId,
            display_source,
            display_dest,
            items: [{ palletId, qty }],
            docNo,
            date: transactionDate,
            referenceDocNo: additionalData?.referenceDocNo || '',
            carRegistration: additionalData?.carRegistration || '',
            vehicleType: additionalData?.vehicleType || '',
            driverName: additionalData?.driverName || '',
            transportCompany: additionalData?.transportCompany || '',
            status,
            note: 'Quick Loop Entry'
        };

        await saveTransaction(data);
    };

    const handleDeleteGroup = (txGroup: Transaction[]) => {
        askCancelReason(txGroup[0].docNo).then(async (reason) => {
            if (!reason) return;
            if (isProcessing) return;

            try {
                setIsProcessing(true);

                // เรียกครั้งเดียวด้วย id แถวแรกพอ เพราะ createCancelMutator จะหาแถวอื่น
                // ของเอกสารเดียวกันจากข้อมูลสดแล้วยกเลิกให้ทั้งเอกสาร (ตรวจสิทธิ์ + เก็บเหตุผล / ผู้ยกเลิก)
                await deleteTransaction(txGroup[0].id, reason);

                Swal.fire(
                    'ลบสำเร็จ!',
                    'รายการถูกยกเลิกและคืนยอดสต๊อกแล้ว',
                    'success'
                );
            } catch (error: any) {
                // ต้องรอผลจริงก่อนแจ้งสำเร็จ มิฉะนั้นผู้ใช้จะเข้าใจว่ายกเลิกแล้ว
                // ทั้งที่ระบบปฏิเสธ (เช่น เอกสารรุ่นเก่า หรือยกเลิกแล้วสต็อกจะติดลบ)
                console.error('Delete failed:', error);
                Swal.fire({
                    icon: 'error',
                    title: 'ยกเลิกไม่สำเร็จ',
                    text: error?.message || 'ไม่สามารถยกเลิกเอกสารได้ กรุณาลองใหม่อีกครั้ง',
                    confirmButtonText: 'รับทราบ',
                    confirmButtonColor: '#d33',
                });
            } finally {
                setIsProcessing(false);
            }
        });
    };

    return {
        subTab, setSubTab,
        mode, setMode,
        transactionType, setTransactionType,
        target, setTarget,
        transactionDate, setTransactionDate,
        referenceDocNo, setReferenceDocNo,
        items, setItems,
        transportInfo, setTransportInfo,
        verifyingGroup, setVerifyingGroup,
        isReceiveModalOpen, setIsReceiveModalOpen,
        isProcessing,
        timelineTx, setTimelineTx,
        isTimelineOpen, setIsTimelineOpen,
        isPreviewOpen, setIsPreviewOpen,
        previewData, setPreviewData,
        pendingGroups, historyGroups,
        suggestions,
        handleAddItem, handleRemoveItem, handleItemChange,
        handleViewTimeline, handleVerifyDocument, handleSubmit, handleConfirmSave,
        handleBatchConfirm, handleConfirmReceive,
        handleQuickSubmit,
        handleDeleteGroup
    };
}
