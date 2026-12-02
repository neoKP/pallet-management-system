import React, { useMemo, useCallback, lazy, Suspense } from 'react';
import {
    AlertCircle,
    Package,
    Flame,
    Box,
    Layers,
    ShieldCheck,
    Recycle,
    FileSpreadsheet,
    FileText
} from 'lucide-react';
import { Stock, BranchId, Transaction, User, PalletId } from '../../types';
import StatsCard from './StatsCard';
import StockVisualizer from './StockVisualizer';
import { BRANCHES, EXTERNAL_PARTNERS, PALLET_TYPES } from '../../constants';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import { getAgingRentalAnalysis } from '../../services/analyticsService';
import { useStock } from '../../contexts/StockContext';
import { NeoAIBriefing } from './NeoAIBriefing';
import ExportDropdown, { createStockExportOptions } from '../common/ExportDropdown';
import StockThresholdChart from './StockThresholdChart';
import { exportStockToExcel, exportStockToPDF } from '../../utils/exportUtils';
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer
} from 'recharts';
import { format, subDays, isSameDay } from 'date-fns';
import { th } from 'date-fns/locale';

interface DashboardProps {
    stock: Stock;
    selectedBranch: BranchId | 'ALL';
    transactions: Transaction[];
    addTransaction: (transaction: Partial<Transaction>) => void;
    currentUser: User | null;
    showStockOverview?: boolean;
}

const DashboardTrendChart = React.memo(({ transactions, selectedBranch }: { transactions: Transaction[], selectedBranch: string }) => {
    const data = useMemo(() => {
        const days = Array.from({ length: 14 }, (_, i) => subDays(new Date(), 13 - i));

        return days.map(date => {
            const dayTxs = transactions.filter(t =>
                isSameDay(new Date(t.date), date) &&
                (selectedBranch === 'ALL' || t.source === selectedBranch || t.dest === selectedBranch)
            );

            return {
                date: format(date, 'd MMM', { locale: th }),
                in: dayTxs.filter(t => t.type === 'IN').reduce((sum, t) => sum + t.qty, 0),
                out: dayTxs.filter(t => t.type === 'OUT').reduce((sum, t) => sum + t.qty, 0),
            };
        });
    }, [transactions, selectedBranch]);

    return (
        <div className="pm-card" style={{ padding: 16 }}>
            <div className="flex flex-wrap items-center gap-3 mb-3">
                <div className="pm-ic-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center' }}>
                    <Package size={20} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 className="pm-h">การเคลื่อนย้าย 14 วันล่าสุด</h3>
                    <p className="pm-sub" style={{ fontSize: 13 }}>จำนวนพาเลทรับเข้า / จ่ายออก ต่อวัน</p>
                </div>
                <div className="flex gap-3 pm-sub basis-full md:basis-auto" style={{ fontSize: 13 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i className="pm-dot" style={{ background: '#12A150' }} />รับเข้า</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i className="pm-dot" style={{ background: '#0A4FE0' }} />จ่ายออก</span>
                </div>
            </div>
            <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <AreaChart data={data} accessibilityLayer>
                        <defs>
                            <linearGradient id="colorIn" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#12A150" stopOpacity={0.12} />
                                <stop offset="95%" stopColor="#12A150" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorOut" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#0A4FE0" stopOpacity={0.12} />
                                <stop offset="95%" stopColor="#0A4FE0" stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#EEF2F8" />
                        <XAxis
                            dataKey="date"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: '#5B6785', fontSize: 12 }}
                        />
                        <YAxis
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: '#5B6785', fontSize: 12 }}
                        />
                        <Tooltip
                            contentStyle={{
                                borderRadius: 12,
                                border: '1px solid #E3E9F4',
                                boxShadow: '0 6px 16px rgb(11 31 94 / 0.08)',
                                fontSize: 13,
                                fontWeight: 500
                            }}
                        />
                        <Area
                            type="monotone"
                            dataKey="in"
                            stroke="#12A150"
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill="url(#colorIn)"
                            name="รับเข้า"
                        />
                        <Area
                            type="monotone"
                            dataKey="out"
                            stroke="#0A4FE0"
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill="url(#colorOut)"
                            name="จ่ายออก"
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
});

