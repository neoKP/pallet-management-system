import React, { useMemo, useState } from 'react';
import { Package, Users, Building2, ChevronDown, ChevronUp, TrendingUp, AlertTriangle, CheckCircle, Clock, Wrench } from 'lucide-react';
import { Stock, Transaction, BranchId, PalletId } from '../../types';
import { BRANCHES, PALLET_TYPES, EXTERNAL_PARTNERS } from '../../constants';
import { calculatePartnerBalance } from '../../utils/businessLogic';
import { splitProviderBalances } from '../../utils/partnerDebt';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';

interface PalletReportTabProps {
  stock: Stock;
  transactions: Transaction[];
}

const PALLET_GROUPS = [
  {
    id: 'loscam_red',
    label: 'Loscam (สีแดง)',
    color: 'from-red-500 to-red-600',
    lightColor: 'bg-red-50 border-red-100',
    textColor: 'text-red-600',
    pallets: ['loscam_red'] as PalletId[],
    customerPartners: [],
    providerPartners: ['loscam_wangnoi', 'sino', 'lamsoon', 'ufc', 'loxley', 'kopee'],
  },
  {
    id: 'loscam_yellow',
    label: 'Loscam (สีเหลือง)',
    color: 'from-yellow-400 to-yellow-500',
    lightColor: 'bg-yellow-50 border-yellow-100',
    textColor: 'text-yellow-600',
    pallets: ['loscam_yellow'] as PalletId[],
    customerPartners: [],
    providerPartners: ['loxley'],
  },
  {
    id: 'loscam_blue',
    label: 'Loscam (สีฟ้า)',
    color: 'from-blue-400 to-blue-500',
    lightColor: 'bg-blue-50 border-blue-100',
    textColor: 'text-blue-600',
    pallets: ['loscam_blue'] as PalletId[],
    customerPartners: [],
    providerPartners: ['sino', 'ufc', 'loxley'],
  },
  {
    id: 'hiq',
    label: 'HI-Q',
    color: 'from-orange-500 to-orange-600',
    lightColor: 'bg-orange-50 border-orange-100',
    textColor: 'text-orange-600',
    pallets: ['hiq'] as PalletId[],
    customerPartners: [],
    providerPartners: ['hiq_th'],
  },
  {
    id: 'general',
    label: 'พาเลทหมุนเวียน (ไม้/คละสี)',
    color: 'from-gray-500 to-gray-600',
    lightColor: 'bg-gray-50 border-gray-100',
    textColor: 'text-gray-600',
    pallets: ['general'] as PalletId[],
    customerPartners: [],
    providerPartners: [],
  },
  {
    id: 'plastic',
    label: 'พาเลทพลาสติก (หมุนเวียน)',
    color: 'from-teal-500 to-teal-600',
    lightColor: 'bg-teal-50 border-teal-100',
    textColor: 'text-teal-600',
    pallets: ['plastic_circular'] as PalletId[],
    customerPartners: [],
    providerPartners: [],
  },
  {
    id: 'cargo_net',
    label: 'ตาข่ายคลุมสินค้า (Cargo Net)',
    color: 'from-indigo-500 to-indigo-600',
    lightColor: 'bg-indigo-50 border-indigo-100',
    textColor: 'text-indigo-600',
    pallets: ['cargo_net'] as PalletId[],
    customerPartners: [],
    providerPartners: [],
  },
];

const OPERATION_BRANCHES = BRANCHES.filter(b => b.id !== 'maintenance_stock' && b.id !== 'scrap_stock');

interface SectionCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub?: string;
  color?: string;
}
/** กล่องตัวเลขย่อย (ธีม D9) — color เป็นค่าสี CSS เช่น var(--pm-ok) */
const SectionCard: React.FC<SectionCardProps> = ({ icon, label, value, sub, color = 'var(--pm-ink)' }) => (
  <div className="rounded-xl min-w-0" style={{ padding: '10px 12px', background: '#F8FAFE', border: '1px solid #EEF2F8' }}>
    <div className="pm-sub flex items-start gap-1.5" style={{ fontSize: 13, lineHeight: 1.3 }}><span className="shrink-0" style={{ marginTop: 1 }}>{icon}</span>{label}</div>
    <div className="pm-num" style={{ fontSize: 20, fontWeight: 700, color, marginTop: 4 }}>{value.toLocaleString()} <span className="pm-sub" style={{ fontSize: 13 }}>ตัว</span></div>
    {sub && <div className="pm-sub hidden sm:block">{sub}</div>}
  </div>
);

