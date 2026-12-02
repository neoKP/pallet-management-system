import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Send, PackagePlus, Undo2, Hand, CircleAlert, ChevronRight, ChevronLeft, XCircle } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { BranchId, Transaction, User } from '../../types';
import { useStock } from '../../contexts/StockContext';
import { askCancelReason } from '../../hooks/useMovementLogic';
import { bangkokDate } from '../../utils/ledger';
import { cancelPermissionError } from '../../utils/stockMutation';
import { PALLET_DOT, PALLET_SHORT, placeShort, thaiDateTime } from '../../utils/palletUi';
import PalletRequestTab from './PalletRequestTab';
import DiffReviewPanel from './DiffReviewPanel';
import ActorChip from './ActorChip';
import ReceiveJob, { pendingDocsFor } from './v2/ReceiveJob';
import SendJob, { SendMode } from './v2/SendJob';

export type MovementJob = 'hub' | 'receive' | 'send' | 'partnerIn' | 'partnerOut' | 'requests';

const TITLES: Record<MovementJob, string> = {
    hub: 'รับ - ส่งพาเลท', receive: 'รับของเข้า', send: 'ส่งไปสาขาอื่น',
    partnerIn: 'รับจากคู่ค้า', partnerOut: 'คืนคู่ค้า', requests: 'ใบขอพาเลท',
};

interface MovementTabProps {
    selectedBranch: BranchId;
    transactions: Transaction[];
    currentUser?: User;
    job?: MovementJob;
    onJobChange?: (job: MovementJob) => void;
    onScan?: () => void;
    onHome?: () => void;
}

/**
 * รับ - ส่งพาเลท — ออกแบบใหม่ตามแบบ M1–M5 / W2 (D9 · 2 ธ.ค. 69)
 *   หน้าแรกของเมนู = การ์ดงาน "1 งาน 1 ปุ่ม" (ไม่มีฟอร์มรวม IN / OUT แล้ว)
 *   ทุกงานบันทึกผ่านคำสั่งเดิมใน StockContext (ตรวจกติกา / เลขใบ / ผู้ทำ / กันซ้ำ ที่ผ่านรีวิวแล้ว)
 */
