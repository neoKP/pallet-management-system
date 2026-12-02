import React, { createContext, useContext, useState, useCallback, ReactNode, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext';
import { isStaffRole } from '../utils/authClaims';
import { Stock, Transaction, BranchId, PalletId, TransactionType, PalletRequest, PalletRequestType, Branch, Partner, PalletType, SystemConfig } from '../types';
import { INITIAL_STOCK, INITIAL_TRANSACTIONS, BRANCHES, EXTERNAL_PARTNERS, PALLET_TYPES } from '../constants';
import * as firebaseService from '../services/firebase';
import * as telegramService from '../services/telegramService';
import { calculatePartnerBalance } from '../utils/businessLogic';
import { validateAdjustReference } from '../utils/auditControls';
import {
    createMovementMutator,
    createConfirmReceiveMutator,
    createCancelMutator,
    createTxOnlyMutator,
    createMaintenanceMutator,
    createAdjustMutator,
    createPartnerAdjustMutator,
    createResolveDiffMutator,
    distributeScrap,
    StockValidationError,
    Actor,
    DiffResolution,
    MutationResult,
} from '../utils/stockMutation';
import { bangkokDate, docDateToTimestamp, newDocMarker, validateDocDate } from '../utils/ledger';
import { checkMovement, docPrefix, movementStatus, needsSinoAutoReturn } from '../utils/movementRules';
import { ensureActorName } from '../utils/actorName';

export interface MovementInput {
    type: TransactionType;
    source: string;
    dest: string;
    items: { palletId: PalletId; qty: number }[];
    /** วันที่เอกสาร YYYY-MM-DD (ไม่ใส่ = วันนี้ตามเวลาไทย) */
    date?: string;
    /** ใช้เฉพาะเอกสารที่มีเลขจากระบบอื่นแล้ว — ปกติให้ระบบออกเลขเอง */
    docNo?: string;
    /** prefix เลขเอกสารพิเศษ (เช่น DIST-OUT ของใบขอพาเลท) เลขลำดับยังออกจากข้อมูลสด */
    docPrefix?: string;
    carRegistration?: string;
    vehicleType?: string;
    driverName?: string;
    transportCompany?: string;
    referenceDocNo?: string;
    note?: string;
}

interface StockContextType {
    stock: Stock;
    transactions: Transaction[];
    addTransaction: (transaction: Partial<Transaction>) => Promise<string | undefined>;
    /** บันทึกใบเคลื่อนย้าย คืนเลขเอกสารจริง (undefined = ผู้ใช้ยกเลิกตอนถามชื่อ) */
    addMovementBatch: (data: MovementInput) => Promise<string | undefined>;
    confirmTransaction: (txId: number) => Promise<void>;
    // คืน Promise เพื่อให้ชั้น UI รอผลและจับ error ได้
    confirmTransactionsBatch: (results: Transaction[], originalTxs?: Transaction[], reason?: string) => Promise<void>;
    deleteTransaction: (txId: number, reason?: string) => Promise<void>;
    resolveDiff: (difId: number, resolution: DiffResolution, reason: string) => Promise<void>;
    processBatchMaintenance: (data: {
        items: { palletId: PalletId; qty: number }[];
        fixedQty: number;
        scrappedQty: number;
        note: string;
        branchId: BranchId;
        targetBranchId?: BranchId;
        targetPalletId?: PalletId;
        scrapRevenue?: number;
    }) => Promise<void>;
    getStockForBranch: (branchId: BranchId) => Record<PalletId, number>;
    palletRequests: PalletRequest[];
    createPalletRequest: (data: Partial<PalletRequest>) => Promise<void>;
    updatePalletRequest: (req: PalletRequest) => Promise<void>;
    config: SystemConfig;
    updateSystemConfig: (newConfig: Partial<SystemConfig>) => Promise<void>;
    adjustStock: (data: {
        targetId: string;
        palletId: PalletId;
        newQty: number;
        reason: string;
        userName: string;
        isInitial?: boolean;
        customDate?: string;
        // เลขที่ CAR/PAR หรือใบตรวจนับ — บังคับกรอก ยกเว้นการตั้งยอดเริ่มต้น
        referenceDocNo?: string;
        /** ยอดที่ผู้ใช้เห็นตอนกรอก (ไม่ใส่ = ยอดบนจอตอนกด) ถ้ายอดสดต่างจากนี้ ระบบหยุดให้ดูใหม่ */
        expectedQty?: number;
    }) => Promise<void>;
    thresholds: any;
    updateThresholds: (data: any) => Promise<void>;
    updateTransaction: (tx: Transaction) => Promise<void>;
    reconcileStock: (data: { targetId: string; palletId: PalletId; calculatedStock: number; userName: string }) => Promise<void>;
    processScrapSale: (data: { palletId: PalletId; qty: number; revenue: number; note?: string }) => Promise<void>;
    processScrapDiscard: (data: { palletId: PalletId; qty: number; note?: string }) => Promise<void>;
    /** เปลี่ยนชื่อผู้ทำรายการที่เครื่องจำไว้ */
    changeActorName: () => Promise<string | null>;
    isDataLoaded: boolean; // Loading Guard: ข้อมูลโหลดเสร็จหรือยัง
}

const StockContext = createContext<StockContextType | undefined>(undefined);

export const useStock = () => {
    const context = useContext(StockContext);
    if (!context) {
        throw new Error('useStock must be used within a StockProvider');
    }
    return context;
};

interface StockProviderProps {
    children: ReactNode;
}

/** รหัสสุ่มของการกดหนึ่งครั้ง (กันบันทึกซ้ำ) */
const newClientKey = (): string => {
    try {
        const a = new Uint32Array(3);
        crypto.getRandomValues(a);
        return `ck-${Date.now().toString(36)}-${Array.from(a, n => n.toString(36)).join('')}`;
    } catch {
        return `ck-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    }
};

const nameOf = (id: string) =>
    BRANCHES.find((b: Branch) => b.id === id)?.name || EXTERNAL_PARTNERS.find((p: Partner) => p.id === id)?.name || id;

export const StockProvider: React.FC<StockProviderProps> = ({ children }) => {
    const [stock, setStock] = useState<Stock>(INITIAL_STOCK);
    const [transactions, setTransactions] = useState<Transaction[]>(INITIAL_TRANSACTIONS);
    const [palletRequests, setPalletRequests] = useState<PalletRequest[]>([]);
    const [config, setConfig] = useState<SystemConfig>({ telegramChatId: '' });
    const [thresholds, setThresholds] = useState<any>(null);
    const [isDataLoaded, setIsDataLoaded] = useState(false); // Loading Guard

    // ดึงข้อมูลเฉพาะเมื่อพนักงาน (ADMIN / USER) ล็อกอินแล้ว
    // - คนที่ยังไม่ล็อกอิน / คู่ค้า ไม่มีสิทธิ์อ่านฐาน (กฎ STEP3) ถ้าเปิด listener ไว้จะโดนปฏิเสธแล้วถูกตัดทิ้ง
    // - ออกจากระบบแล้วล้างข้อมูลออกจากหน่วยความจำของหน้าเว็บ
    const { currentUser } = useAuth();
    const canReadDb = isStaffRole(currentUser?.role);

    // กันกดบันทึกซ้อนกันจากหลายปุ่มในเครื่องเดียว (ปุ่มแต่ละหน้ามีตัวกันของตัวเองอีกชั้น)
    const inFlight = useRef(0);

    useEffect(() => {
        if (!canReadDb) {
            setStock(INITIAL_STOCK);
            setTransactions(INITIAL_TRANSACTIONS);
            setPalletRequests([]);
            setConfig({ telegramChatId: '' });
            setThresholds(null);
            setIsDataLoaded(false);
            return;
        }

        let stockLoaded = false;
        let transactionsLoaded = false;

        const checkAllLoaded = () => {
            if (stockLoaded && transactionsLoaded) {
                setIsDataLoaded(true);
                console.log('✅ All data loaded from Firebase');
            }
        };

        firebaseService.initializeData().then(() => {
            console.log('Firebase data initialized/checked.');
        });
        const unsubs = [
            firebaseService.subscribeToStock((data: Stock) => {
                if (data) {
                    setStock(data);
                    stockLoaded = true;
                    checkAllLoaded();
                }
            }),
            firebaseService.subscribeToTransactions((data: Transaction[]) => {
                if (data) {
                    setTransactions(data);
                    transactionsLoaded = true;
                    checkAllLoaded();
                }
            }),
            firebaseService.subscribeToPalletRequests((data: any[]) => {
                if (data) setPalletRequests(data as PalletRequest[]);
            }),
            firebaseService.subscribeToConfig((data: any) => {
                if (data) setConfig(data);
            }),
            firebaseService.subscribeToThresholds((data: any) => {
                if (data) setThresholds(data);
            }),
        ];
        return () => unsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch { /* ignore */ } });
    }, [canReadDb, currentUser?.username]);

    /**
     * ผู้ทำรายการ (บัญชี + ชื่อคนกด) — ถามชื่อเมื่อเครื่องยังไม่เคยจำ
     * คืน null เมื่อผู้ใช้กดยกเลิก (ไม่บันทึกอะไร)
     */
    const getActor = useCallback(async (): Promise<Actor> => {
        if (!currentUser) throw new StockValidationError('กรุณาเข้าสู่ระบบ');
        const staff = (config.staffNames?.[currentUser.branchId || 'ALL'] || config.staffNames?.ALL || []) as string[];
        const name = await ensureActorName(currentUser.username, staff);
        // กดยกเลิกตอนถามชื่อ = ไม่บันทึก : โยน error ให้ทุกหน้าแสดงว่า "ยังไม่ได้บันทึก" (ห้ามขึ้นสำเร็จ)
        if (!name) throw new StockValidationError('ยังไม่ได้บันทึก : ต้องระบุชื่อผู้ทำรายการก่อน');
        return { username: currentUser.username, name, role: currentUser.role };
    }, [currentUser, config.staffNames]);

    const changeActorName = useCallback(async () => {
        if (!currentUser) return null;
        const staff = (config.staffNames?.[currentUser.branchId || 'ALL'] || config.staffNames?.ALL || []) as string[];
        return ensureActorName(currentUser.username, staff, true);
    }, [currentUser, config.staffNames]);

    const notify = useCallback(async (message: string) => {
        if (!config.telegramChatId) return;
        try { await telegramService.sendMessage(config.telegramChatId, message); }
        catch (err) { console.error('Failed to send Telegram notification:', err); }
    }, [config.telegramChatId]);

    const generateRequestNo = useCallback((dateStr: string, requestType: PalletRequestType = 'PUSH') => {
        const datePart = dateStr.replace(/-/g, '');
        const prefix = requestType === 'PULL' ? 'REQ-PULL' : 'REQ-PUSH';
        const existingReqs = palletRequests.filter(r => r.requestNo.startsWith(`${prefix}-${datePart}`));
        const running = (existingReqs.length + 1).toString().padStart(3, '0');
        return `${prefix}-${datePart}-${running}`;
    }, [palletRequests]);

    /**
     * บันทึกใบเคลื่อนย้าย — ทุกหน้าต้องผ่านที่นี่ (ฟอร์ม · หน้าทางลัด · ใบขอพาเลท · ส่งซ่อม)
     *   1. ตรวจกติกาคู่ค้า × สาขา × ชนิด จากทะเบียนเดียว
     *   2. ตรวจวันที่เอกสารตามสิทธิ์ (ผู้ใช้สาขา = วันนี้ · Admin ย้อนได้ 7 วัน)
     *   3. ถามชื่อผู้ทำ · ใส่รหัสการกด (กันซ้ำ)
     *   4. ออกเลขเอกสาร + ตรวจของพอ + หัก / บวกยอด ในคำสั่งเดียวกับข้อมูลสด
     *   5. ซีโน่รับเข้า NW : ใบคืนอัตโนมัติบันทึกพร้อมกันในคำสั่งเดียว (D2)
     */
    const addMovementBatch = useCallback(async (data: MovementInput): Promise<string | undefined> => {
        const items = (data.items || []).filter(i => i && i.palletId && Number(i.qty) > 0)
            .map(i => ({ palletId: i.palletId, qty: Number(i.qty) }));
        if (!items.length) throw new StockValidationError('กรุณาระบุชนิดและจำนวนพาเลทอย่างน้อย 1 รายการ');
        if (items.some(i => !Number.isInteger(i.qty))) throw new StockValidationError('จำนวนพาเลทต้องเป็นจำนวนเต็ม');
        const ruleError = checkMovement({ source: data.source, dest: data.dest, palletIds: items.map(i => i.palletId) });
        if (ruleError) throw new StockValidationError(ruleError);

        const now = new Date();
        const docDate = data.date || bangkokDate(now);
        const dateError = validateDocDate(docDate, currentUser?.role, now);
        if (dateError) throw new StockValidationError(dateError);

        // กันกดซ้อน : นับตั้งแต่ก่อนถามชื่อ (เดิมนับหลังถาม กดสองครั้งระหว่างหน้าต่างถามชื่อเปิดอยู่ = บันทึกสองใบ)
        if (inFlight.current > 0) throw new StockValidationError('กำลังบันทึกรายการก่อนหน้า กรุณารอสักครู่');
        inFlight.current++;
        try {
        const actor = await getActor();

        const timestamp = docDateToTimestamp(docDate, now);
        const createdAt = now.toISOString();
        const status = movementStatus(data.source, data.dest);
        const prefix = data.docPrefix || docPrefix(data.type, data.source, data.dest);
        const marker = data.docNo || newDocMarker(prefix, docDate);
        const base = (palletId: PalletId, qty: number, i: number): Transaction => {
            const t: Transaction = {
                id: now.getTime() + i, date: timestamp, docNo: marker, type: data.type, status,
                source: data.source, dest: data.dest, palletId, qty,
                createdAt, createdBy: actor.username, createdByName: actor.name,
            } as Transaction;
            // Firebase ไม่รับค่า undefined
            (['carRegistration', 'vehicleType', 'driverName', 'transportCompany', 'referenceDocNo', 'note'] as const).forEach(k => {
                const v = (data as any)[k];
                if (typeof v === 'string' && v.trim()) (t as any)[k] = v.trim();
            });
            return t;
        };
        const rows = items.map((it, i) => base(it.palletId, it.qty, i));
        if (needsSinoAutoReturn(data)) {
            items.forEach((it, i) => {
                rows.push({
                    ...base(it.palletId, it.qty, items.length + i),
                    type: 'OUT', status: 'COMPLETED', source: 'hub_nw', dest: 'sino',
                    docNo: data.docNo ? `${data.docNo}-AUTO` : newDocMarker(prefix, docDate, '-AUTO'),
                    autoOf: marker,
                    note: 'คืนซีโน่อัตโนมัติ (บันทึกพร้อมใบรับ)',
                });
            });
        }

        const result: MutationResult = {};
        await firebaseService.commitStockMutation(createMovementMutator(rows, { clientKey: newClientKey(), result }));
        const docNo = result.docNo || marker;

        const message = telegramService.formatMovementNotification({
            type: data.type, docNo, items,
            referenceDocNo: data.referenceDocNo, carRegistration: data.carRegistration, vehicleType: data.vehicleType,
            driverName: data.driverName, transportCompany: data.transportCompany,
        }, nameOf(data.source), nameOf(data.dest));
        notify(message);
        return docNo;
        } finally {
            inFlight.current--;
        }
    }, [currentUser?.role, getActor, notify]);

    /** ใช้กับหน้าส่งซ่อม (รายการเดียว) — ผ่านเส้นทางเดียวกับ addMovementBatch */
    const addTransaction = useCallback(async (txData: Partial<Transaction>) => {
        if (!txData.type || !txData.source || !txData.dest || !txData.palletId) return undefined;
        return addMovementBatch({
            type: txData.type as TransactionType, source: txData.source, dest: txData.dest,
            items: [{ palletId: txData.palletId as PalletId, qty: Number(txData.qty) || 0 }],
            note: txData.note, carRegistration: txData.carRegistration, vehicleType: txData.vehicleType,
            driverName: txData.driverName, transportCompany: txData.transportCompany, referenceDocNo: txData.referenceDocNo,
        });
    }, [addMovementBatch]);

    const confirmTransactionsBatch = useCallback(async (results: Transaction[], originalTxs?: Transaction[], reason?: string) => {
        const actor = await getActor();
        await firebaseService.commitStockMutation(createConfirmReceiveMutator(results, originalTxs, { actor, reason, clientKey: newClientKey() }));
    }, [getActor]);

    const confirmTransaction = useCallback(async (txId: number) => {
        const tx = transactions.find(t => t.id === txId);
        if (!tx || tx.status === 'COMPLETED') return;
        const group = transactions.filter(t => t.docNo === tx.docNo && t.date === tx.date && t.source === tx.source && t.dest === tx.dest && t.status === 'PENDING');
        await confirmTransactionsBatch(group);
    }, [transactions, confirmTransactionsBatch]);

    const deleteTransaction = useCallback(async (txId: number, reason?: string) => {
        const actor = await getActor();
        // ค้นหาแถวที่จะยกเลิกภายใน transaction (จากข้อมูลสด) เพื่อกันการยกเลิกซ้ำ
        await firebaseService.commitStockMutation(createCancelMutator(txId, { actor, reason: reason || '', clientKey: newClientKey() }));
    }, [getActor]);

    const resolveDiff = useCallback(async (difId: number, resolution: DiffResolution, reason: string) => {
        const actor = await getActor();
        await firebaseService.commitStockMutation(createResolveDiffMutator(difId, resolution, actor, reason));
    }, [getActor]);

    const processBatchMaintenance = useCallback(async (data: {
        items: { palletId: PalletId; qty: number }[];
        fixedQty: number;
        scrappedQty: number;
        note: string;
        branchId: BranchId;
        targetBranchId?: BranchId;
        targetPalletId?: PalletId;
        scrapRevenue?: number;
    }) => {
        const actor = await getActor();
        const now = new Date();
        const today = bangkokDate(now);
        const stamp = { createdAt: now.toISOString(), createdBy: actor.username, createdByName: actor.name };
        // บันทึกรายละเอียดการเคลื่อนไหวไว้ในเอกสารด้วย เพราะงานซ่อมกระทบสต็อกหลายช่อง
        // แต่ Transaction เก็บ palletId/qty ได้ชุดเดียว ถ้าไม่เก็บส่วนนี้ไว้
        // เวลายกเลิกเอกสารจะย้อนสต็อกไม่ครบ (เคยทำให้คลังซ่อมติดลบและคลังซากเกิน)
        const newTx: Transaction = {
            id: now.getTime(), date: now.toISOString(), docNo: newDocMarker('MNT', today), type: 'MAINTENANCE', status: 'COMPLETED',
            source: data.branchId, dest: data.branchId, palletId: data.targetPalletId || 'general',
            qty: data.fixedQty, note: data.note || '', noteExtended: `SCRAP: ${data.scrappedQty}`,
            maintenanceItems: data.items,
            scrapAllocations: distributeScrap(data.items, data.scrappedQty),
            ...stamp,
        } as Transaction;
        if (data.scrapRevenue) newTx.scrapRevenue = data.scrapRevenue;

        const target = data.targetBranchId && data.targetBranchId !== data.branchId ? data.targetBranchId : undefined;
        const result: MutationResult = {};
        await firebaseService.commitStockMutation(createMaintenanceMutator({
            branchId: data.branchId,
            items: data.items,
            fixedQty: data.fixedQty,
            targetPalletId: (data.targetPalletId || 'general') as PalletId,
            scrappedQty: data.scrappedQty,
            auditTx: newTx,
            clientKey: newClientKey(),
            transfer: target ? {
                dest: target,
                tx: { id: now.getTime() + 1, date: now.toISOString(), docNo: newDocMarker('INT', today), note: `ส่งกลับหลังซ่อม (${data.note || 'งานซ่อม'})`, ...stamp } as Transaction,
            } : undefined,
            result,
        }));

        const branchName = nameOf(data.branchId);
        notify(telegramService.formatMaintenanceNotification({ ...newTx, docNo: result.docNo || newTx.docNo }, data.scrappedQty, branchName));
    }, [getActor, notify]);

    const createPalletRequest = useCallback(async (req: any) => {
        const dateStr = bangkokDate();
        const nreq = { ...req, id: Date.now().toString(), date: dateStr, requestNo: generateRequestNo(dateStr, req.requestType), status: 'PENDING' };
        await firebaseService.updatePalletRequest(nreq);
    }, [generateRequestNo]);

    const updatePalletRequest = useCallback(async (req: any) => {
        await firebaseService.updatePalletRequest(req);
    }, []);

    const updateSystemConfig = async (newConfig: any) => {
        await firebaseService.updateConfig(newConfig);
    };

    const adjustStock = useCallback(async (data: {
        targetId: string;
        palletId: PalletId;
        newQty: number;
        reason: string;
        userName: string;
        isInitial?: boolean;
        customDate?: string;
        referenceDocNo?: string;
        expectedQty?: number;
    }) => {
        // ทุกการปรับยอดต้องสอบกลับได้ว่ามาจากใบตรวจนับหรือ CAR/PAR ใบไหน
        const referenceDocNo = validateAdjustReference(data.referenceDocNo, data.isInitial);
        const actor = await getActor();
        const now = new Date();
        // วันที่ย้อนหลัง : ยอดตั้งต้น (ระบุวันล็อตเพื่อคิดอายุ) = Admin เท่านั้น · การปรับยอดทั่วไปใช้เกณฑ์เดียวกับใบเคลื่อนย้าย
        if (data.isInitial && currentUser?.role !== 'ADMIN') throw new StockValidationError('ตั้งยอดเริ่มต้นได้เฉพาะ Admin');
        if (data.customDate) {
            if (Number.isNaN(Date.parse(data.customDate))) throw new StockValidationError('วันที่ไม่ถูกต้อง');
            if (!data.isInitial) {
                // การปรับยอดทั่วไปรับเฉพาะ YYYY-MM-DD (วันตามเวลาไทย) ไม่แปลงเวลา จึงไม่มีช่องให้เลี่ยงเกณฑ์วัน
                const dateError = validateDocDate(data.customDate, currentUser?.role, now);
                if (dateError) throw new StockValidationError(dateError);
            } else if (Date.parse(data.customDate) > now.getTime()) {
                throw new StockValidationError('วันที่ล็อตต้องไม่เกินวันนี้');
            }
        }
        const ts = !data.customDate ? now.toISOString()
            : data.isInitial ? new Date(data.customDate).toISOString() : docDateToTimestamp(data.customDate, now);
        const docDate = data.customDate ? bangkokDate(new Date(data.customDate)) : bangkokDate(now);
        const isBranch = BRANCHES.some((b: Branch) => b.id === data.targetId);

        const tx: Transaction = {
            id: now.getTime(), date: ts, docNo: newDocMarker('ADJ', docDate), type: 'ADJUST', status: 'COMPLETED',
            source: '', dest: '', palletId: data.palletId, qty: 0, note: data.reason,
            adjustedBy: data.userName || actor.name, createdAt: now.toISOString(), createdBy: actor.username, createdByName: actor.name,
            clientKey: newClientKey(),
        } as Transaction;
        if (data.isInitial) tx.isInitial = true;
        // Firebase ไม่รับค่า undefined จึงใส่เฉพาะเมื่อมีค่า
        if (referenceDocNo) tx.referenceDocNo = referenceDocNo;

        if (isBranch) {
            const expectedQty = data.expectedQty ?? (stock[data.targetId as BranchId]?.[data.palletId as PalletId] || 0);
            await firebaseService.commitStockMutation(createAdjustMutator({
                branchId: data.targetId, palletId: data.palletId, newQty: data.newQty, expectedQty, tx,
            }));
        } else {
            // ยอดคู่ค้าคำนวณจากรายการเคลื่อนไหว ไม่มีช่องสต็อก — คิดจากรายการสดในคำสั่งเดียวกัน
            // (เดิมคิดจากรายการบนจอ ถ้ามีรายการเข้ามาระหว่างกรอก ส่วนต่างจะผิด)
            const expectedQty = data.expectedQty ?? calculatePartnerBalance(transactions, data.targetId, data.palletId);
            await firebaseService.commitStockMutation(createPartnerAdjustMutator({
                partnerId: data.targetId, palletId: data.palletId, newQty: data.newQty, expectedQty, tx,
            }));
        }
    }, [stock, transactions, getActor, currentUser?.role]);

    /**
     * ปิดใช้งาน (แผนพัฒนา P0-3) : เดิมเขียนยอดสต็อกให้ "เท่ายอดคำนวณ" โดยไม่บันทึกรายการ
     * ทำให้ยอดเปลี่ยนแล้วตามย้อนไม่ได้ — การแก้ยอดทุกแบบต้องผ่านใบปรับยอดที่มีเลขอ้างอิง
     */
    const reconcileStock = useCallback(async () => {
        throw new StockValidationError('ปิดใช้งานแล้ว : การแก้ยอดต้องทำผ่านใบปรับยอด (มีเลขอ้างอิงใบตรวจนับ) เพื่อให้ตามย้อนได้');
    }, []);

    const scrapTx = (now: Date, actor: Actor, type: 'SCRAP_SALE' | 'SCRAP_DISCARD', dest: string, palletId: PalletId, qty: number, note: string): Transaction => ({
        id: now.getTime(), date: now.toISOString(), docNo: newDocMarker('SCR', bangkokDate(now)), type, status: 'COMPLETED',
        source: 'scrap_stock', dest, palletId, qty, note,
        createdAt: now.toISOString(), createdBy: actor.username, createdByName: actor.name,
    } as Transaction);

    const processScrapSale = useCallback(async (data: { palletId: PalletId; qty: number; revenue: number; note?: string }) => {
        const actor = await getActor();
        const tx = { ...scrapTx(new Date(), actor, 'SCRAP_SALE', 'SOLD', data.palletId, data.qty, data.note || 'ขายซาก'), scrapRevenue: data.revenue };
        await firebaseService.commitStockMutation(createMovementMutator([tx], { clientKey: newClientKey() }));
        const palletName = PALLET_TYPES.find((p: PalletType) => p.id === data.palletId)?.name || data.palletId;
        notify(`🏷️ *ขายซาก*\n${palletName}: ${data.qty} ตัว\nรายได้: ${data.revenue.toLocaleString()} บาท`);
    }, [getActor, notify]);

    const processScrapDiscard = useCallback(async (data: { palletId: PalletId; qty: number; note?: string }) => {
        const actor = await getActor();
        const tx = scrapTx(new Date(), actor, 'SCRAP_DISCARD', 'DISCARDED', data.palletId, data.qty, data.note || 'ทิ้ง/เสีย');
        await firebaseService.commitStockMutation(createMovementMutator([tx], { clientKey: newClientKey() }));
    }, [getActor]);

    const updateTransaction = useCallback(async (tx: Transaction) => {
        // แก้ไขข้อมูลเอกสารอย่างเดียว ไม่กระทบยอดสต็อก — ห้ามเปลี่ยนจำนวน / ชนิด / ต้นทาง / ปลายทาง / สถานะ
        await firebaseService.commitStockMutation((currentStock, currentTxs) => {
            const live = currentTxs.find(t => t && t.id === tx.id);
            if (!live) throw new StockValidationError('ไม่พบรายการ กรุณารีเฟรชหน้าจอ');
            const locked: (keyof Transaction)[] = ['qty', 'palletId', 'source', 'dest', 'status', 'type', 'docNo', 'date'];
            if (locked.some(k => (live as any)[k] !== (tx as any)[k])) {
                throw new StockValidationError('แก้จำนวน / ชนิด / ต้นทาง / ปลายทาง / สถานะ ผ่านหน้านี้ไม่ได้');
            }
            return createTxOnlyMutator([tx])(currentStock, currentTxs);
        });

        if (tx.scrapRevenue) notify(telegramService.formatScrapSaleNotification(tx, tx.scrapRevenue));
    }, [notify]);

    return (
        <StockContext.Provider
            value={{
                stock, transactions, addTransaction, addMovementBatch, confirmTransaction,
                confirmTransactionsBatch, deleteTransaction, resolveDiff, processBatchMaintenance,
                getStockForBranch: (id: BranchId) => stock[id] || {}, palletRequests, createPalletRequest,
                updatePalletRequest, config, updateSystemConfig, adjustStock,
                thresholds, updateThresholds: firebaseService.updateThresholds,
                updateTransaction, reconcileStock, processScrapSale, processScrapDiscard, changeActorName, isDataLoaded
            }}
        >
            {children}
        </StockContext.Provider>
    );
};
