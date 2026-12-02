import React, { useEffect, useMemo, useState } from 'react';
import {
    LayoutDashboard, Wrench, Settings, LogOut, ArrowDownToLine, Send, CircleAlert, PackagePlus,
    ChevronRight, ChevronDown, Boxes, List, FileBarChart2, Warehouse, History, ScanLine, Camera,
} from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { User, BranchId, Stock, Transaction } from '../../types';
import { BRANCHES } from '../../constants';
import { bangkokDate } from '../../utils/ledger';
import { PALLET_DOT, PALLET_SHORT, PALLET_ORDER, placeName, placeShort } from '../../utils/palletUi';
import type { MovementJob } from '../movements/MovementTab';
import * as firebaseService from '../../services/firebase';
import { ShieldCheck, Clock, Hand, ListChecks, Inbox, TriangleAlert } from 'lucide-react';

type Tab = 'dashboard' | 'inventory' | 'record' | 'maintenance' | 'settings' | 'analytics' | 'history' | 'home' | 'report';

interface HomePageProps {
    currentUser: User | null;
    selectedBranch: BranchId | 'ALL';
    stock: Stock;
    transactions: Transaction[];
    onNavigate: (tab: Tab) => void;
    onLogout: () => void;
    openLogin: () => void;
    canViewAll?: boolean;
    setSelectedBranch?: (b: BranchId | 'ALL') => void;
    onScan?: () => void;
    onJob?: (job: MovementJob) => void;
}

const DAY = 24 * 3600 * 1000;
const fmt = (n: number) => n.toLocaleString('en-US');

/**
 * หน้าแรก (แบบ M1 มือถือ · W1 จอใหญ่) — ธีมเดียวทั้งระบบตามโลโก้ (D9)
 *   ช่องสแกน · การ์ดงานพร้อมตัวเลข (กดแล้วไปทำงานนั้นทันที) · ยอดในสาขา · เมนู · เอกสารล่าสุด
 *   ตัวเลขทั้งหมดคำนวณจากข้อมูลจริงที่หน้าแม่ส่งมา
 */
