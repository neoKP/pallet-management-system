import React, { useMemo, useState } from 'react';
import { Stock, BranchId, PalletId } from '../../types';
import { BRANCHES, PALLET_TYPES } from '../../constants';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import { BarChart, TrendingDown, TrendingUp, Minus, ChevronDown, ChevronUp } from 'lucide-react';

interface StockThresholdChartProps {
    stock: Stock;
    thresholds: any;
    selectedBranch: BranchId | 'ALL';
}

const PALLET_COLORS: Record<string, { bar: string }> = {
    loscam_red: { bar: '#ef4444' },
    loscam_yellow: { bar: '#f59e0b' },
    loscam_blue: { bar: '#3b82f6' },
    hiq: { bar: '#f97316' },
    general: { bar: '#6b7280' },
    plastic_circular: { bar: '#14b8a6' },
    cargo_net: { bar: '#6366f1' },
};

const BulletBar: React.FC<{
    current: number;
    min: number;
    max: number;
    color: string;
    label: string;
}> = ({ current, min, max, color, label }) => {
    const upperBound = Math.max(max * 1.3, current * 1.2, 100);
    const currentPct = Math.min((current / upperBound) * 100, 100);
    const minPct = min > 0 ? (min / upperBound) * 100 : 0;
    const maxPct = max > 0 ? (max / upperBound) * 100 : 0;

    let status: 'normal' | 'low' | 'high' = 'normal';
    if (min > 0 && current < min) status = 'low';
    if (max > 0 && current > max) status = 'high';

    const statusConfig = {
        normal: { icon: Minus, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'ปกติ' },
        low: { icon: TrendingDown, color: 'text-amber-700', bg: 'bg-amber-50', label: 'ต่ำกว่าเกณฑ์' },
        high: { icon: TrendingUp, color: 'text-red-600', bg: 'bg-red-50', label: 'เกินกำหนด' },
    };

    const StatusIcon = statusConfig[status].icon;

    return (
        <div className="flex items-center gap-3 py-2">
            {/* ชื่อพาเลท */}
            <div className="w-16 md:w-24 flex-shrink-0 flex items-center gap-1.5" style={{ minWidth: 0 }}>
                <i className="pm-dot" style={{ background: color, width: 9, height: 9, borderRadius: 3, flex: 'none' }} />
                <span className="truncate" style={{ fontSize: 13, color: 'var(--pm-ink)' }}>{label}</span>
            </div>

            {/* กราฟ Bullet */}
            <div className="flex-1 relative h-7 rounded-lg overflow-visible" style={{ background: '#EEF2F8', minWidth: 0 }}>
                {/* พื้นที่ Min-Max (Safe Zone) */}
                {(min > 0 || max > 0) && (
                    <div
                        className="absolute top-0 h-full bg-emerald-100/60 rounded"
                        style={{
                            left: `${minPct}%`,
                            width: `${Math.max(maxPct - minPct, 0)}%`,
                        }}
                    />
                )}

                {/* แถบค่าปัจจุบัน */}
                <div
                    className="absolute top-1 h-5 rounded-md transition-all duration-700 ease-out"
                    style={{
                        width: `${Math.max(currentPct, 2)}%`,
                        backgroundColor: status === 'high' ? '#ef4444' : status === 'low' ? '#f59e0b' : color,
                        opacity: 0.85,
                    }}
                />

                {/* เส้น Min */}
                {min > 0 && (
                    <div
                        className="absolute top-0 h-full w-0.5 bg-amber-400 z-10"
                        style={{ left: `${minPct}%` }}
                        title={`Min: ${min}`}
                    >
                        <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[8px] font-bold text-amber-500 whitespace-nowrap">
                            {min}
                        </span>
                    </div>
                )}

                {/* เส้น Max */}
                {max > 0 && (
                    <div
                        className="absolute top-0 h-full w-0.5 bg-red-400 z-10"
                        style={{ left: `${maxPct}%` }}
                        title={`Max: ${max}`}
                    >
                        <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[8px] font-bold text-red-500 whitespace-nowrap">
                            {max}
                        </span>
                    </div>
                )}

                {/* ตัวเลขค่าปัจจุบัน */}
                <div
                    className="absolute top-1/2 z-20"
                    style={{ left: `${Math.max(currentPct, 2)}%`, transform: 'translate(-50%, -50%)' }}
                >
                    <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md shadow-sm ${status === 'high' ? 'bg-red-600 text-white' : status === 'low' ? 'bg-amber-500 text-white' : 'bg-white text-slate-800 border border-slate-200'}`}>
                        {current}
                    </span>
                </div>
            </div>

            {/* สถานะ */}
            <div className={`flex-shrink-0 w-[84px] flex items-center gap-1 px-2 py-1 rounded-lg ${statusConfig[status].bg}`}>
                <StatusIcon size={12} className={statusConfig[status].color} />
                <span className={`text-[11px] font-semibold ${statusConfig[status].color}`}>{statusConfig[status].label}</span>
            </div>
        </div>
    );
};

const StockThresholdChart: React.FC<StockThresholdChartProps> = ({ stock, thresholds, selectedBranch }) => {
    const [expandedBranches, setExpandedBranches] = useState<Set<string>>(new Set(['hub_nw', 'sai3']));

    const activePallets = useMemo(() => {
        return PALLET_TYPES;
    }, []);

    const branchData = useMemo(() => {
        const displayBranches = BRANCHES.filter(b =>
            ['hub_nw', 'sai3', 'kpp', 'cm', 'plk', 'maintenance_stock', 'ekp', 'ms', 'cri'].includes(b.id)
        );

        if (selectedBranch !== 'ALL') {
            return displayBranches.filter(b => b.id === selectedBranch);
        }
        return displayBranches;
    }, [selectedBranch]);

    const toggleBranch = (branchId: string) => {
        setExpandedBranches(prev => {
            const next = new Set(prev);
            if (next.has(branchId)) {
                next.delete(branchId);
            } else {
                next.add(branchId);
            }
            return next;
        });
    };

    const toggleAll = () => {
        if (expandedBranches.size === branchData.length) {
            setExpandedBranches(new Set());
        } else {
            setExpandedBranches(new Set(branchData.map(b => b.id)));
        }
    };

    if (!thresholds) return null;

    return (
        <div className="pm-card" style={{ padding: 16, overflow: 'hidden' }}>
            <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-3" style={{ minWidth: 0 }}>
                    <div className="pm-ic-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', flex: 'none' }}>
                        <BarChart size={20} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                        <h3 className="pm-h">ระดับสต็อกต่ำสุด / สูงสุด</h3>
                        <p className="pm-sub" style={{ fontSize: 13 }}>เทียบยอดแต่ละสาขากับเกณฑ์ที่ตั้งไว้</p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={toggleAll}
                    className="pm-chip"
                    style={{ flex: 'none' }}
                >
                    {expandedBranches.size === branchData.length ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด'}
                </button>
            </div>

            {/* คำอธิบายสัญลักษณ์ */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-4 px-3 py-2.5 rounded-xl text-[12px]" style={{ background: '#F8FAFE' }}>
                <div className="flex items-center gap-1.5">
                    <div className="w-6 h-2.5 bg-emerald-100 rounded border border-emerald-200" />
                    <span className="text-slate-500">ช่วงปกติ (ต่ำสุด–สูงสุด)</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <div className="w-0.5 h-3 bg-amber-400" />
                    <span className="text-amber-700">ต่ำสุด</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <div className="w-0.5 h-3 bg-red-400" />
                    <span className="text-red-600">สูงสุด</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <div className="w-6 h-2.5 rounded bg-slate-400" />
                    <span className="text-slate-500">ค่าปัจจุบัน</span>
                </div>
            </div>

            {/* รายสาขา */}
            <div className="space-y-3">
                {branchData.map(branch => {
                    const branchStock = stock[branch.id] || {};
                    const branchThresh = thresholds[branch.id] || thresholds['ALL'] || {};
                    const isExpanded = expandedBranches.has(branch.id);

                    // นับจำนวน alert
                    let alertCount = 0;
                    activePallets.forEach(p => {
                        const qty = (branchStock as any)[p.id] || 0;
                        const t = branchThresh[p.id] || { min: 0, max: 0 };
                        if ((t.min > 0 && qty < t.min) || (t.max > 0 && qty > t.max)) alertCount++;
                    });

                    return (
                        <div key={branch.id} className="rounded-2xl border overflow-hidden transition-all" style={alertCount > 0 ? { borderColor: '#F6C9C4', background: '#FFF8F7' } : { borderColor: '#EEF2F8', background: '#F8FAFE' }}>
                            {/* Header */}
                            <button
                                type="button"
                                onClick={() => toggleBranch(branch.id)}
                                className="w-full flex items-center justify-between gap-2 px-4 py-3 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <span style={{ fontWeight: 600, fontSize: 15, color: 'var(--pm-ink)', textAlign: 'left' }}>{branch.name}</span>
                                    {alertCount > 0 && (
                                        <span className="pm-pill pm-p-bad" style={{ fontSize: 12, padding: '1px 8px', flex: 'none' }}>
                                            {alertCount} รายการ
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    {/* Mini summary เมื่อย่อ */}
                                    {!isExpanded && (
                                        <div className="hidden md:flex items-center gap-1.5">
                                            {activePallets.map(p => {
                                                const qty = (branchStock as any)[p.id] || 0;
                                                const t = branchThresh[p.id] || { min: 0, max: 0 };
                                                const isAlert = (t.min > 0 && qty < t.min) || (t.max > 0 && qty > t.max);
                                                if (qty === 0 && t.min === 0 && t.max === 0) return null;
                                                return (
                                                    <span
                                                        key={p.id}
                                                        className="pm-pill"
                                                        style={{ fontSize: 12, padding: '1px 7px', background: isAlert ? '#FDECEA' : '#fff', color: isAlert ? 'var(--pm-bad)' : 'var(--pm-ink)' }}
                                                    >
                                                        <i className="pm-dot" style={{ background: PALLET_DOT[p.id], width: 8, height: 8, borderRadius: 2 }} />
                                                        {PALLET_SHORT[p.id] || p.name} {qty}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {isExpanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                                </div>
                            </button>

                            {/* Content */}
                            {isExpanded && (
                                <div className="px-4 pb-4 pt-1">
                                    <div className="space-y-1">
                                        {activePallets.map(p => {
                                            const qty = (branchStock as any)[p.id] || 0;
                                            const t = branchThresh[p.id] || { min: 0, max: 0 };
                                            const barColor = PALLET_DOT[p.id] || PALLET_COLORS[p.id]?.bar || PALLET_COLORS.general.bar;

                                            if (qty === 0 && t.min === 0 && t.max === 0) return null;

                                            return (
                                                <BulletBar
                                                    key={p.id}
                                                    current={qty}
                                                    min={t.min}
                                                    max={t.max}
                                                    color={barColor}
                                                    label={PALLET_SHORT[p.id] || p.name}
                                                />
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default StockThresholdChart;