const MovementTab: React.FC<MovementTabProps> = ({ selectedBranch, transactions, currentUser, job: jobProp, onJobChange, onScan, onHome }) => {
    const { deleteTransaction } = useStock();
    const [jobLocal, setJobLocal] = useState<MovementJob>(jobProp || 'hub');
    const job = jobProp ?? jobLocal;
    const setJob = (j: MovementJob) => { setJobLocal(j); onJobChange?.(j); };
    const [title, setTitle] = useState(TITLES[job]);
    useEffect(() => { setTitle(TITLES[job]); window.scrollTo({ top: 0 }); }, [job]);

    const branch = selectedBranch;
    const pendingIn = useMemo(() => pendingDocsFor(transactions, branch).length, [transactions, branch]);
    const outStats = useMemo(() => {
        const docs = new Map<string, number>();
        transactions.forEach(t => {
            if (t && t.status === 'PENDING' && !t.difKind && t.source === branch) {
                docs.set(`${t.docNo}|${t.date}|${t.dest}`, Date.parse(t.createdAt || t.date));
            }
        });
        const late = [...docs.values()].filter(ms => Date.now() - ms > 24 * 3600 * 1000).length;
        return { count: docs.size, late };
    }, [transactions, branch]);
    const openDiff = useMemo(() => transactions.filter(t => t && t.difStatus === 'OPEN' && (t.difFrom === branch || t.difTo === branch)).length, [transactions, branch]);

    // ใบของสาขานี้ที่สร้างวันนี้ (ยกเลิกได้ตามสิทธิ์ — ระบบตรวจสิทธิ์อีกชั้นตอนยกเลิก)
    const today = bangkokDate();
    const todayDocs = useMemo(() => {
        const g = new Map<string, Transaction[]>();
        transactions.forEach(t => {
            if (!t || t.status === 'CANCELLED' || t.difKind || t.autoOf) return;
            if (t.type !== 'IN' && t.type !== 'OUT') return;
            if (t.source !== branch && t.dest !== branch) return;
            if (!t.createdAt || bangkokDate(Date.parse(t.createdAt)) !== today) return;
            const k = `${t.docNo}|${t.date}|${t.source}|${t.dest}`;
            if (!g.has(k)) g.set(k, []);
            g.get(k)!.push(t);
        });
        return [...g.values()].sort((a, b) => b[0].id - a[0].id).slice(0, 8);
    }, [transactions, branch, today]);

    const cancelDoc = async (rows: Transaction[]) => {
        const reason = await askCancelReason(rows[0].docNo);
        if (!reason) return;
        try {
            await deleteTransaction(rows[0].id, reason);
            Swal.fire({ icon: 'success', title: 'ยกเลิกแล้ว', text: 'ยอดถูกคืนตามเดิม', timer: 1600, showConfirmButton: false });
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'ยกเลิกไม่สำเร็จ', text: e?.message || '' });
        }
    };

    const isAdmin = currentUser?.role === 'ADMIN';
    const cards: { j: MovementJob; title: string; sub?: string; icon: React.ElementType; tone: string; stats?: { l: string; v: number; c?: string }[] }[] = [
        { j: 'receive', title: 'รับของเข้า', icon: ArrowDownToLine, tone: 'pm-ic-blue', stats: [{ l: 'รอรับ', v: pendingIn, c: pendingIn ? 'var(--pm-warn)' : undefined }] },
        { j: 'send', title: 'ส่งไปสาขาอื่น', icon: Send, tone: 'pm-ic-blue', stats: [{ l: 'รอปลายทางรับ', v: outStats.count }, { l: 'ค้าง > 24 ชม.', v: outStats.late, c: outStats.late ? 'var(--pm-bad)' : undefined }] },
        { j: 'partnerIn', title: 'รับจากคู่ค้า', sub: 'ซีโน่ · Loscam · ล่ำสูง · HI-Q ตามสิทธิ์สาขา', icon: PackagePlus, tone: 'pm-ic-gold' },
        { j: 'partnerOut', title: 'คืนคู่ค้า', sub: 'แสดงเฉพาะคู่ค้า / จุดคืนที่กติกาอนุญาต', icon: Undo2, tone: 'pm-ic-gold' },
        { j: 'requests', title: 'ใบขอพาเลท', sub: 'ขอให้ส่ง / ขอให้มาเก็บ', icon: Hand, tone: 'pm-ic-ok' },
    ];

    const sendMode: Record<string, SendMode> = { send: 'branch', partnerIn: 'partnerIn', partnerOut: 'partnerOut' };
    // งานย่อยที่มีหน้าซ้อน (รับของ : อยู่ในใบ) จัดการปุ่มกลับเองก่อน
    const backRef = useRef<(() => boolean) | null>(null);
    const back = () => { if (backRef.current && backRef.current()) return; if (job === 'hub') onHome?.(); else setJob('hub'); };

    return (
        <div className="pm-page max-w-[1100px] mx-auto">
            {/* หัวหน้ามือถือ : ปุ่มกลับ + ชื่องาน (แบบ M2–M4) */}
            <div className="pm-mhead md:hidden" style={{ margin: '-16px -16px 14px', padding: '12px 16px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button type="button" className="pm-back" onClick={back}><ChevronLeft size={18} /> {job === 'hub' || job === 'send' ? 'หน้าแรก' : 'กลับ'}</button>
                    <h2 style={{ fontSize: 20, fontWeight: 600 }}>{title}</h2>
                </div>
            </div>
            {/* จอใหญ่ : ชื่องานอยู่ที่แถบบน · เปลี่ยนงานจากเมนูซ้าย (แบบ W2) */}

            {job === 'hub' && (
                <div className="space-y-3">
                    <ActorChip />
                    <DiffReviewPanel selectedBranch={selectedBranch} />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {cards.map(c => (
                            <button key={c.j} type="button" className="pm-card pm-task" onClick={() => setJob(c.j)}>
                                <div className={`pm-ic ${c.tone}`}><c.icon size={28} /></div>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <h3>{c.title}</h3>
                                    {c.stats ? (
                                        <div className="pm-stats">
                                            {c.stats.map(s => <div key={s.l}>{s.l}<b className="pm-num" style={s.c ? { color: s.c } : undefined}>{s.v}</b></div>)}
                                        </div>
                                    ) : <div className="pm-sub" style={{ fontSize: 13 }}>{c.sub}</div>}
                                </div>
                                <ChevronRight size={20} color="var(--pm-blue)" />
                            </button>
                        ))}
                        {openDiff > 0 && (
                            <div className="pm-card pm-task" style={{ cursor: 'default' }}>
                                <div className="pm-ic pm-ic-warn"><CircleAlert size={28} /></div>
                                <div><h3>รอตรวจสอบ</h3><div className="pm-sub" style={{ fontSize: 13 }}>{openDiff} รายการ · {isAdmin ? 'ปิดเรื่องได้ที่กล่องด้านบน' : 'Admin เป็นผู้ปิดเรื่อง'}</div></div>
                            </div>
                        )}
                    </div>

                    {todayDocs.length > 0 && (
                        <div className="pm-card">
                            <div className="pm-h" style={{ padding: '14px 14px 4px' }}>เอกสารของสาขาวันนี้</div>
                            {todayDocs.map(rows => {
                                const t = rows[0];
                                const pending = rows.some(r => r.status === 'PENDING');
                                const canCancel = !!currentUser && !cancelPermissionError(rows, { username: currentUser.username, name: currentUser.name, role: currentUser.role }, Date.now());
                                return (
                                    <div key={`${t.docNo}|${t.date}|${t.source}`} className="pm-line" style={{ alignItems: 'flex-start' }}>
                                        <div style={{ minWidth: 0, flex: 1 }}>
                                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                                <b>{t.docNo}</b>
                                                <span className={`pm-pill ${pending ? 'pm-p-warn' : 'pm-p-ok'}`}>{pending ? 'รอปลายทางรับ' : 'เสร็จแล้ว'}</span>
                                            </div>
                                            <div className="pm-sub" style={{ fontSize: 13 }}>{placeShort(t.source)} → {placeShort(t.dest)} · {thaiDateTime(t.createdAt || t.date)}{t.createdByName ? ` · ${t.createdByName}` : ''}</div>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', fontSize: 13, marginTop: 2 }}>
                                                {rows.map(r => <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i className="pm-dot" style={{ background: PALLET_DOT[r.palletId], width: 10, height: 10, borderRadius: 3 }} />{PALLET_SHORT[r.palletId]} <b>{r.qty}</b></span>)}
                                            </div>
                                        </div>
                                        {canCancel && <button type="button" className="pm-btn pm-btn-danger" style={{ minHeight: 40, padding: '6px 12px', fontSize: 14 }} onClick={() => cancelDoc(rows)}><XCircle size={16} /> ยกเลิก</button>}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {job === 'receive' && <ReceiveJob branch={branch} onScan={() => onScan?.()} onDone={() => setJob('hub')} onHome={onHome} setTitle={setTitle} backRef={backRef} />}
            {(job === 'send' || job === 'partnerIn' || job === 'partnerOut') && (
                <SendJob key={`${job}-${branch}`} branch={branch} mode={sendMode[job]} onDone={() => (onHome ? onHome() : setJob('hub'))} />
            )}
            {job === 'requests' && <PalletRequestTab selectedBranch={selectedBranch} currentUser={currentUser} />}
        </div>
    );
};

export default MovementTab;
