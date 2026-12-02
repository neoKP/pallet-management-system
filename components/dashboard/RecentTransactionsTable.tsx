import React from 'react';
import { History as HistoryIcon, Download, Clock, Printer, Trash2 } from 'lucide-react';
import { Transaction, BranchId, User, PalletId } from '../../types';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import { BRANCHES, VEHICLE_TYPES, PALLET_TYPES, EXTERNAL_PARTNERS } from '../../constants';

interface RecentTransactionsTableProps {
    displayTransactions: Transaction[];
    selectedBranch: BranchId | 'ALL';
    currentUser: User | null;
    onViewTimeline: (tx: Transaction) => void;
    onPrintDoc: (tx: Transaction) => void;
    onDelete: (txId: number) => void;
    onExport: () => void;
    onOpenAdjModal: () => void;
}

const RecentTransactionsTable: React.FC<RecentTransactionsTableProps> = ({
    displayTransactions,
    selectedBranch,
    currentUser,
    onViewTimeline,
    onPrintDoc,
    onDelete,
    onExport,
    onOpenAdjModal
}) => {
    // --- Grouping Logic ---
    const groupedTransactions = React.useMemo(() => {
        const groups: Record<string, Transaction[]> = {};
        const orderedKeys: string[] = [];

        displayTransactions.forEach(tx => {
            const key = tx.docNo || `single-${tx.id}`;
            if (!groups[key]) {
                groups[key] = [];
                orderedKeys.push(key);
            }
            groups[key].push(tx);
        });

        return orderedKeys.map(key => groups[key]);
    }, [displayTransactions]);

    const calculateGroupTotals = (txs: Transaction[]) => {
        let totalIn = 0;
        let totalOut = 0;
        let hasIn = false;
        let hasOut = false;

        txs.forEach(tx => {
            const isAdjustment = tx.type === 'ADJUST';
            let qIn: any = '-';
            let qOut: any = '-';

            if (isAdjustment) {
                const isSourceSystem = ['ADJUSTMENT', 'SYSTEM_ADJUST', 'SYSTEM'].includes(tx.source);
                if (isSourceSystem) {
                    qIn = tx.qty;
                } else {
                    qOut = tx.qty;
                }
            } else if (selectedBranch !== 'ALL') {
                if (tx.dest === selectedBranch) qIn = tx.qty;
                if (tx.source === selectedBranch) qOut = tx.qty;
            } else {
                const isInternal = BRANCHES.some(b => b.id === tx.source) && BRANCHES.some(b => b.id === tx.dest);
                if (isInternal) {
                    qIn = tx.qty;
                    qOut = tx.qty;
                } else {
                    qIn = (tx.type === 'IN') ? tx.qty : '-';
                    qOut = (tx.type === 'OUT') ? tx.qty : '-';
                }
            }

            if (typeof qIn === 'number') {
                totalIn += qIn;
                hasIn = true;
            }
            if (typeof qOut === 'number') {
                totalOut += qOut;
                hasOut = true;
            }
        });

        return {
            qtyIn: hasIn ? totalIn : '-',
            qtyOut: hasOut ? totalOut : '-'
        };
    };

    // --- Search & Filter Logic ---
    const [searchTerm, setSearchTerm] = React.useState('');
    const [currentPage, setCurrentPage] = React.useState(1);
    const itemsPerPage = 20;

    const filteredTransactions = React.useMemo(() => {
        if (!searchTerm.trim()) return groupedTransactions;

        const lowerTerm = searchTerm.toLowerCase();
        return groupedTransactions.filter(group => {
            const mainTx = group[0];
            const sourceName = [...BRANCHES, ...EXTERNAL_PARTNERS].find(b => b.id === mainTx.source)?.name || mainTx.source;
            const destName = [...BRANCHES, ...EXTERNAL_PARTNERS].find(b => b.id === mainTx.dest)?.name || mainTx.dest;

            return (
                mainTx.docNo?.toLowerCase().includes(lowerTerm) ||
                mainTx.referenceDocNo?.toLowerCase().includes(lowerTerm) ||
                mainTx.carRegistration?.toLowerCase().includes(lowerTerm) ||
                mainTx.driverName?.toLowerCase().includes(lowerTerm) ||
                sourceName.toLowerCase().includes(lowerTerm) ||
                destName.toLowerCase().includes(lowerTerm)
            );
        });
    }, [groupedTransactions, searchTerm]);

    const totalPages = Math.ceil(filteredTransactions.length / itemsPerPage);
    const paginatedTransactions = filteredTransactions.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(e.target.value);
        setCurrentPage(1); // Reset to first page on search
    };

    const handlePrevPage = () => {
        if (currentPage > 1) setCurrentPage(p => p - 1);
    };

    const handleNextPage = () => {
        if (currentPage < totalPages) setCurrentPage(p => p + 1);
    };

    // ป้ายประเภทเป็นภาษาไทย (ข้อมูลเดิม แสดงผลเท่านั้น)
    const TYPE_TH: Record<string, string> = { IN: 'รับเข้า', OUT: 'จ่ายออก', ADJUST: 'ปรับยอด', MAINTENANCE: 'ซ่อม', SCRAP_SALE: 'ขายซาก', SCRAP_DISCARD: 'ทิ้งซาก' };
    const placeName = (id: string) => [...BRANCHES, ...EXTERNAL_PARTNERS].find(b => b.id === id)?.name || id;
    const palletName = (id?: string) => (id && PALLET_SHORT[id as PalletId]) || PALLET_TYPES.find(p => p.id === id)?.name || id || '';
    const typeBadge = (mainTx: Transaction, isCancelled: boolean) => {
        if (isCancelled) return <span className="pm-pill pm-p-bad">ยกเลิก</span>;
        const inbound = (selectedBranch !== 'ALL' && mainTx.dest === selectedBranch) || mainTx.type === 'IN';
        const outbound = (selectedBranch !== 'ALL' && mainTx.source === selectedBranch) || mainTx.type === 'OUT';
        const label = selectedBranch === 'ALL' ? (TYPE_TH[mainTx.type] || mainTx.type) : (mainTx.dest === selectedBranch ? 'รับเข้า' : 'จ่ายออก');
        const cls = inbound ? 'pm-p-ok' : outbound ? 'pm-p-warn' : mainTx.type === 'ADJUST' ? 'pm-p-blue' : 'pm-p-blue';
        return <span className={`pm-pill ${cls}`}>{label}</span>;
    };
    const txDate = (mainTx: Transaction) => ((mainTx.date && mainTx.date.includes('T')) ? new Date(mainTx.date) : new Date(mainTx.id));
    const iconBtn = 'w-11 h-11 md:w-9 md:h-9 rounded-xl grid place-items-center border transition-colors';

    return (
        <div className="pm-card flex flex-col overflow-hidden md:h-[800px]">
            <div className="flex flex-col md:flex-row md:items-center gap-3" style={{ padding: '14px 16px', borderBottom: '1px solid var(--pm-line)' }}>
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)' }}>
                        <HistoryIcon size={22} />
                    </div>
                    <div>
                        <h2 className="pm-h leading-tight">ประวัติเอกสาร</h2>
                        <span className="pm-sub" style={{ fontSize: 13 }}>ทั้งหมด {filteredTransactions.length.toLocaleString()} ใบ</span>
                    </div>
                </div>

                <div className="flex items-center gap-2 w-full md:w-auto md:ml-auto">
                    {/* ค้นหา */}
                    <div className="relative flex-1 md:w-72">
                        <input
                            type="text"
                            placeholder="ค้นเลขเอกสาร / ทะเบียน / สาขา"
                            value={searchTerm}
                            onChange={handleSearchChange}
                            className="w-full h-11 pl-10 pr-3 rounded-xl text-[15px] outline-none transition-all"
                            style={{ border: '1.5px solid var(--pm-line)', background: '#fff' }}
                        />
                        <div className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pm-muted)' }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        </div>
                    </div>

                    {currentUser?.role === 'ADMIN' && (
                        <button onClick={onOpenAdjModal} className="pm-btn pm-btn-ghost shrink-0" style={{ minHeight: 44, padding: '8px 12px', fontSize: 14 }}>
                            ปรับยอด
                        </button>
                    )}
                    <button onClick={onExport} className="pm-btn pm-btn-ghost shrink-0" style={{ minHeight: 44, padding: '8px 12px', fontSize: 14, color: 'var(--pm-ok)' }}>
                        <Download size={16} /> Excel
                    </button>
                </div>
            </div>

            {/* จอใหญ่ : ตาราง */}
            <div className="hidden md:block overflow-auto flex-1 relative">
                <table className="pm-table">
                    <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                        <tr>
                            <th className="whitespace-nowrap">วันที่ / เวลา</th>
                            <th className="whitespace-nowrap">เลขที่เอกสาร</th>
                            <th className="whitespace-nowrap">ประเภท</th>
                            <th className="whitespace-nowrap">เลขอ้างอิง / ECD</th>
                            <th className="whitespace-nowrap">รถ</th>
                            <th style={{ minWidth: 280 }}>รายการ</th>
                            <th className="whitespace-nowrap" style={{ textAlign: 'center' }}>รับ</th>
                            <th className="whitespace-nowrap" style={{ textAlign: 'center' }}>จ่าย</th>
                        </tr>
                    </thead>
                    <tbody>
                        {paginatedTransactions.length === 0 ? (
                            <tr>
                                <td colSpan={8} style={{ padding: 48, textAlign: 'center' }}>
                                    <div className="flex flex-col items-center gap-2" style={{ color: 'var(--pm-muted)' }}>
                                        <HistoryIcon size={40} strokeWidth={1.5} />
                                        <p>ไม่พบเอกสาร</p>
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            paginatedTransactions.map((txs) => {
                                const mainTx = txs[0];
                                const isCancelled = mainTx.status === 'CANCELLED';
                                const { qtyIn, qtyOut } = calculateGroupTotals(txs);
                                const dateObj = txDate(mainTx);
                                const strike = isCancelled ? { textDecoration: 'line-through', opacity: 0.55 } : undefined;

                                return (
                                    <tr key={mainTx.docNo || mainTx.id} style={isCancelled ? { background: '#FFF8F7' } : undefined}>
                                        <td className="whitespace-nowrap align-top" style={strike}>
                                            <div style={{ fontWeight: 600 }}>{dateObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                                            <div className="pm-sub">{dateObj.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</div>
                                        </td>

                                        <td className="whitespace-nowrap align-top">
                                            <b style={{ color: isCancelled ? 'var(--pm-muted)' : 'var(--pm-ink)', ...(strike || {}) }}>{mainTx.docNo}</b>
                                            <div className="flex items-center gap-1.5 mt-1.5">
                                                <button onClick={() => onViewTimeline(mainTx)} className={iconBtn} style={{ background: 'var(--pm-blue-soft)', color: 'var(--pm-blue)', borderColor: '#D5E3FF' }} title="ดูลำดับเหตุการณ์" aria-label="ดูลำดับเหตุการณ์">
                                                    <Clock size={15} />
                                                </button>
                                                <button onClick={() => onPrintDoc(mainTx)} className={iconBtn} style={{ background: '#fff', color: 'var(--pm-navy)', borderColor: 'var(--pm-line)' }} title="พิมพ์เอกสาร" aria-label="พิมพ์เอกสาร">
                                                    <Printer size={15} />
                                                </button>
                                                {currentUser?.role === 'ADMIN' && !isCancelled && (
                                                    <button onClick={() => onDelete(mainTx.id)} className={iconBtn} style={{ background: '#fff', color: 'var(--pm-bad)', borderColor: '#F6C9C4' }} title="ยกเลิกเอกสาร" aria-label="ยกเลิกเอกสาร">
                                                        <Trash2 size={15} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                        <td className="whitespace-nowrap align-top">{typeBadge(mainTx, isCancelled)}</td>
                                        <td className="align-top" style={strike}>{mainTx.referenceDocNo || '-'}</td>
                                        <td className="align-top" style={strike}>
                                            {mainTx.carRegistration && <div><b>{mainTx.carRegistration}</b> {(mainTx.vehicleType) ? `(${VEHICLE_TYPES.find(v => v.id === mainTx.vehicleType)?.name || mainTx.vehicleType})` : ''}</div>}
                                            {mainTx.driverName && <div>{mainTx.driverName}</div>}
                                            {mainTx.transportCompany && <div className="pm-sub">{mainTx.transportCompany}</div>}
                                            {!mainTx.carRegistration && !mainTx.driverName && !mainTx.transportCompany && <span className="pm-sub">-</span>}
                                        </td>
                                        <td className="align-top" style={strike}>
                                            <div className="flex flex-col gap-1.5">
                                                {txs.map((tx) => (
                                                    <div key={tx.id}>
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <i className="pm-dot" style={{ background: PALLET_DOT[tx.palletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                                                                {palletName(tx.palletId)} <b className="pm-num">{tx.qty}</b>
                                                            </span>
                                                            {(!!tx.originalPalletId || (tx.originalQty !== undefined && tx.originalQty !== tx.qty)) && (
                                                                <span className="pm-pill pm-p-warn" style={{ fontSize: 12 }} title={`เดิม: ${tx.originalQty ?? tx.qty} x ${palletName(tx.originalPalletId || tx.palletId)}`}>
                                                                    แก้ไข (เดิม {tx.originalQty ?? tx.qty} {palletName(tx.originalPalletId || tx.palletId)})
                                                                </span>
                                                            )}
                                                            {tx.note?.includes('[รายการแยก]') && <span className="pm-pill pm-p-blue" style={{ fontSize: 12 }}>รายการแยก</span>}
                                                        </div>
                                                        {tx.note && (
                                                            <div className="pm-sub" style={{ fontStyle: 'italic' }}>
                                                                {tx.note.replace('[แก้ไขการรับ] ', '').replace('[รายการแยก] ', '')}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                                <div className="pm-sub">{placeName(mainTx.source)} → {placeName(mainTx.dest)}</div>
                                            </div>
                                        </td>
                                        <td className="align-top pm-num" style={{ textAlign: 'center', fontWeight: 700, color: isCancelled ? 'var(--pm-muted)' : 'var(--pm-ok)', ...(strike || {}) }}>
                                            {qtyIn}
                                        </td>
                                        <td className="align-top pm-num" style={{ textAlign: 'center', fontWeight: 700, color: isCancelled ? 'var(--pm-muted)' : 'var(--pm-bad)', ...(strike || {}) }}>
                                            {qtyOut}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* มือถือ : การ์ดรายใบ */}
            <div className="md:hidden flex-1" style={{ padding: 12 }}>
                {paginatedTransactions.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-12" style={{ color: 'var(--pm-muted)' }}>
                        <HistoryIcon size={40} strokeWidth={1.5} />
                        <p>ไม่พบเอกสาร</p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {paginatedTransactions.map((txs) => {
                            const mainTx = txs[0];
                            const isCancelled = mainTx.status === 'CANCELLED';
                            const { qtyIn, qtyOut } = calculateGroupTotals(txs);
                            const dateObj = txDate(mainTx);

                            return (
                                <div key={mainTx.docNo || mainTx.id} className="rounded-2xl" style={{ padding: 14, border: `1px solid ${isCancelled ? '#F6C9C4' : '#EDF1F8'}`, background: isCancelled ? '#FFF8F7' : '#fff', opacity: isCancelled ? 0.75 : 1 }}>
                                    <div className="flex items-start gap-2">
                                        <div className="min-w-0 flex-1">
                                            <b className="text-[15px]" style={isCancelled ? { textDecoration: 'line-through', color: 'var(--pm-muted)' } : undefined}>{mainTx.docNo}</b>
                                            <div className="pm-sub" style={{ fontSize: 12 }}>
                                                {dateObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} {dateObj.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                                            </div>
                                        </div>
                                        {typeBadge(mainTx, isCancelled)}
                                    </div>

                                    <div className="pm-sub" style={{ fontSize: 13, marginTop: 6 }}>{placeName(mainTx.source)} → {placeName(mainTx.dest)}</div>

                                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[13px]">
                                        {txs.map((tx, idx) => {
                                            const isEdited = !!tx.originalPalletId || (tx.originalQty !== undefined && tx.originalQty !== tx.qty);
                                            const isSplit = tx.note?.includes('[รายการแยก]');
                                            return (
                                                <span key={idx} className="inline-flex items-center gap-1.5">
                                                    <i className="pm-dot" style={{ background: PALLET_DOT[tx.palletId] || '#667085', width: 10, height: 10, borderRadius: 3 }} />
                                                    {palletName(tx.palletId)} <b className="pm-num">{tx.qty}</b>
                                                    {isEdited && <span className="pm-pill pm-p-warn" style={{ fontSize: 11, padding: '1px 8px' }}>แก้ไขแล้ว</span>}
                                                    {isSplit && <span className="pm-pill pm-p-blue" style={{ fontSize: 11, padding: '1px 8px' }}>รายการแยก</span>}
                                                </span>
                                            );
                                        })}
                                    </div>

                                    <div className="flex items-center gap-2 mt-2 flex-wrap pm-sub" style={{ fontSize: 12 }}>
                                        {mainTx.referenceDocNo && <span>อ้างอิง {mainTx.referenceDocNo}</span>}
                                        {mainTx.carRegistration && <span>รถ {mainTx.carRegistration}</span>}
                                        {mainTx.driverName && <span>{mainTx.driverName}</span>}
                                        <span className="ml-auto flex gap-2">
                                            {qtyIn !== '-' && <b style={{ color: 'var(--pm-ok)' }}>รับ {qtyIn}</b>}
                                            {qtyOut !== '-' && <b style={{ color: 'var(--pm-bad)' }}>จ่าย {qtyOut}</b>}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2 mt-3">
                                        <button onClick={() => onViewTimeline(mainTx)} className="pm-btn pm-btn-ghost" style={{ minHeight: 44, padding: '6px 12px', fontSize: 14, flex: 1 }} aria-label="ดูลำดับเหตุการณ์">
                                            <Clock size={16} /> ลำดับเหตุการณ์
                                        </button>
                                        <button onClick={() => onPrintDoc(mainTx)} className="pm-btn pm-btn-ghost" style={{ minHeight: 44, padding: '6px 12px', fontSize: 14 }} aria-label="พิมพ์เอกสาร">
                                            <Printer size={16} /> พิมพ์
                                        </button>
                                        {currentUser?.role === 'ADMIN' && !isCancelled && (
                                            <button onClick={() => onDelete(mainTx.id)} className="pm-btn pm-btn-danger" style={{ minHeight: 44, padding: '6px 12px', fontSize: 14 }} aria-label="ยกเลิกเอกสาร">
                                                <Trash2 size={16} />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* แบ่งหน้า */}
            <div className="flex items-center justify-between gap-2 flex-wrap" style={{ padding: '12px 16px', borderTop: '1px solid var(--pm-line)', background: '#F8FAFE' }}>
                <div className="pm-sub" style={{ fontSize: 13 }}>
                    แสดง {filteredTransactions.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}–{Math.min(currentPage * itemsPerPage, filteredTransactions.length)} จาก {filteredTransactions.length.toLocaleString()} ใบ
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={handlePrevPage} disabled={currentPage === 1} className="pm-btn pm-btn-ghost" style={{ minHeight: 44, padding: '6px 14px', fontSize: 14 }}>
                        ก่อนหน้า
                    </button>
                    <span className="pm-num" style={{ fontWeight: 600, fontSize: 14 }}>{currentPage} / {totalPages || 1}</span>
                    <button onClick={handleNextPage} disabled={currentPage === totalPages || totalPages === 0} className="pm-btn pm-btn-ghost" style={{ minHeight: 44, padding: '6px 14px', fontSize: 14 }}>
                        ถัดไป
                    </button>
                </div>
            </div>
        </div>
    );
};

export default RecentTransactionsTable;