interface PalletGroupReportProps {
  group: typeof PALLET_GROUPS[0];
  stock: Stock;
  transactions: Transaction[];
}

const PalletGroupReport: React.FC<PalletGroupReportProps> = ({ group, stock, transactions }) => {
  const [showBranchBreakdown, setShowBranchBreakdown] = useState(false);
  const [showPartnerBreakdown, setShowPartnerBreakdown] = useState(false);
  const [showProviderBreakdown, setShowProviderBreakdown] = useState(false);

  const data = useMemo(() => {
    let accountNeo = 0;
    let maintenanceQty = 0;
    let pendingQty = 0;

    let scrapQty = 0;

    group.pallets.forEach(palletId => {
      OPERATION_BRANCHES.forEach(branch => {
        const qty = (stock[branch.id as BranchId] as any)?.[palletId] || 0;
        accountNeo += qty;
      });
      const mQty = (stock['maintenance_stock'] as any)?.[palletId] || 0;
      maintenanceQty += mQty;
      const sQty = (stock['scrap_stock'] as any)?.[palletId] || 0;
      scrapQty += sQty;
    });

    transactions.forEach(t => {
      if (t.status === 'PENDING' && !t.difKind && group.pallets.includes(t.palletId as PalletId)) {
        pendingQty += t.qty;
      }
    });

    const readyQty = accountNeo;

    const customerDebts: { partnerId: string; name: string; palletId: string; qty: number }[] = [];
    group.customerPartners.forEach(partnerId => {
      const partner = EXTERNAL_PARTNERS.find(p => p.id === partnerId);
      if (!partner) return;
      group.pallets.forEach(palletId => {
        const balance = calculatePartnerBalance(transactions, partnerId, palletId);
        if (balance !== 0) {
          customerDebts.push({
            partnerId,
            name: partner.name,
            palletId,
            qty: Math.abs(balance),
          });
        }
      });
    });

    // ยอดติดลบ = ยืมอยู่ (ต้องคืน) · ยอดบวก = คืนเกินในระบบ ไม่ใช่ยอดยืม (แยกแสดงให้ตรวจเอกสาร)
    const { owed: providerDebts, overReturned: providerOverReturned } =
      splitProviderBalances(transactions, group.providerPartners, group.pallets);

    const totalCustomerDebt = customerDebts.reduce((s, d) => s + d.qty, 0);
    const totalProviderDebt = providerDebts.reduce((s, d) => s + d.qty, 0);
    const weHave = accountNeo + pendingQty + maintenanceQty + scrapQty;
    const totalBorrowed = totalProviderDebt + totalCustomerDebt;
    const netBalance = weHave - totalBorrowed;

    // Scrap metrics from transactions for this pallet group
    let totalScrappedEver = 0;
    let totalScrapSold = 0;
    let totalScrapDiscarded = 0;
    let totalScrapRevenue = 0;
    transactions.forEach(t => {
      if (t.status !== 'COMPLETED') return;
      if (!group.pallets.includes(t.palletId as PalletId) && !group.pallets.includes(t.originalPalletId as PalletId)) return;
      if (t.type === 'MAINTENANCE' && t.noteExtended?.includes('SCRAP:')) {
        const match = t.noteExtended.match(/SCRAP:\s*(\d+)/);
        if (match) totalScrappedEver += parseInt(match[1]);
      }
      if (t.type === 'SCRAP_SALE') {
        totalScrapSold += t.qty;
        totalScrapRevenue += (t.scrapRevenue || 0);
      }
      if (t.type === 'SCRAP_DISCARD') {
        totalScrapDiscarded += t.qty;
      }
    });

    const branchBreakdown = OPERATION_BRANCHES.map(branch => {
      let qty = 0;
      group.pallets.forEach(palletId => {
        qty += (stock[branch.id as BranchId] as any)?.[palletId] || 0;
      });
      return { branchId: branch.id, name: branch.name, qty };
    }).filter(b => b.qty > 0);

    const palletBreakdown = group.pallets.map(palletId => {
      const pt = PALLET_TYPES.find(p => p.id === palletId);
      let qty = 0;
      BRANCHES.forEach(branch => {
        qty += (stock[branch.id as BranchId] as any)?.[palletId] || 0;
      });
      return { palletId, name: pt?.name || palletId, qty };
    }).filter(p => p.qty > 0);

    return {
      accountNeo,
      readyQty,
      pendingQty,
      maintenanceQty,
      customerDebts,
      totalCustomerDebt,
      providerDebts,
      providerOverReturned,
      totalProviderDebt,
      weHave,
      totalBorrowed,
      netBalance,
      branchBreakdown,
      palletBreakdown,
      scrapQty,
      totalScrappedEver,
      totalScrapSold,
      totalScrapDiscarded,
      totalScrapRevenue,
    };
  }, [group, stock, transactions]);

  const hasData = data.weHave > 0 || data.maintenanceQty > 0 || data.totalProviderDebt > 0 || data.providerOverReturned.length > 0;
  const stripe = PALLET_DOT[group.pallets[0]] || '#0A4FE0';
  const netBad = data.netBalance < 0;

  // แถวรายการในกล่องสรุป (ไอคอน · ชื่อ · ตัวเลข)
  const sumRow = (icon: React.ReactNode, label: string, qty: number, color = 'var(--pm-ink)') => (
    <div className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2">
      <span className="flex items-center gap-2" style={{ fontSize: 14, minWidth: 0 }}>{icon}{label}</span>
      <b className="pm-num" style={{ color, flex: 'none' }}>{qty.toLocaleString()}</b>
    </div>
  );
  // ปุ่มเปิด/ปิดรายละเอียด
  const toggleBtn = (open: boolean, onClick: () => void, icon: React.ReactNode, label: string) => (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between gap-2 rounded-xl transition-colors"
      style={{ padding: '10px 14px', background: '#F8FAFE', border: '1px solid #EEF2F8', minHeight: 44 }}
    >
      <span className="flex items-center gap-2" style={{ fontSize: 14, color: 'var(--pm-ink)' }}>{icon}{label}</span>
      {open ? <ChevronUp size={16} color="var(--pm-muted)" /> : <ChevronDown size={16} color="var(--pm-muted)" />}
    </button>
  );
  const sectionHead = (label: string, right?: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-2 mb-2">
      <span style={{ width: 4, height: 18, borderRadius: 4, background: stripe, flex: 'none' }} />
      <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--pm-navy)' }}>{label}</h3>
      {right && <span className="ml-auto">{right}</span>}
    </div>
  );
  const debtLine = (d: { name: string; palletId: string; qty: number }, idx: number, kind: string) => (
    <div key={idx} className="pm-line" style={{ padding: '10px 2px' }}>
      <i className="pm-dot" style={{ background: PALLET_DOT[d.palletId as PalletId] || stripe }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="pm-nm">{d.name}</div>
        <div className="pm-sub">{kind} · {PALLET_SHORT[d.palletId as PalletId] || d.palletId}</div>
      </div>
      <b className="pm-num" style={{ fontSize: 16 }}>{d.qty.toLocaleString()}</b> <span className="pm-sub">ตัว</span>
    </div>
  );

  return (
    <div className="pm-card" style={{ borderTop: `4px solid ${stripe}`, overflow: 'hidden' }}>
      {/* หัวการ์ด */}
      <div className="flex flex-wrap items-center gap-3" style={{ padding: '14px 16px', borderBottom: '1px solid #EEF2F8' }}>
        <div style={{ width: 40, height: 40, borderRadius: 12, background: `${stripe}1A`, color: stripe, display: 'grid', placeItems: 'center', flex: 'none' }}>
          <Package size={20} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, color: 'var(--pm-navy)' }}>{group.label}</h2>
          <p className="pm-sub" style={{ fontSize: 13 }}>ถือครอง {data.weHave.toLocaleString()} · ยืมมา {data.totalBorrowed.toLocaleString()}</p>
        </div>
        <span className={`pm-pill pm-num ${netBad ? 'pm-p-bad' : 'pm-p-ok'}`} style={{ flex: 'none' }}>
          สุทธิ {data.netBalance.toLocaleString()} ตัว
        </span>
      </div>

      <div className="space-y-5" style={{ padding: 16 }}>
        {!hasData ? (
          <div className="text-center py-6">
            <Package size={36} className="mx-auto mb-2" color="#B5BED3" />
            <p className="pm-sub" style={{ fontSize: 14 }}>ไม่มีข้อมูลพาเลทในกลุ่มนี้</p>
          </div>
        ) : (
          <>
            {/* 1 : สต็อกของนีโอสยาม */}
            <div>
              {sectionHead('สต็อกของนีโอสยาม (ในสาขา)')}
              <div className="grid grid-cols-3 gap-2">
                <SectionCard
                  icon={<CheckCircle size={16} color="var(--pm-ok)" />}
                  label="พร้อมใช้"
                  value={data.readyQty}
                  sub="ยอดในคลังทุกสาขา"
                  color="var(--pm-ok)"
                />
                <SectionCard
                  icon={<Clock size={16} color="var(--pm-warn)" />}
                  label="ระหว่างทาง (บนรถ)"
                  value={data.pendingQty}
                  sub="รอปลายทางกดรับ"
                  color="var(--pm-warn)"
                />
                <SectionCard
                  icon={<Wrench size={16} color="var(--pm-bad)" />}
                  label="พาเลทเสีย / รอซ่อม"
                  value={data.maintenanceQty}
                  sub="คลังซ่อมบำรุง"
                  color="var(--pm-bad)"
                />
              </div>
            </div>

            {/* 2 : ยืมจากลูกค้า */}
            {data.customerDebts.length > 0 && (
              <div>
                {sectionHead('ยืมจากลูกค้า (ไม่มีค่าเช่า)', <span className="pm-pill pm-p-blue pm-num">รวม {data.totalCustomerDebt.toLocaleString()} ตัว</span>)}
                {toggleBtn(showPartnerBreakdown, () => setShowPartnerBreakdown(!showPartnerBreakdown), <Users size={16} color="var(--pm-muted)" />, `${data.customerDebts.length} รายการ แยกตามคู่ค้า`)}
                {showPartnerBreakdown && <div className="mt-1">{data.customerDebts.map((d, idx) => debtLine(d, idx, 'ลูกค้า'))}</div>}
              </div>
            )}

            {/* 2b : ยืมจากผู้ให้เช่า */}
            {data.providerDebts.length > 0 && (
              <div>
                {sectionHead('ยืมจากผู้ให้เช่า (มีค่าเช่า)', <span className="pm-pill pm-p-warn pm-num">รวม {data.totalProviderDebt.toLocaleString()} ตัว</span>)}
                {toggleBtn(showProviderBreakdown, () => setShowProviderBreakdown(!showProviderBreakdown), <Package size={16} color="var(--pm-muted)" />, `${data.providerDebts.length} รายการ แยกตามผู้ให้เช่า`)}
                {showProviderBreakdown && <div className="mt-1">{data.providerDebts.map((d, idx) => debtLine(d, idx, 'ผู้ให้เช่า'))}</div>}
              </div>
            )}

            {/* 2c : ยอดคู่ค้าเป็นบวก = คืนเกินในระบบ (ไม่นับเป็นยอดยืม) */}
            {data.providerOverReturned.length > 0 && (
              <div className="rounded-xl px-3 py-2" style={{ background: '#FFF7E6', border: '1px solid #FBE3B5', color: '#8A4B00', fontSize: 13 }}>
                <div className="flex items-start gap-2">
                  <AlertTriangle size={14} style={{ flex: 'none', marginTop: 2 }} />
                  <span>
                    ยอดคู่ค้าเป็นบวก (ในระบบคืนมากกว่าที่รับ) :{' '}
                    {data.providerOverReturned.map(d => `${d.name} ${PALLET_SHORT[d.palletId as PalletId] || d.palletId} +${d.qty.toLocaleString()}`).join(' · ')}
                    {' '}— ยอดนี้ไม่นับใน "ยืมมาทั้งหมด" และ "ยอดสุทธิ" อาจมีเอกสารรับไม่ได้บันทึก หรือคืนผิดคู่ค้า ·
                    ตรวจเอกสารรับ / คืน แล้วแก้ที่เมนู ตั้งค่า → ปรับยอด (Admin) ให้ตรงยอดที่คู่ค้ายืนยัน (ติดลบ = เรายังต้องคืน)
                  </span>
                </div>
              </div>
            )}

            {/* 3 : สรุป ถือครอง − ยืม = สุทธิ */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="rounded-2xl" style={{ padding: 14, background: 'var(--pm-ok-soft)' }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--pm-ok)' }}>เราถือครอง (ในมือ)</span>
                  <b className="pm-num" style={{ fontSize: 22, color: 'var(--pm-ok)' }}>{data.weHave.toLocaleString()}</b>
                </div>
                <div className="space-y-1.5">
                  {sumRow(<CheckCircle size={14} color="var(--pm-ok)" />, 'สต็อกในสาขา', data.accountNeo)}
                  {data.pendingQty > 0 && sumRow(<Clock size={14} color="var(--pm-warn)" />, 'ระหว่างทาง (บนรถ)', data.pendingQty)}
                  {data.maintenanceQty > 0 && sumRow(<Wrench size={14} color="var(--pm-bad)" />, 'รอซ่อม', data.maintenanceQty)}
                  {data.scrapQty > 0 && sumRow(<Package size={14} color="#F97316" />, 'คลังซาก', data.scrapQty)}
                </div>
              </div>

              <div className="rounded-2xl" style={{ padding: 14, background: 'var(--pm-warn-soft)' }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#8A4B00' }}>ยืมมาทั้งหมด</span>
                  <b className="pm-num" style={{ fontSize: 22, color: '#8A4B00' }}>{data.totalBorrowed.toLocaleString()}</b>
                </div>
                <div className="space-y-1.5">
                  {data.totalProviderDebt > 0 && sumRow(<Package size={14} color="var(--pm-warn)" />, 'จากผู้ให้เช่า (มีค่าเช่า)', data.totalProviderDebt)}
                  {data.totalCustomerDebt > 0 && sumRow(<Users size={14} color="var(--pm-blue)" />, 'จากลูกค้า (ไม่มีค่าเช่า)', data.totalCustomerDebt)}
                  {data.totalBorrowed === 0 && <div className="pm-sub" style={{ fontSize: 13 }}>ไม่มียอดยืม</div>}
                  {data.providerOverReturned.length > 0 && (
                    <div className="pm-sub" style={{ fontSize: 13, color: '#8A4B00' }}>
                      ไม่นับยอดคู่ค้าที่เป็นบวก (รอตรวจ) +{data.providerOverReturned.reduce((s, d) => s + d.qty, 0).toLocaleString()} ตัว
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl" style={{ padding: 14, background: netBad ? '#FDECEA' : '#F8FAFE', border: `1px solid ${netBad ? '#F6C9C4' : '#EEF2F8'}` }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: netBad ? 'var(--pm-bad)' : 'var(--pm-navy)' }}>ยอดสุทธิ = ถือครอง − ยืมทั้งหมด</div>
                <div className="pm-num" style={{ fontSize: 30, fontWeight: 700, color: netBad ? 'var(--pm-bad)' : 'var(--pm-ok)', lineHeight: 1.2, marginTop: 6 }}>
                  {data.netBalance.toLocaleString()} <span className="pm-sub" style={{ fontSize: 14 }}>ตัว</span>
                </div>
                <div className="pm-sub pm-num" style={{ fontSize: 13 }}>{data.weHave.toLocaleString()} − {data.totalBorrowed.toLocaleString()} = {data.netBalance.toLocaleString()}</div>
                {netBad && (
                  <div className="flex items-start gap-2 mt-2 rounded-xl px-3 py-2" style={{ background: '#fff', color: 'var(--pm-bad)', fontSize: 13 }}>
                    <AlertTriangle size={14} style={{ flex: 'none', marginTop: 2 }} />
                    <span>ติดลบ — ใช้พาเลทมากกว่าที่มี ต้องจัดหาเพิ่มหรือเร่งเก็บคืน {Math.abs(data.netBalance).toLocaleString()} ตัว</span>
                  </div>
                )}
              </div>
            </div>

            {/* 4 : พาเลทเสีย / ซาก */}
            {(data.scrapQty > 0 || data.totalScrappedEver > 0) && (
              <div>
                {sectionHead('พาเลทเสีย / ซาก')}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {[
                    { l: 'เสียสะสม', v: `${data.totalScrappedEver.toLocaleString()} ตัว`, c: 'var(--pm-bad)', sub: '' },
                    { l: 'สต็อกรอขายซาก', v: `${data.scrapQty.toLocaleString()} ตัว`, c: '#C2410C', sub: '' },
                    { l: 'ขายซากแล้ว', v: `${data.totalScrapSold.toLocaleString()} ตัว`, c: 'var(--pm-blue)', sub: data.totalScrapDiscarded > 0 ? `ทิ้ง ${data.totalScrapDiscarded.toLocaleString()} ตัว` : '' },
                    { l: 'รายได้ขายซาก', v: `฿${data.totalScrapRevenue.toLocaleString()}`, c: 'var(--pm-ok)', sub: '' },
                  ].map(x => (
                    <div key={x.l} className="rounded-xl" style={{ padding: '10px 12px', background: '#F8FAFE', border: '1px solid #EEF2F8' }}>
                      <div className="pm-sub" style={{ fontSize: 13 }}>{x.l}</div>
                      <div className="pm-num" style={{ fontSize: 20, fontWeight: 700, color: x.c }}>{x.v}</div>
                      {x.sub && <div className="pm-sub">{x.sub}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5 : แยกตามสาขา */}
            {data.branchBreakdown.length > 0 && (
              <div>
                {toggleBtn(showBranchBreakdown, () => setShowBranchBreakdown(!showBranchBreakdown), <Building2 size={16} color="var(--pm-muted)" />, 'แยกตามสาขา')}
                {showBranchBreakdown && (
                  <div className="mt-2 overflow-x-auto">
                    <table className="pm-table">
                      <thead>
                        <tr>
                          <th>สาขา</th>
                          {group.pallets.length > 1 && group.pallets.map(palletId => (
                            <th key={palletId} className="pm-r">{PALLET_SHORT[palletId] || palletId}</th>
                          ))}
                          <th className="pm-r">รวม</th>
                        </tr>
                      </thead>
                      <tbody>
                        {OPERATION_BRANCHES.map(branch => {
                          const palletQtys = group.pallets.map(palletId => ({
                            palletId,
                            qty: (stock[branch.id as BranchId] as any)?.[palletId] || 0,
                          }));
                          const branchTotal = palletQtys.reduce((s, p) => s + p.qty, 0);
                          if (branchTotal === 0) return null;
                          return (
                            <tr key={branch.id}>
                              <td><b>{branch.name}</b></td>
                              {group.pallets.length > 1 && palletQtys.map(p => (
                                <td key={p.palletId} className="pm-r pm-num" style={{ color: p.qty > 0 ? 'var(--pm-ink)' : '#B5BED3' }}>{p.qty.toLocaleString()}</td>
                              ))}
                              <td className="pm-r"><b className="pm-num" style={{ color: branchTotal < 0 ? 'var(--pm-bad)' : 'var(--pm-ink)' }}>{branchTotal.toLocaleString()}</b></td>
                            </tr>
                          );
                        })}
                        {data.maintenanceQty > 0 && (
                          <tr>
                            <td><b style={{ color: 'var(--pm-bad)' }}>คลังซ่อมบำรุง</b></td>
                            {group.pallets.length > 1 && group.pallets.map(palletId => {
                              const qty = (stock['maintenance_stock'] as any)?.[palletId] || 0;
                              return <td key={palletId} className="pm-r pm-num" style={{ color: qty > 0 ? 'var(--pm-bad)' : '#B5BED3' }}>{qty.toLocaleString()}</td>;
                            })}
                            <td className="pm-r"><span className="pm-pill pm-p-bad pm-num">{data.maintenanceQty.toLocaleString()}</span></td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

const PalletReportTab: React.FC<PalletReportTabProps> = ({ stock, transactions }) => {
  const summary = useMemo(() => {
    let totalConfirmed = 0;
    let totalPending = 0;
    PALLET_TYPES.forEach(pt => {
      BRANCHES.forEach(branch => {
        totalConfirmed += (stock[branch.id as BranchId] as any)?.[pt.id] || 0;
      });
    });
    transactions.forEach(t => {
      if (t.status === 'PENDING' && !t.difKind) {
        totalPending += t.qty;
      }
    });
    return { totalAll: totalConfirmed + totalPending, totalConfirmed, totalPending };
  }, [stock, transactions]);

  return (
    <div className="pm-page space-y-4">
      {/* หัวหน้า */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--pm-navy)' }}>รายงานพาเลท</h1>
          <p className="pm-sub" style={{ fontSize: 14 }}>สรุปสถานะพาเลทแยกตามชนิด สาขา และคู่ค้า</p>
        </div>
        <div className="pm-card flex items-center gap-3" style={{ padding: '12px 16px' }}>
          <div className="pm-ic-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', flex: 'none' }}><TrendingUp size={20} /></div>
          <div>
            <div className="pm-sub" style={{ fontSize: 13 }}>รวมพาเลททุกชนิด</div>
            <div className="pm-num" style={{ fontSize: 24, fontWeight: 700, color: 'var(--pm-ink)', lineHeight: 1.2 }}>{summary.totalAll.toLocaleString()} <span className="pm-sub" style={{ fontSize: 14 }}>ตัว</span></div>
            <div className="flex flex-wrap gap-1.5 mt-1">
              <span className="pm-pill" style={{ background: '#F3F6FB', color: 'var(--pm-muted)', fontSize: 12, padding: '1px 8px' }}>ในสาขา {summary.totalConfirmed.toLocaleString()}</span>
              {summary.totalPending > 0 && <span className="pm-pill pm-p-warn" style={{ fontSize: 12, padding: '1px 8px' }}>บนรถ {summary.totalPending.toLocaleString()}</span>}
            </div>
          </div>
        </div>
      </div>

      {/* คำอธิบาย */}
      <div className="pm-card flex flex-wrap gap-x-5 gap-y-2" style={{ padding: '12px 16px', fontSize: 13, color: 'var(--pm-muted)' }}>
        <span className="flex items-center gap-1.5"><CheckCircle size={14} color="var(--pm-ok)" /> พร้อมใช้ = ยอดในคลังสาขา (ไม่รวมระหว่างทาง)</span>
        <span className="flex items-center gap-1.5"><Clock size={14} color="var(--pm-warn)" /> ระหว่างทาง = ส่งแล้ว รอปลายทางรับ</span>
        <span className="flex items-center gap-1.5"><Wrench size={14} color="var(--pm-bad)" /> รอซ่อม = คลังซ่อมบำรุง</span>
        <span className="flex items-center gap-1.5"><Users size={14} color="var(--pm-blue)" /> ยืมจากลูกค้า = ยอดคงค้างกับลูกค้า (ไม่มีค่าเช่า)</span>
      </div>

      {/* รายงานแต่ละชนิด */}
      {PALLET_GROUPS.map(group => (
        <PalletGroupReport
          key={group.id}
          group={group}
          stock={stock}
          transactions={transactions}
        />
      ))}
    </div>
  );
};

export default PalletReportTab;