const HomePage: React.FC<HomePageProps> = ({ currentUser, selectedBranch, stock, transactions, onNavigate, onLogout, canViewAll, setSelectedBranch, onScan, onJob }) => {
    const isAll = selectedBranch === 'ALL';
    const isAdmin = currentUser?.role === 'ADMIN';
    const canMaintenance = isAdmin || currentUser?.branchId === 'hub_nw' || currentUser?.branchId === 'maintenance_stock';
    const inScope = (id: string) => (isAll ? BRANCHES.some(b => b.id === id) : id === selectedBranch);

    const stockByType = useMemo(() => {
        const out: Record<string, number> = {};
        Object.entries(stock || {}).forEach(([b, row]) => {
            if (!inScope(b)) return;
            Object.entries(row || {}).forEach(([p, q]) => { out[p] = (out[p] || 0) + (Number(q) || 0); });
        });
        return out;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stock, selectedBranch]);

    const tasks = useMemo(() => {
        const now = Date.now();
        const today = bangkokDate();
        const key = (t: Transaction) => `${t.docNo}|${t.date}|${t.source}|${t.dest}`;
        const incoming = new Set<string>(), outgoing = new Set<string>(), late = new Set<string>(), recvToday = new Set<string>();
        let openDiff = 0;
        transactions.forEach(t => {
            if (!t) return;
            if (t.difKind && t.difStatus === 'OPEN' && (inScope(t.difFrom || '') || inScope(t.difTo || ''))) openDiff++;
            if (t.difKind) return;
            if (t.status === 'COMPLETED' && t.receivedAt && inScope(t.dest) && bangkokDate(Date.parse(t.receivedAt)) === today) recvToday.add(key(t));
            if (t.status !== 'PENDING') return;
            if (inScope(t.dest)) incoming.add(key(t));
            if (inScope(t.source)) {
                outgoing.add(key(t));
                if (now - Date.parse(t.createdAt || t.date) > DAY) late.add(key(t));
            }
        });
        return { incoming: incoming.size, outgoing: outgoing.size, late: late.size, recvToday: recvToday.size, openDiff };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [transactions, selectedBranch]);

    const recent = useMemo(() => {
        const seen = new Map<string, Transaction[]>();
        [...transactions].filter(t => t && t.status !== 'CANCELLED' && (t.type === 'IN' || t.type === 'OUT') && !t.difKind
            && (inScope(t.source) || inScope(t.dest)))
            .sort((a, b) => b.id - a.id)
            .forEach(t => {
                const k = `${t.docNo}|${t.date}|${t.source}|${t.dest}`;
                if (!seen.has(k)) { if (seen.size >= 5) return; seen.set(k, []); }
                seen.get(k)!.push(t);
            });
        return [...seen.values()];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [transactions, selectedBranch]);

    // ผลตรวจยอดกับประวัติทุกคืน (api/cron/ledger-check) — ยังไม่เคยรัน = แสดงว่ายังไม่มีผล ไม่เดาตัวเลข
    const [ledger, setLedger] = useState<any>(null);
    useEffect(() => {
        const off = firebaseService.subscribeToPath('audit/ledgerCheck/latest', setLedger);
        return () => { try { (off as any)?.(); } catch { /* */ } };
    }, []);
    const ledgerBad = (ledger?.diffs || []).filter((d: any) => isAll || d.branchId === selectedBranch).length;
    const ledgerCells = isAll ? (ledger?.cells || 0) : PALLET_ORDER.length;

    const today = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const scopeName = isAll ? 'ทุกสาขา' : placeName(selectedBranch);

    const job = (j: MovementJob) => {
        if (isAll && j !== 'hub') {
            Swal.fire({ icon: 'info', title: 'เลือกสาขาก่อน', text: 'กดชิปสาขาด้านบน แล้วเลือกสาขาที่จะทำรายการ', confirmButtonColor: '#0A4FE0' });
            return;
        }
        onJob?.(j);
    };

    const shortcuts: { tab: Tab; label: string; icon: React.ElementType; show?: boolean }[] = [
        { tab: 'inventory', label: 'ยอดคงเหลือ', icon: Boxes },
        { tab: 'history', label: 'เอกสาร / ประวัติ', icon: List },
        { tab: 'dashboard', label: 'แดชบอร์ด', icon: LayoutDashboard },
        { tab: 'report', label: 'รายงานพาเลท', icon: FileBarChart2 },
        { tab: 'maintenance', label: 'ซ่อมบำรุง', icon: Wrench, show: canMaintenance },
        { tab: 'settings', label: 'ตั้งค่าระบบ', icon: Settings, show: isAdmin },
    ];

    return (
        <div className="pm-page max-w-[1300px] mx-auto">
            {/* ส่วนหัวมือถือ (แบบ M1) — จอใหญ่ใช้แถบบน + แถบซ้ายของระบบ (แบบ W1) */}
            <header className="pm-mhead md:hidden" style={{ margin: '-16px -16px 14px' }}>
                <div className="px-4 pt-4 pb-6">
                    <div className="flex items-center gap-3">
                        {/* โลโก้บนกล่องขาวเสมอ (บนพื้นน้ำเงินตัว NEO จะกลืน) */}
                        <div className="bg-white rounded-xl px-2.5 py-1.5 shadow-sm">
                            <img src="/brand/neo-siam-logo.png" alt="NEO SIAM Logistics & Transport" className="h-9 md:h-11 w-auto" draggable={false} />
                        </div>
                        <div className="text-[13px] leading-tight text-white font-medium">ระบบ<br />บริหารพาเลท</div>
                        <div className="flex-1" />
                        <button type="button" onClick={onLogout} className="w-11 h-11 rounded-full bg-white/15 grid place-items-center cursor-pointer" title="ออกจากระบบ" aria-label="ออกจากระบบ">
                            <LogOut size={20} />
                        </button>
                    </div>
                    <div className="mt-4 text-[22px] md:text-3xl font-semibold">สวัสดี, {currentUser?.name || currentUser?.username}</div>
                    <div className="mt-1 text-sm text-[#C9D3EE]">{today}</div>
                    {canViewAll && setSelectedBranch ? (
                        <label className="mt-3 relative inline-flex items-center bg-white/15 rounded-full pl-3 pr-8 py-1.5 text-[14px] cursor-pointer">
                            <Warehouse size={16} className="mr-1.5" />
                            <select
                                value={selectedBranch}
                                onChange={e => setSelectedBranch(e.target.value as BranchId | 'ALL')}
                                className="appearance-none bg-transparent text-white font-medium outline-none cursor-pointer"
                                aria-label="เลือกสาขา"
                            >
                                <option value="ALL" className="text-slate-900">ทุกสาขา</option>
                                {BRANCHES.map(b => <option key={b.id} value={b.id} className="text-slate-900">{b.name}</option>)}
                            </select>
                            <ChevronDown size={16} className="absolute right-2.5 pointer-events-none" />
                        </label>
                    ) : (
                        <div className="mt-3 inline-flex items-center gap-1.5 bg-white/15 rounded-full px-3 py-1.5 text-[14px]">
                            <Warehouse size={16} /> {scopeName}
                        </div>
                    )}
                </div>
            </header>

            <main className="space-y-3 md:space-y-5">
                {/* จอใหญ่ : หัวเรื่อง + ยอดแยกชนิด (แบบ W1) */}
                <div className="hidden md:block">
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginBottom: 14 }}>
                        <h1 style={{ fontSize: 26, fontWeight: 600, color: 'var(--pm-navy)' }}>สวัสดี {currentUser?.name || currentUser?.username}</h1>
                        <div className="pm-sub" style={{ fontSize: 14, paddingBottom: 4 }}>{today} · {scopeName}</div>
                    </div>
                    <div className="grid grid-cols-7 gap-3">
                        {PALLET_ORDER.map(p => (
                            <div key={p} className="pm-card" style={{ padding: '12px 14px', borderTop: `4px solid ${PALLET_DOT[p]}` }}>
                                <div className="pm-sub" style={{ fontSize: 13 }}>{PALLET_SHORT[p]}</div>
                                <div className="pm-num" style={{ fontSize: 26, fontWeight: 700 }}>{fmt(stockByType[p] || 0)}</div>
                                <div className="pm-sub">ตัว</div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* ช่องสแกน (แบบ M1 · จอใหญ่สแกนจากแถบบน) */}
                <button type="button" className="pm-scanbar md:hidden" onClick={onScan}>
                    <ScanLine size={22} color="var(--pm-blue)" /> สแกน QR ใบโอน เพื่อรับของ
                    <span className="pm-cam"><Camera size={20} /></span>
                </button>

                {/* การ์ดงาน (แบบ M1) */}
                <div className="grid grid-cols-1 gap-3 md:hidden">
                    <button type="button" className="pm-card pm-task" onClick={() => job('receive')}>
                        <div className="pm-ic pm-ic-blue"><ArrowDownToLine size={28} /></div>
                        <div style={{ flex: 1 }}>
                            <h3>รับของเข้า</h3>
                            <div className="pm-stats">
                                <div>รอรับ<b className="pm-num" style={{ color: tasks.incoming ? 'var(--pm-warn)' : undefined }}>{tasks.incoming}</b></div>
                                <div>รับวันนี้<b className="pm-num" style={{ color: 'var(--pm-ok)' }}>{tasks.recvToday}</b></div>
                            </div>
                        </div>
                        <ChevronRight size={20} color="var(--pm-blue)" />
                    </button>
                    <button type="button" className="pm-card pm-task" onClick={() => job('send')}>
                        <div className="pm-ic pm-ic-blue"><Send size={28} /></div>
                        <div style={{ flex: 1 }}>
                            <h3>ส่งไปสาขาอื่น</h3>
                            <div className="pm-stats">
                                <div>รอปลายทางรับ<b className="pm-num">{tasks.outgoing}</b></div>
                                <div>ค้าง &gt; 24 ชม.<b className="pm-num" style={{ color: tasks.late ? 'var(--pm-bad)' : undefined }}>{tasks.late}</b></div>
                            </div>
                        </div>
                        <ChevronRight size={20} color="var(--pm-blue)" />
                    </button>
                    <button type="button" className="pm-card pm-task" onClick={() => job('partnerIn')}>
                        <div className="pm-ic pm-ic-gold"><PackagePlus size={28} /></div>
                        <div style={{ flex: 1 }}>
                            <h3>รับ / คืนคู่ค้า</h3>
                            <div className="pm-sub" style={{ fontSize: 13 }}>ซีโน่ · Loscam · ล่ำสูง · HI-Q ตามสิทธิ์สาขา</div>
                        </div>
                        <ChevronRight size={20} color="var(--pm-blue)" />
                    </button>
                    <button type="button" className="pm-card pm-task" onClick={() => job('hub')}>
                        <div className="pm-ic pm-ic-warn"><CircleAlert size={28} /></div>
                        <div style={{ flex: 1 }}>
                            <h3>รอตรวจสอบ</h3>
                            <div className="pm-sub" style={{ fontSize: 13 }}>ส่วนขาด / เกิน / ผิดชนิด · {tasks.openDiff ? <b style={{ color: 'var(--pm-warn)' }}>{tasks.openDiff} รายการ</b> : 'ไม่มีค้าง'}</div>
                        </div>
                        <ChevronRight size={20} color="var(--pm-blue)" />
                    </button>
                </div>

                {/* ยอดในสาขา (แบบ M1 · จอใหญ่แสดงเป็นการ์ดด้านบนแล้ว) */}
                <div className="pm-card md:hidden" style={{ padding: '12px 14px' }}>
                    <div className="pm-sub" style={{ fontSize: 13, marginBottom: 8 }}>ยอดในสาขาตอนนี้ · {scopeName}</div>
                    <div className="pm-chips" style={{ gap: 6 }}>
                        {PALLET_ORDER.filter(p => stockByType[p]).map(p => (
                            <span key={p} className="pm-pill" style={{ background: '#F3F6FB', color: 'var(--pm-ink)' }}>
                                <i className="pm-dot" style={{ background: PALLET_DOT[p], width: 10, height: 10, borderRadius: 3 }} />
                                {PALLET_SHORT[p]} <b className="pm-num">{fmt(stockByType[p])}</b>
                            </span>
                        ))}
                        {PALLET_ORDER.every(p => !stockByType[p]) && <span className="pm-sub">ยังไม่มียอด</span>}
                    </div>
                </div>

                {/* จอใหญ่ : งานรอทำ 3 × 2 + ความถูกต้องของยอด (แบบ W1) */}
                <div className="hidden md:grid gap-4" style={{ gridTemplateColumns: '1.25fr 1fr' }}>
                    <div className="pm-card" style={{ padding: 16 }}>
                        <div className="pm-h" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}><Inbox size={18} /> งานรอทำ <span className="pm-sub" style={{ marginLeft: 'auto', fontSize: 13 }}>{scopeName}</span></div>
                        <div className="grid grid-cols-3 gap-3">
                            <button type="button" className="pm-tile" onClick={() => job('receive')}><ScanLine size={24} color="var(--pm-blue)" /><div><div className="pm-l">รอรับเข้า</div><div className="pm-v pm-num">{tasks.incoming}</div><div className="pm-sub">ใบโอนจากสาขาอื่น</div></div></button>
                            <button type="button" className="pm-tile" onClick={() => job('send')}><Send size={24} color="var(--pm-blue)" /><div><div className="pm-l">ส่งแล้ว รอปลายทางรับ</div><div className="pm-v pm-num">{tasks.outgoing}</div><div className="pm-sub">ใบ</div></div></button>
                            <button type="button" className={`pm-tile ${tasks.late ? 'pm-bad' : ''}`} onClick={() => job('send')}><Clock size={24} color={tasks.late ? 'var(--pm-bad)' : 'var(--pm-blue)'} /><div><div className="pm-l" style={tasks.late ? { color: 'var(--pm-bad)' } : undefined}>ค้างเกิน 24 ชม.</div><div className="pm-v pm-num" style={tasks.late ? { color: 'var(--pm-bad)' } : undefined}>{tasks.late}</div><div className="pm-sub">ตามให้ปลายทางกดรับ</div></div></button>
                            <button type="button" className={`pm-tile ${tasks.openDiff ? 'pm-warn' : ''}`} onClick={() => job('hub')}><CircleAlert size={24} color="var(--pm-warn)" /><div><div className="pm-l" style={{ color: 'var(--pm-warn)' }}>รอตรวจสอบ</div><div className="pm-v pm-num" style={{ color: 'var(--pm-warn)' }}>{tasks.openDiff}</div><div className="pm-sub">ส่วนขาด / เกิน / ผิดชนิด</div></div></button>
                            <button type="button" className="pm-tile pm-gold" onClick={() => job('requests')}><Hand size={24} color="#8A6200" /><div><div className="pm-l">ใบขอพาเลท</div><div className="pm-v" style={{ fontSize: 18, marginTop: 4 }}>เปิดดู ›</div><div className="pm-sub">ขอให้ส่ง / มาเก็บ</div></div></button>
                            <button type="button" className="pm-tile pm-ok" onClick={() => onNavigate('inventory')}><ListChecks size={24} color="var(--pm-ok)" /><div><div className="pm-l">รอบนับถัดไป</div><div className="pm-v" style={{ fontSize: 20 }}>26 ธ.ค. 69</div><div className="pm-sub">ตามแผน D3</div></div></button>
                        </div>
                    </div>
                    <div className="pm-card" style={{ padding: 16 }}>
                        <div className="pm-h" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}><ShieldCheck size={18} /> ความถูกต้องของยอด{isAll ? '' : ` ${placeShort(selectedBranch)}`}</div>
                        {!ledger ? (
                            <div className="pm-sub" style={{ fontSize: 14, lineHeight: 1.8 }}>ยังไม่มีผลตรวจ<br />ระบบเทียบยอดที่เก็บกับยอดคำนวณจากประวัติทุกรายการ ทุกคืน 02:00 น.<br />ผลแรกจะขึ้นหลังเปิดใช้การตรวจทุกคืน</div>
                        ) : (
                            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                                <div style={{ width: 118, height: 118, borderRadius: '50%', background: `conic-gradient(var(--pm-ok) 0 ${ledgerCells ? ((ledgerCells - ledgerBad) / ledgerCells) * 360 : 360}deg, var(--pm-bad) 0)`, display: 'grid', placeItems: 'center', flex: 'none' }}>
                                    <div style={{ width: 88, height: 88, borderRadius: '50%', background: '#fff', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
                                        <div><b style={{ fontSize: 22 }}>{ledgerCells - ledgerBad}/{ledgerCells}</b><div className="pm-sub" style={{ fontSize: 11 }}>ช่องตรงประวัติ</div></div>
                                    </div>
                                </div>
                                <div style={{ fontSize: 14, lineHeight: 1.8 }}>
                                    {ledgerBad ? <span className="pm-pill pm-p-bad"><TriangleAlert size={14} /> {ledgerBad} ช่องไม่ตรง</span> : <span className="pm-pill pm-p-ok">ตรงทุกช่อง</span>}<br />
                                    ตรวจล่าสุด {new Date(ledger.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} น.<br />
                                    <span className="pm-sub">เทียบยอดที่เก็บกับยอดคำนวณจากประวัติทุกรายการ</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* เมนูอื่น (มือถือ) */}
                <div className="grid grid-cols-3 gap-2.5 md:hidden">
                    {shortcuts.filter(s => s.show !== false).map(s => (
                        <button key={s.tab} type="button" onClick={() => onNavigate(s.tab)}
                            className="pm-card min-h-[86px] flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]">
                            <div className="w-10 h-10 rounded-xl pm-ic-blue grid place-items-center"><s.icon size={21} /></div>
                            <span className="text-[13px] font-medium text-center leading-tight px-1">{s.label}</span>
                        </button>
                    ))}
                </div>

                {/* จอใหญ่ : เอกสารล่าสุดแบบตาราง (แบบ W1) */}
                <div className="pm-card hidden md:block" style={{ padding: 16 }}>
                    <div className="flex items-center gap-2 mb-2">
                        <History size={18} color="var(--pm-navy)" /><div className="pm-h">เอกสารล่าสุด</div>
                        <button type="button" onClick={() => onNavigate('history')} className="ml-auto text-sm cursor-pointer" style={{ color: 'var(--pm-blue)' }}>ดูทั้งหมด ›</button>
                    </div>
                    <table className="pm-table">
                        <thead><tr><th>เลขที่</th><th>เวลา</th><th>จาก → ถึง</th><th>รายการ</th><th>ทะเบียนรถ</th><th>สถานะ</th></tr></thead>
                        <tbody>
                            {recent.map(rows => {
                                const t = rows[0];
                                const pending = t.status === 'PENDING';
                                return (
                                    <tr key={`${t.docNo}|${t.date}|${t.source}`}>
                                        <td><b>{t.docNo}</b></td>
                                        <td>{new Date(t.date).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                                        <td>{placeShort(t.source)} → {placeShort(t.dest)}</td>
                                        <td>{rows.map(r => <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginRight: 10 }}><i className="pm-dot" style={{ background: PALLET_DOT[r.palletId], width: 10, height: 10, borderRadius: 3 }} />{PALLET_SHORT[r.palletId]} <b className="pm-num">{r.qty}</b></span>)}</td>
                                        <td>{t.carRegistration || '-'}</td>
                                        <td><span className={`pm-pill ${pending ? 'pm-p-warn' : 'pm-p-ok'}`}>{pending ? 'รอปลายทางรับ' : 'รับแล้ว'}</span></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* เอกสารล่าสุด (มือถือ) */}
                <div className="pm-card md:hidden" style={{ padding: 14 }}>
                    <div className="flex items-center gap-2 mb-1">
                        <History size={18} color="var(--pm-navy)" />
                        <div className="pm-h">เอกสารล่าสุด</div>
                        <button type="button" onClick={() => onNavigate('history')} className="ml-auto text-sm cursor-pointer" style={{ color: 'var(--pm-blue)' }}>ดูทั้งหมด ›</button>
                    </div>
                    {recent.length === 0 ? (
                        <div className="pm-sub py-4 text-center">ยังไม่มีเอกสาร</div>
                    ) : recent.map(rows => {
                        const t = rows[0];
                        const pending = t.status === 'PENDING';
                        const when = new Date(t.date).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
                        return (
                            <div key={`${t.docNo}|${t.date}|${t.source}`} className="py-2.5" style={{ borderTop: '1px solid #F0F3F9' }}>
                                <div className="flex items-center gap-2">
                                    <b className="truncate">{t.docNo}</b>
                                    <span className={`ml-auto pm-pill ${pending ? 'pm-p-warn' : 'pm-p-ok'}`}>{pending ? 'รอปลายทางรับ' : 'เสร็จแล้ว'}</span>
                                </div>
                                <div className="pm-sub" style={{ fontSize: 13 }}>{when} น. · {placeShort(t.source)} → {placeShort(t.dest)}</div>
                                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-0.5 text-[13px]">
                                    {rows.map(r => (
                                        <span key={r.id} className="inline-flex items-center gap-1.5">
                                            <i className="pm-dot" style={{ background: PALLET_DOT[r.palletId], width: 10, height: 10, borderRadius: 3 }} />
                                            {PALLET_SHORT[r.palletId] || r.palletId} <b className="pm-num">{r.qty}</b>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </main>
        </div>
    );
};

export default HomePage;
