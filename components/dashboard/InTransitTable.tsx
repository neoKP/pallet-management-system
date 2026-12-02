import React, { useMemo, useState } from 'react';
import { Truck, MapPin, Clock, Package, ArrowRight, ChevronDown, ChevronUp, AlertCircle, Check } from 'lucide-react';
import { Transaction, BranchId, PalletId } from '../../types';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import { BRANCHES, PALLET_TYPES, EXTERNAL_PARTNERS } from '../../constants';

interface InTransitTableProps {
    transactions: Transaction[];
    selectedBranch: BranchId | 'ALL';
    onConfirmReceive?: (txId: number) => void;
}

interface GroupedInTransit {
    docNo: string;
    source: string;
    sourceName: string;
    dest: string;
    destName: string;
    date: string;
    carRegistration?: string;
    driverName?: string;
    items: { palletId: string; palletName: string; qty: number }[];
    totalQty: number;
    transactions: Transaction[];
}

const InTransitTable: React.FC<InTransitTableProps> = ({ transactions, selectedBranch, onConfirmReceive }) => {
    const [expandedDocNo, setExpandedDocNo] = useState<string | null>(null);

    const allEntities = [...BRANCHES, ...EXTERNAL_PARTNERS];

    // Get valid branch IDs (internal branches only, not external partners)
    const internalBranchIds = BRANCHES.map(b => b.id);

    // Filter and group pending transactions
    const inTransitGroups = useMemo(() => {
        // Filter PENDING transactions that are INTERNAL TRANSFERS (Branch to Branch only)
        // Exclude transactions to/from External Partners
        let pendingTxs = transactions.filter(t => {
            if (t.status !== 'PENDING') return false;

            // Both source AND dest must be internal branches
            const isSourceBranch = internalBranchIds.includes(t.source as BranchId);
            const isDestBranch = internalBranchIds.includes(t.dest as BranchId);

            return isSourceBranch && isDestBranch;
        });

        // If a specific branch is selected, filter for transactions going TO or FROM that branch
        if (selectedBranch !== 'ALL') {
            pendingTxs = pendingTxs.filter(t => t.dest === selectedBranch || t.source === selectedBranch);
        }

        // Group by docNo
        const groupsMap: Record<string, Transaction[]> = {};
        pendingTxs.forEach(tx => {
            const key = tx.docNo || `single-${tx.id}`;
            if (!groupsMap[key]) {
                groupsMap[key] = [];
            }
            groupsMap[key].push(tx);
        });

        // Transform to grouped format
        const groups: GroupedInTransit[] = Object.entries(groupsMap).map(([docNo, txs]) => {
            const mainTx = txs[0];
            const sourceName = allEntities.find(e => e.id === mainTx.source)?.name || mainTx.source;
            const destName = allEntities.find(e => e.id === mainTx.dest)?.name || mainTx.dest;

            const items = txs.map(tx => ({
                palletId: tx.palletId,
                palletName: PALLET_TYPES.find(p => p.id === tx.palletId)?.name || tx.palletId,
                qty: tx.qty
            }));

            const totalQty = txs.reduce((sum, tx) => sum + tx.qty, 0);

            return {
                docNo,
                source: mainTx.source,
                sourceName,
                dest: mainTx.dest,
                destName,
                date: mainTx.date,
                carRegistration: mainTx.carRegistration,
                driverName: mainTx.driverName,
                items,
                totalQty,
                transactions: txs
            };
        });

        // Sort by date (most recent first)
        return groups.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [transactions, selectedBranch, allEntities]);

    const totalInTransit = inTransitGroups.reduce((sum, g) => sum + g.totalQty, 0);

    const formatDate = (dateStr: string) => {
        const date = new Date(dateStr);
        return {
            date: date.toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' }),
            time: date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
        };
    };

    const getTimeSince = (dateStr: string) => {
        const now = new Date();
        const then = new Date(dateStr);
        const diffMs = now.getTime() - then.getTime();
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
        const diffDays = Math.floor(diffHours / 24);

        if (diffDays > 0) return `${diffDays} วัน`;
        if (diffHours > 0) return `${diffHours} ชม.`;
        return 'เพิ่งส่ง';
    };

    const toggleExpand = (docNo: string) => {
        setExpandedDocNo(prev => prev === docNo ? null : docNo);
    };

    if (inTransitGroups.length === 0) {
        return (
            <div className="pm-card" style={{ padding: 20 }}>
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl grid place-items-center" style={{ background: 'var(--pm-ok-soft)', color: 'var(--pm-ok)' }}>
                        <Check className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="pm-h">ไม่มีพาเลทระหว่างทาง</h3>
                        <p className="pm-sub" style={{ fontSize: 13 }}>ใบโอนทั้งหมดปลายทางกดรับแล้ว</p>
                    </div>
                </div>
            </div>
        );
    }

    const PalletChips: React.FC<{ g: GroupedInTransit }> = ({ g }) => (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
            {g.items.map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5">
                    <i className="pm-dot" style={{ background: PALLET_DOT[item.palletId as PalletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                    {PALLET_SHORT[item.palletId as PalletId] || item.palletName} <b className="pm-num">{item.qty}</b>
                </span>
            ))}
        </div>
    );

    return (
        <div className="pm-card overflow-hidden animate-in fade-in">
            {/* หัวการ์ด */}
            <div className="flex items-center gap-3 flex-wrap" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--pm-warn-soft)', color: 'var(--pm-warn)' }}>
                    <Truck size={22} />
                </div>
                <div className="min-w-0">
                    <h3 className="pm-h flex items-center gap-2">ระหว่างทาง <span className="pm-pill pm-p-warn">{inTransitGroups.length} ใบ</span></h3>
                    <p className="pm-sub" style={{ fontSize: 13 }}>ใบโอนระหว่างสาขาที่ปลายทางยังไม่กดรับ</p>
                </div>
                <div className="ml-auto flex items-baseline gap-1.5 rounded-xl px-3 py-1.5" style={{ background: 'var(--pm-warn-soft)' }}>
                    <span className="pm-num" style={{ fontSize: 22, fontWeight: 700, color: 'var(--pm-warn)' }}>{totalInTransit.toLocaleString()}</span>
                    <span className="pm-sub" style={{ fontSize: 13 }}>ตัว</span>
                </div>
            </div>

            {/* มือถือ : การ์ดรายใบ */}
            <div className="md:hidden">
                {inTransitGroups.map(group => {
                    const { date, time } = formatDate(group.date);
                    const isLongWait = new Date().getTime() - new Date(group.date).getTime() > 24 * 60 * 60 * 1000;
                    return (
                        <div key={group.docNo} className="pm-line" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4, background: isLongWait ? 'var(--pm-bad-soft)' : undefined }}>
                            <div className="flex items-center gap-2 w-full">
                                <b className="text-[15px]">{group.docNo}</b>
                                <span className={`ml-auto pm-pill ${isLongWait ? 'pm-p-bad' : 'pm-p-warn'}`}>{isLongWait ? `ค้าง ${getTimeSince(group.date)}` : getTimeSince(group.date)}</span>
                            </div>
                            <div className="pm-sub" style={{ fontSize: 13 }}>{group.sourceName} → {group.destName}</div>
                            <div className="pm-sub" style={{ fontSize: 12 }}>{date} {time} น.{group.carRegistration ? ` · ${group.carRegistration}` : ''}{group.driverName ? ` · ${group.driverName}` : ''}</div>
                            <PalletChips g={group} />
                        </div>
                    );
                })}
            </div>

            {/* จอใหญ่ : ตาราง */}
            <div className="hidden md:block overflow-x-auto">
                <table className="pm-table">
                    <thead>
                        <tr>
                            <th>เลขเอกสาร</th>
                            <th>ต้นทาง → ปลายทาง</th>
                            <th>รถ / คนขับ</th>
                            <th style={{ textAlign: 'center' }}>จำนวน</th>
                            <th style={{ textAlign: 'center' }}>ระยะเวลา</th>
                            <th style={{ textAlign: 'center' }}>รายการ</th>
                        </tr>
                    </thead>
                    <tbody>
                        {inTransitGroups.map((group) => {
                            const isExpanded = expandedDocNo === group.docNo;
                            const { date, time } = formatDate(group.date);
                            const timeSince = getTimeSince(group.date);
                            const isLongWait = new Date().getTime() - new Date(group.date).getTime() > 24 * 60 * 60 * 1000; // > 1 day

                            return (
                                <React.Fragment key={group.docNo}>
                                    <tr style={isLongWait ? { background: '#FFF8F7' } : undefined}>
                                        <td>
                                            <b>{group.docNo}</b>
                                            <div className="pm-sub">{date} {time} น.</div>
                                        </td>
                                        <td>
                                            <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" style={{ color: 'var(--pm-ok)' }} />{group.sourceName}</span>
                                            <div className="inline-flex items-center gap-1.5" style={{ color: 'var(--pm-warn)' }}><ArrowRight className="w-3.5 h-3.5" />{group.destName}</div>
                                        </td>
                                        <td>
                                            {group.carRegistration && <b>{group.carRegistration}</b>}
                                            {group.driverName && <div className="pm-sub">{group.driverName}</div>}
                                            {!group.carRegistration && !group.driverName && <span className="pm-sub">-</span>}
                                        </td>
                                        <td style={{ textAlign: 'center' }}>
                                            <span className="pm-pill pm-p-warn"><Package className="w-4 h-4" /> <b className="pm-num">{group.totalQty}</b></span>
                                        </td>
                                        <td style={{ textAlign: 'center' }}>
                                            <span className={`pm-pill ${isLongWait ? 'pm-p-bad' : 'pm-p-blue'}`}>
                                                {isLongWait && <AlertCircle className="w-3.5 h-3.5" />}
                                                <Clock className="w-3.5 h-3.5" />
                                                {timeSince}
                                            </span>
                                        </td>
                                        <td style={{ textAlign: 'center' }}>
                                            <button
                                                onClick={() => toggleExpand(group.docNo)}
                                                className="pm-btn pm-btn-ghost"
                                                style={{ minHeight: 36, padding: '4px 12px', fontSize: 13 }}
                                            >
                                                {isExpanded ? <><ChevronUp className="w-4 h-4" /> ซ่อน</> : <><ChevronDown className="w-4 h-4" /> ดู ({group.items.length})</>}
                                            </button>
                                        </td>
                                    </tr>

                                    {/* รายละเอียดพาเลท */}
                                    {isExpanded && (
                                        <tr style={{ background: '#F8FAFE' }}>
                                            <td colSpan={6}>
                                                <PalletChips g={group} />
                                            </td>
                                        </tr>
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* คำอธิบายสี */}
            <div className="flex items-center gap-4 flex-wrap pm-sub" style={{ padding: '10px 16px', borderTop: '1px solid var(--pm-line)', fontSize: 12 }}>
                <span className="inline-flex items-center gap-1.5"><i className="pm-dot" style={{ background: 'var(--pm-warn)', width: 10, height: 10, borderRadius: 99 }} /> กำลังขนส่ง</span>
                <span className="inline-flex items-center gap-1.5"><i className="pm-dot" style={{ background: 'var(--pm-bad)', width: 10, height: 10, borderRadius: 99 }} /> รอนานกว่า 24 ชม.</span>
                <span className="ml-auto">อัปเดต {new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</span>
            </div>
        </div>
    );
};

export default InTransitTable;
