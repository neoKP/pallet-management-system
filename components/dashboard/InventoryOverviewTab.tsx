import React, { useMemo, useState } from 'react';
import { AlertCircle, Package, ShieldCheck, Scale } from 'lucide-react';
import { BranchId, Stock, Transaction, User, PalletId } from '../../types';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';
import { BRANCHES, PALLET_TYPES, EXTERNAL_PARTNERS } from '../../constants';
import StatsCard from './StatsCard';
import { useStock } from '../../contexts/StockContext';
import { getAgingRentalAnalysis } from '../../services/analyticsService';
import StockCountReminder from './StockCountReminder';

interface InventoryOverviewTabProps {
  stock: Stock;
  selectedBranch: BranchId | 'ALL';
  transactions: Transaction[];
  currentUser: User | null;
}

export const InventoryOverviewTab: React.FC<InventoryOverviewTabProps> = ({
  stock,
  selectedBranch,
  transactions,
}) => {
  const { thresholds } = useStock();
  const agingAnalysis = useMemo(() => getAgingRentalAnalysis(transactions), [transactions]);
  const [viewTab, setViewTab] = useState<'stock' | 'executive' | 'difference'>('stock');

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

  const execTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    Object.values(agingAnalysis.partnerSummaries || {}).forEach((s: any) => {
      if (s.palletId) {
        totals[s.palletId] = (totals[s.palletId] || 0) + (s.openQty || 0);
      }
    });
    return totals;
  }, [agingAnalysis]);

  const diffRows = useMemo(() => {
    return PALLET_TYPES.map(pt => {
      const stockTotal = (stats[pt.id] as any)?.total || 0;
      const execTotal = execTotals[pt.id] || 0;
      const diff = stockTotal + execTotal;
      return { ...pt, stockTotal, execTotal, diff };
    });
  }, [execTotals, stats]);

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

  const totalStockAll = diffRows.reduce((s, r) => s + r.stockTotal, 0);
  const totalExecAll = diffRows.reduce((s, r) => s + r.execTotal, 0);
  const totalDiffAll = diffRows.reduce((s, r) => s + r.diff, 0);
  const diffPill = (d: number) => (
    <span className={`pm-pill pm-num ${d > 0 ? 'pm-p-ok' : d < 0 ? 'pm-p-bad' : ''}`} style={d === 0 ? { background: '#F3F6FB', color: 'var(--pm-muted)' } : undefined}>
      {d > 0 ? '+' : ''}{d.toLocaleString()}
    </span>
  );

  return (
    <div className="pm-page space-y-4">
      {/* เตือนว่าช่องไหนไม่ได้นับสต็อกจริงมานาน ยอดในระบบอาจคลาดเคลื่อน */}
      <StockCountReminder
        stock={stock}
        transactions={transactions}
        selectedBranch={selectedBranch}
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--pm-navy)' }}>ยอดพาเลทคงเหลือ</h1>
          <p className="pm-sub" style={{ fontSize: 14 }}>ยอดในคลัง + ระหว่างทาง (รอปลายทางรับ)</p>
        </div>
        <div className="grid grid-cols-3 gap-2 md:flex">
          {[
            { id: 'stock', label: 'ยอดคงเหลือ' },
            { id: 'executive', label: 'สรุปผู้บริหาร' },
            { id: 'difference', label: 'ส่วนต่าง' },
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setViewTab(t.id as 'stock' | 'executive' | 'difference')}
              className={`pm-chip ${viewTab === t.id ? 'pm-on' : ''}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {viewTab === 'difference' ? (
        <div className="pm-card" style={{ padding: 16 }}>
          <div className="flex items-center gap-3 mb-3">
            <div className="pm-ic-ok" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center' }}><Scale size={20} /></div>
            <div>
              <h3 className="pm-h">ส่วนต่าง (ยอดคงเหลือ − ยอดค้างคู่ค้า)</h3>
              <p className="pm-sub" style={{ fontSize: 13 }}>ต่อชนิดพาเลท : หน้ายอดคงเหลือ ลบ สรุปยอดค้างคู่ค้า</p>
            </div>
          </div>

          {/* จอใหญ่ : ตาราง */}
          <div className="hidden md:block overflow-x-auto">
            <table className="pm-table">
              <thead>
                <tr>
                  <th>ชนิดพาเลท</th>
                  <th className="pm-r">ยอดคงเหลือ (รวมระหว่างทาง)</th>
                  <th className="pm-r">ยอดค้างคู่ค้า</th>
                  <th className="pm-r">ส่วนต่าง</th>
                </tr>
              </thead>
              <tbody>
                {diffRows.map(row => (
                  <tr key={row.id}>
                    <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><i className="pm-dot" style={{ background: PALLET_DOT[row.id as PalletId] }} /><b>{PALLET_SHORT[row.id as PalletId] || row.name}</b></span></td>
                    <td className="pm-r pm-num"><b>{row.stockTotal.toLocaleString()}</b> <span className="pm-sub">ตัว</span></td>
                    <td className="pm-r pm-num">{row.execTotal.toLocaleString()} <span className="pm-sub">ตัว</span></td>
                    <td className="pm-r">{diffPill(row.diff)}</td>
                  </tr>
                ))}
                <tr style={{ background: '#F8FAFE' }}>
                  <td><b>รวมทั้งหมด</b></td>
                  <td className="pm-r pm-num"><b>{totalStockAll.toLocaleString()}</b> <span className="pm-sub">ตัว</span></td>
                  <td className="pm-r pm-num"><b>{totalExecAll.toLocaleString()}</b> <span className="pm-sub">ตัว</span></td>
                  <td className="pm-r">{diffPill(totalDiffAll)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* มือถือ : การ์ด */}
          <div className="md:hidden">
            {diffRows.map(row => (
              <div key={row.id} className="pm-line" style={{ padding: '12px 2px' }}>
                <i className="pm-dot" style={{ background: PALLET_DOT[row.id as PalletId] }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="pm-nm">{PALLET_SHORT[row.id as PalletId] || row.name}</div>
                  <div className="pm-sub">คงเหลือ <b className="pm-num" style={{ color: 'var(--pm-ink)' }}>{row.stockTotal.toLocaleString()}</b> · ค้างคู่ค้า <b className="pm-num" style={{ color: 'var(--pm-ink)' }}>{row.execTotal.toLocaleString()}</b></div>
                </div>
                {diffPill(row.diff)}
              </div>
            ))}
            <div className="pm-line" style={{ padding: '12px 2px', background: '#F8FAFE', borderRadius: 12 }}>
              <div style={{ flex: 1 }}>
                <div className="pm-nm">รวมทั้งหมด</div>
                <div className="pm-sub">คงเหลือ <b className="pm-num">{totalStockAll.toLocaleString()}</b> · ค้างคู่ค้า <b className="pm-num">{totalExecAll.toLocaleString()}</b></div>
              </div>
              {diffPill(totalDiffAll)}
            </div>
          </div>
        </div>
      ) : viewTab === 'executive' ? (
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
                  <th style={{ textAlign: 'center' }}>ค่าเช่า / อัตรา</th>
                  <th>แยกตามชนิด</th>
                </tr>
              </thead>
              <tbody>
                {partnerRows.map(r => (
                  <tr key={r.partnerId}>
                    <td><b>{r.name}</b><div className="pm-sub">{r.kind}</div></td>
                    <td className="pm-r pm-num"><b style={{ fontSize: 18, color: r.totalDebt !== 0 ? 'var(--pm-ink)' : '#B5BED3' }}>{r.totalDebt.toLocaleString()}</b> <span className="pm-sub">ตัว</span></td>
                    <td style={{ textAlign: 'center' }}>{r.rate}</td>
                    <td><div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{r.chips}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* มือถือ : การ์ด */}
          <div className="md:hidden">
            {partnerRows.map(r => (
              <div key={r.partnerId} style={{ padding: '12px 2px', borderBottom: '1px solid #F0F3F9' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="pm-nm">{r.name}</div>
                    <div className="pm-sub">{r.kind}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <b className="pm-num" style={{ fontSize: 20, color: r.totalDebt !== 0 ? 'var(--pm-ink)' : '#B5BED3' }}>{r.totalDebt.toLocaleString()}</b> <span className="pm-sub">ตัว</span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 6 }}>{r.rate}{r.chips}</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {alerts.length > 0 && (
            <div className="space-y-2">
              {alerts.map((alert, idx) => (
                <div key={idx} className="pm-notice" style={alert.type === 'MAX'
                  ? { background: 'var(--pm-bad-soft)', color: 'var(--pm-bad)' }
                  : { background: 'var(--pm-warn-soft)', color: '#8A4B00' }}>
                  <AlertCircle size={20} style={{ flex: 'none' }} />
                  <div>
                    <b>แจ้งเตือนระดับสต็อก ({alert.type === 'MAX' ? 'เกินกำหนด' : 'ต่ำกว่าเกณฑ์'})</b><br />
                    {alert.palletName} ตอนนี้มี {alert.qty} ตัว
                    {alert.type === 'MAX'
                      ? ` (สูงกว่าค่าสูงสุดที่ตั้งไว้ ${alert.limit} ตัว)`
                      : ` (ต่ำกว่าค่าต่ำสุดที่ตั้งไว้ ${alert.limit} ตัว)`}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatsCard
              title="รวมทุกชนิด (ในสาขา + ระหว่างทาง)"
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
                  title={PALLET_SHORT[pt.id as PalletId] || pt.name}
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
    </div>
  );
};

export default InventoryOverviewTab;