const Dashboard: React.FC<DashboardProps> = ({ stock, selectedBranch, transactions, currentUser, showStockOverview = true }) => {
    const { thresholds } = useStock();
    const agingAnalysis = useMemo(() => getAgingRentalAnalysis(transactions), [transactions]);

    // (ลบแล้ว — แผนพัฒนา P0-3 · 2 ธ.ค. 69) เดิมมีโค้ดทดสอบสร้างคำสั่ง window.fixStock(...) ทุกครั้งที่เปิดแดชบอร์ด
    // ใครพิมพ์ใน console ก็เขียนยอดสต็อกลงฐานตรง ๆ ได้ ไม่เกิดรายการ ไม่รู้ผู้แก้ — เป็นอีกทางที่ทำให้ยอดเพี้ยนจากประวัติ
    // การแก้ยอดทุกแบบต้องผ่านใบปรับยอดที่อ้างเลขใบตรวจนับเท่านั้น

    const stockOverview = useMemo(() => {
        const confirmed: Record<string, number> = {};
        const pending: Record<string, number> = {};

        const activeBranchIds = BRANCHES.map(b => b.id);

        if (selectedBranch === 'ALL') {
            const allowedBranchIds = ['hub_nw', 'sai3', 'kpp', 'cm', 'plk', 'maintenance_stock', 'scrap_stock', 'ekp', 'ms', 'cri'];
            activeBranchIds.forEach(branchId => {
                if (allowedBranchIds.includes(branchId)) {
                    const branchStock = stock[branchId];
                    if (branchStock) {
                        Object.entries(branchStock).forEach(([pid, qty]) => {
                            confirmed[pid] = (confirmed[pid] || 0) + (qty as number);
                        });
                    }
                }
            });

            transactions.forEach(t => {
                if (t.status === 'PENDING' && allowedBranchIds.includes(t.dest)) {
                    pending[t.palletId] = (pending[t.palletId] || 0) + (t.qty as number);
                }
            });
        } else {
            const branchStock = stock[selectedBranch as BranchId] || {};
            Object.entries(branchStock).forEach(([pid, qty]) => {
                confirmed[pid] = qty as number;
            });

            transactions.forEach(t => {
                if (t.dest === selectedBranch && t.status === 'PENDING') {
                    pending[t.palletId] = (pending[t.palletId] || 0) + (t.qty as number);
                }
            });
        }

        return { confirmed, pending };
    }, [stock, selectedBranch, transactions]);

    const stats = useMemo(() => {
        const getVal = (pid: string) => ({
            confirmed: stockOverview.confirmed[pid] || 0,
            pending: stockOverview.pending[pid] || 0,
            total: (stockOverview.confirmed[pid] || 0) + (stockOverview.pending[pid] || 0)
        });

        const result: any = {};
        let fleetTotal = 0;
        let fleetPending = 0;

        PALLET_TYPES.forEach(pt => {
            const v = getVal(pt.id);
            result[pt.id] = v;
            fleetTotal += v.total;
            fleetPending += v.pending;
        });

        return {
            ...result,
            totalStock: fleetTotal,
            totalPending: fleetPending,
        };
    }, [stockOverview]);

    const alerts = useMemo(() => {
        const activeAlerts: any[] = [];
        if (!thresholds) return activeAlerts;

        const branchThresholds = thresholds[selectedBranch === 'ALL' ? 'ALL' : selectedBranch];
        if (!branchThresholds) return activeAlerts;

        Object.entries(branchThresholds).forEach(([pId, limits]: [string, any]) => {
            const currentStats = stats[pId as keyof typeof stats] as any;
            const currentQty = currentStats?.total || 0;
            const palletInfo = PALLET_TYPES.find(p => p.id === pId);

            if (limits.max > 0 && currentQty > limits.max) {
                activeAlerts.push({
                    type: 'MAX',
                    palletName: palletInfo?.name || pId,
                    qty: currentQty,
                    limit: limits.max,
                    color: 'text-red-600',
                    bgColor: 'bg-red-50',
                    borderColor: 'border-red-200'
                });
            } else if (limits.min > 0 && currentQty < limits.min) {
                activeAlerts.push({
                    type: 'MIN',
                    palletName: palletInfo?.name || pId,
                    qty: currentQty,
                    limit: limits.min,
                    color: 'text-amber-600',
                    bgColor: 'bg-amber-50',
                    borderColor: 'border-amber-200'
                });
            }
        });

        return activeAlerts;
    }, [thresholds, selectedBranch, stats]);

    // Export handlers using useCallback for stable references (vercel-react-best-practices: rerender-functional-setstate)
    const handleExportExcel = useCallback(async () => {
        await exportStockToExcel(stock, transactions, selectedBranch);
    }, [stock, transactions, selectedBranch]);

    const handleExportPDF = useCallback(() => {
        exportStockToPDF(stock, selectedBranch);
    }, [stock, selectedBranch]);

    // Memoized export options (vercel-react-best-practices: rerender-memo)
    const exportOptions = useMemo(() => createStockExportOptions(
        handleExportExcel,
        handleExportPDF
    ), [handleExportExcel, handleExportPDF]);

    // ---------- ส่วนแสดงผล (ธีมเดียวทั้งระบบ D9 · คำศัพท์หน้าจอตามแบบ W1 / M1) — ข้อมูลและการคำนวณเหมือนเดิมทุกอย่าง ----------
    const PARTNER_IDS = ['loscam_wangnoi', 'sino', 'lamsoon', 'ufc', 'loxley', 'kopee', 'hiq_th'];
    const partnerRows = PARTNER_IDS.map(partnerId => {
        const partner = [...EXTERNAL_PARTNERS, { id: 'loscam_wangnoi', name: 'Loscam (บัญชีหลัก)', type: 'provider' } as any].find(p => p.id === partnerId);
        if (!partner) return null;
        const partnerPallets = Object.entries(agingAnalysis.partnerSummaries)
            .filter(([key]) => key.startsWith(partnerId + '_'))
            .map(([, s]) => s as any);
        const totalDebt = partnerPallets.reduce((sum, s) => sum + (s.openQty || 0), 0);
        const totalRent = partnerPallets.reduce((sum, s) => sum + (s.rent || 0), 0);
        const maxRate = Math.max(...partnerPallets.map(s => s.currentRate || 0), 0);
        const name = partnerId === 'loscam_wangnoi' ? 'Loscam (บัญชีหลัก)' : partner.name;
        const kind = partnerId === 'loscam_wangnoi' ? 'บัญชีรวม' : partnerId === 'sino' ? 'ยืมใช้ / คืนตามกำหนด' : partner.type === 'provider' ? 'เรายืมจากเขา' : 'ฝั่งลูกค้า';
        const rate = totalRent > 0
            ? <span className="pm-pill pm-p-bad">฿{totalRent.toLocaleString()}</span>
            : partnerId === 'loscam_wangnoi'
                ? <span className="pm-pill pm-p-blue">฿{maxRate.toFixed(2)} / วัน</span>
                : partnerId === 'sino'
                    ? <span className="pm-pill pm-p-ok">ฟรี 10 วัน</span>
                    : <span className="pm-pill" style={{ background: '#F3F6FB', color: 'var(--pm-muted)' }}>ไม่มีค่าเช่า</span>;
        const chips = partnerPallets.length > 0 ? partnerPallets.map((s, idx) => (
            <span key={idx} className="pm-pill" style={{ fontSize: 12, padding: '2px 8px', background: s.openQty !== 0 ? '#F3F6FB' : 'transparent', color: s.openQty !== 0 ? 'var(--pm-ink)' : '#B5BED3' }}>
                <i className="pm-dot" style={{ background: PALLET_DOT[s.palletId as PalletId] || '#94a3b8', width: 9, height: 9, borderRadius: 3 }} />
                {PALLET_SHORT[s.palletId as PalletId] || s.palletId} {s.openQty}
            </span>
        )) : <span className="pm-sub">ไม่มียอดค้าง</span>;
        return { partnerId, name, kind, totalDebt, rate, chips };
    }).filter(Boolean) as { partnerId: string; name: string; kind: string; totalDebt: number; rate: React.ReactNode; chips: React.ReactNode }[];

    const branchRows = BRANCHES
        .filter(b => ['hub_nw', 'sai3', 'kpp', 'cm', 'plk', 'maintenance_stock', 'scrap_stock', 'ekp', 'ms', 'cri'].includes(b.id))
        .map(branch => {
            const branchStock = stock[branch.id] || {};
            const getQty = (id: PalletId) => branchStock[id] || 0;
            const total = PALLET_TYPES.reduce((sum, pt) => sum + getQty(pt.id), 0);
            return { branch, getQty, total };
        });

    const qtyCell = (n: number) => (
        <span className="pm-num" style={{ color: n < 0 ? 'var(--pm-bad)' : n === 0 ? '#B5BED3' : 'var(--pm-ink)', fontWeight: n !== 0 ? 600 : 400 }}>{n.toLocaleString()}</span>
    );

    return (
        <div className="pm-page space-y-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                <div>
                    <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--pm-navy)' }}>ภาพรวมพาเลท</h1>
                    <p className="pm-sub" style={{ fontSize: 14 }}>ยอดทุกสาขา · ระหว่างทาง · ยอดค้างคู่ค้า · การเคลื่อนย้าย 14 วัน</p>
                </div>
                <div className="flex items-center gap-2">
                    <ExportDropdown
                        options={exportOptions}
                        buttonLabel="ส่งออกไฟล์"
                        size="md"
                        variant="secondary"
                    />
                </div>
            </div>

            {showStockOverview && (
                <>
                    {alerts.length > 0 && (
                        <div className="space-y-2">
                            {alerts.map((alert, idx) => (
                                <div key={idx} className="pm-notice" style={alert.type === 'MAX'
                                    ? { background: '#FDECEA', border: '1px solid #F6C9C4', color: '#9B1C12' }
                                    : { background: 'var(--pm-warn-soft)', border: '1px solid #F8D9AE', color: '#8A4B00' }}>
                                    <AlertCircle size={18} style={{ flex: 'none', marginTop: 2 }} />
                                    <div>
                                        <b>แจ้งเตือนระดับสต็อก ({alert.type === 'MAX' ? 'เกินกำหนด' : 'ต่ำกว่าเกณฑ์'})</b>
                                        <div style={{ fontSize: 14, marginTop: 2 }}>
                                            {alert.palletName} มี {alert.qty.toLocaleString()} ตัว
                                            {alert.type === 'MAX'
                                                ? ` (สูงกว่าค่าสูงสุดที่ตั้งไว้ ${alert.limit} ตัว)`
                                                : ` (ต่ำกว่าค่าต่ำสุดที่ตั้งไว้ ${alert.limit} ตัว)`}
                                            {' '}กรุณาตรวจสอบ
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <StatsCard
                            title="ยอดรวมในสาขา"
                            value={stats.totalStock}
                            confirmedValue={stats.totalStock - stats.totalPending}
                            pendingValue={stats.totalPending}
                            icon={Package}
                            color="bg-slate-900"
                            textColor="text-slate-900"
                            subtext="ไม่รวมยอดค้างคู่ค้า"
                        />
                        {PALLET_TYPES.map(pt => {
                            const palletStats = stats[pt.id] || { total: 0, confirmed: 0, pending: 0 };
                            return (
                                <StatsCard
                                    key={pt.id}
                                    title={PALLET_SHORT[pt.id] || pt.name}
                                    value={palletStats.total}
                                    confirmedValue={palletStats.confirmed}
                                    pendingValue={palletStats.pending}
                                    icon={Package}
                                    color={pt.color}
                                    textColor="text-slate-900"
                                    subtext={palletStats.total < 0 ? 'สต็อกติดลบ' : 'ยอดในคลัง'}
                                    alert={alerts.some(a => a.palletName.includes(pt.name))}
                                />
                            );
                        })}
                    </div>
                </>
            )}

            <DashboardTrendChart transactions={transactions} selectedBranch={selectedBranch} />

            <StockThresholdChart stock={stock} thresholds={thresholds} selectedBranch={selectedBranch} />

            <div className="pm-card" style={{ padding: 16 }}>
                <div className="flex items-center gap-3 mb-3">
                    <div className="pm-ic-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center' }}><ShieldCheck size={20} /></div>
                    <div>
                        <h3 className="pm-h">สรุปยอดค้างคู่ค้า (ผู้บริหาร)</h3>
                        <p className="pm-sub" style={{ fontSize: 13 }}>ยอดค้างและอัตราค่าเช่าปัจจุบัน</p>
                    </div>
                </div>
                {/* จอใหญ่ : ตาราง */}
                <div className="hidden md:block overflow-x-auto">
                    <table className="pm-table">
                        <thead>
                            <tr>
                                <th>คู่ค้า</th>
                                <th className="pm-r">ยอดค้าง (ต้องคืน)</th>
                                <th>ค่าเช่า / อัตรา</th>
                                <th>แยกตามชนิด</th>
                            </tr>
                        </thead>
                        <tbody>
                            {partnerRows.map(r => (
                                <tr key={r.partnerId}>
                                    <td><b>{r.name}</b><div className="pm-sub">{r.kind}</div></td>
                                    <td className="pm-r pm-num"><b style={{ fontSize: 18, color: r.totalDebt !== 0 ? 'var(--pm-ink)' : '#B5BED3' }}>{r.totalDebt.toLocaleString()}</b> <span className="pm-sub">ตัว</span></td>
                                    <td>{r.rate}</td>
                                    <td><div className="flex flex-wrap gap-1">{r.chips}</div></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {/* มือถือ : รายการ */}
                <div className="md:hidden">
                    {partnerRows.map(r => (
                        <div key={r.partnerId} style={{ padding: '12px 2px', borderTop: '1px solid #EEF2F8' }}>
                            <div className="flex items-start gap-2">
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, fontSize: 15 }}>{r.name}</div>
                                    <div className="pm-sub">{r.kind}</div>
                                </div>
                                <div className="text-right">
                                    <b className="pm-num" style={{ fontSize: 20, color: r.totalDebt !== 0 ? 'var(--pm-ink)' : '#B5BED3' }}>{r.totalDebt.toLocaleString()}</b> <span className="pm-sub">ตัว</span>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-2">{r.rate}{r.chips}</div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="pm-card" style={{ padding: 16 }}>
                <div className="flex items-center gap-3 mb-3">
                    <div className="pm-ic-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center' }}><Layers size={20} /></div>
                    <div>
                        <h3 className="pm-h">ยอดรายสาขา</h3>
                        <p className="pm-sub" style={{ fontSize: 13 }}>ยอดในคลังของแต่ละสาขา แยกตามชนิดพาเลท</p>
                    </div>
                </div>
                {/* จอใหญ่ : ตาราง */}
                <div className="hidden md:block overflow-x-auto">
                    <table className="pm-table">
                        <thead>
                            <tr>
                                <th>สาขา</th>
                                {PALLET_TYPES.map(pt => (
                                    <th key={pt.id} className="pm-r">
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            <i className="pm-dot" style={{ background: PALLET_DOT[pt.id], width: 10, height: 10, borderRadius: 3 }} />
                                            {PALLET_SHORT[pt.id] || pt.name}
                                        </span>
                                    </th>
                                ))}
                                <th className="pm-r">รวม</th>
                            </tr>
                        </thead>
                        <tbody>
                            {branchRows.map(({ branch, getQty, total }) => (
                                <tr key={branch.id}>
                                    <td><b>{branch.name}</b></td>
                                    {PALLET_TYPES.map(pt => (
                                        <td key={pt.id} className="pm-r">{qtyCell(getQty(pt.id))}</td>
                                    ))}
                                    <td className="pm-r" style={{ background: '#F8FAFE' }}><b className="pm-num">{total.toLocaleString()}</b></td>
                                </tr>
                            ))}
                            <tr style={{ background: '#F8FAFE' }}>
                                <td><b>รวมทั้งหมด</b></td>
                                {PALLET_TYPES.map(pt => (
                                    <td key={pt.id} className="pm-r"><b className="pm-num">{(stats[pt.id]?.confirmed || 0).toLocaleString()}</b></td>
                                ))}
                                <td className="pm-r"><b className="pm-num">{(stats.totalStock - stats.totalPending).toLocaleString()}</b></td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                {/* มือถือ : การ์ดต่อสาขา */}
                <div className="md:hidden space-y-2">
                    {branchRows.map(({ branch, getQty, total }) => (
                        <div key={branch.id} style={{ padding: 12, borderRadius: 14, background: '#F8FAFE', border: '1px solid #EEF2F8' }}>
                            <div className="flex justify-between items-center mb-2 gap-2">
                                <span style={{ fontWeight: 600, fontSize: 15, minWidth: 0 }}>{branch.name}</span>
                                <span className="pm-pill pm-p-blue pm-num" style={{ flex: 'none' }}>รวม {total.toLocaleString()}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                                {PALLET_TYPES.map(pt => (
                                    <div key={pt.id} style={{ background: '#fff', borderRadius: 10, padding: '6px 8px', minWidth: 0 }}>
                                        <div className="pm-sub" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            <i className="pm-dot" style={{ background: PALLET_DOT[pt.id], width: 8, height: 8, borderRadius: 2, flex: 'none' }} />
                                            {PALLET_SHORT[pt.id] || pt.name}
                                        </div>
                                        <div style={{ fontSize: 16 }}>{qtyCell(getQty(pt.id))}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <StockVisualizer
                currentStock={Object.fromEntries(
                    Object.entries(stockOverview.confirmed).map(([k, v]) => [k, v + (stockOverview.pending[k] || 0)])
                )}
                totalStock={stats.totalStock}
            />
        </div>
    );
};

export default Dashboard;
