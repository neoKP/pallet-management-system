import React, { useMemo, useState } from 'react';
import { Send, ArrowDownToLine, Undo2, Warehouse, Wrench, FileText, CalendarDays, TriangleAlert, Minus, Plus } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { PalletId, BranchId } from '../../../types';
import { BRANCHES } from '../../../constants';
import { useStock } from '../../../contexts/StockContext';
import { useAuth } from '../../../contexts/AuthContext';
import { partnersForBranch, isPalletAllowedForPartner, checkMovement } from '../../../utils/movementRules';
import { bangkokDate, BACKDATE_LIMIT_DAYS } from '../../../utils/ledger';
import { PALLET_DOT, PALLET_SHORT, PALLET_ORDER, placeShort, placeName } from '../../../utils/palletUi';
import Stepper from '../../pm/Stepper';
import VehicleChip, { VehicleInfo, saveLastVehicle } from '../../pm/VehicleChip';
import ActorChip from '../ActorChip';
import SuccessCard from './SuccessCard';

export type SendMode = 'branch' | 'partnerIn' | 'partnerOut';

const COPY: Record<SendMode, { to: string; btn: string; done: string; icon: React.ElementType }> = {
    branch: { to: 'ส่งไปที่', btn: 'บันทึกส่ง', done: 'บันทึกส่งเรียบร้อย', icon: Send },
    partnerIn: { to: 'รับจากคู่ค้า', btn: 'บันทึกรับ', done: 'บันทึกรับจากคู่ค้าเรียบร้อย', icon: ArrowDownToLine },
    partnerOut: { to: 'คืนให้คู่ค้า', btn: 'บันทึกคืน', done: 'บันทึกคืนคู่ค้าเรียบร้อย', icon: Undo2 },
};

/** ชื่อย่อบนชิปมือถือ (แบบ M3) */
const CODE: Record<string, string> = { hub_nw: 'NW', plk: 'PLK', kpp: 'KPP', cm: 'CM', ms: 'MS', cri: 'CRI', sai3: 'สาย 3', maintenance_stock: 'คลังซ่อม' };
/** ปลายทางที่ไม่แสดง : EKP เลิกใช้แล้ว (D6 ซ่อนจากฟอร์ม) · คลังซากรับของผ่านงานซ่อมเท่านั้น */
const HIDDEN_DEST = ['ekp', 'scrap_stock'];

interface Props { branch: BranchId; mode: SendMode; onDone: () => void }

/**
 * ส่งไปสาขาอื่น / รับจากคู่ค้า / คืนคู่ค้า (แบบ M3 มือถือ · W2 จอใหญ่)
 *   มือถือ : ชิปปลายทาง → แถวบวก / ลบ (เห็นยอดที่มี) → ชิปรถ → แถบบันทึกติดล่างพร้อมยอดรวม
 *   จอใหญ่ : การ์ดปลายทาง + รถ + ผู้ทำ → ตาราง มีอยู่ / จำนวนส่ง / เหลือหลังส่ง → สรุปด้านขวา
 *   ตัวเลือกมาจากทะเบียนกติกาเดียว (utils/movementRules.ts) · บันทึกผ่าน addMovementBatch เดิม
 */
const SendJob: React.FC<Props> = ({ branch, mode, onDone }) => {
    const { stock, addMovementBatch } = useStock();
    const { currentUser } = useAuth();
    const isAdmin = currentUser?.role === 'ADMIN';
    const copy = COPY[mode];

    const targets = useMemo(() => {
        if (mode === 'branch') return BRANCHES.filter(b => b.id !== branch && !HIDDEN_DEST.includes(b.id)).map(b => b.id as string);
        return partnersForBranch(branch, mode === 'partnerIn' ? 'IN' : 'OUT').map(p => p.id);
    }, [branch, mode]);

    const [target, setTarget] = useState<string>('');
    const [qty, setQty] = useState<Record<string, number>>({});
    const [vehicle, setVehicle] = useState<VehicleInfo>({ carRegistration: '', vehicleType: '', driverName: '', transportCompany: '' });
    const [refNo, setRefNo] = useState('');
    const [note, setNote] = useState('');
    const [showMore, setShowMore] = useState(mode !== 'branch');
    const [docDate, setDocDateRaw] = useState(bangkokDate());
    const dateTouched = React.useRef(false);
    const setDocDate = (d: string) => { dateTouched.current = true; setDocDateRaw(d); };
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState<{ docNo: string; detail: string } | null>(null);

    const outgoing = mode !== 'partnerIn';
    const have = (p: PalletId) => Number((stock as any)?.[branch]?.[p]) || 0;
    const pallets = useMemo(() => {
        if (mode === 'branch') return PALLET_ORDER;
        if (!target) return PALLET_ORDER.filter(p => targets.some(t => isPalletAllowedForPartner(t, p)));
        return PALLET_ORDER.filter(p => isPalletAllowedForPartner(target, p));
    }, [mode, target, targets]);

    const items = pallets.map(p => ({ palletId: p, qty: qty[p] || 0 })).filter(i => i.qty > 0);
    const total = items.reduce((a, i) => a + i.qty, 0);
    const over = outgoing ? items.find(i => i.qty > have(i.palletId)) : undefined;
    const source = mode === 'partnerIn' ? target : branch;
    const dest = mode === 'partnerIn' ? branch : target;
    const ruleError = target && items.length ? checkMovement({ source, dest, palletIds: items.map(i => i.palletId) }) : null;
    const setQ = (p: PalletId, n: number) => setQty(q => ({ ...q, [p]: n }));

    const pick = (t: string) => {
        setTarget(t);
        // เปลี่ยนคู่ค้า : ล้างจำนวนของชนิดที่คู่ค้ารายใหม่ไม่ใช้
        if (mode !== 'branch') setQty(q => Object.fromEntries(Object.entries(q).filter(([p]) => isPalletAllowedForPartner(t, p as PalletId))));
    };

    const save = async () => {
        if (busy) return;
        if (!target) { Swal.fire({ icon: 'warning', title: mode === 'branch' ? 'กรุณาเลือกปลายทาง' : 'กรุณาเลือกคู่ค้า', confirmButtonColor: '#0A4FE0' }); return; }
        if (!items.length) { Swal.fire({ icon: 'warning', title: 'กรุณาใส่จำนวนอย่างน้อย 1 ชนิด', confirmButtonColor: '#0A4FE0' }); return; }
        if (over) { Swal.fire({ icon: 'error', title: 'ของไม่พอ', text: `${PALLET_SHORT[over.palletId]} มี ${have(over.palletId)} แต่ใส่ ${over.qty}` }); return; }
        if (ruleError) { Swal.fire({ icon: 'error', title: 'ทำรายการนี้ไม่ได้', text: ruleError }); return; }
        try {
            setBusy(true);
            const docNo = await addMovementBatch({
                type: mode === 'partnerIn' ? 'IN' : 'OUT', source, dest, items, date: dateTouched.current ? docDate : bangkokDate(),
                ...vehicle, referenceDocNo: refNo.trim(), note: note.trim(),
            });
            if (!docNo) return;
            saveLastVehicle(branch, vehicle);
            const detail = `${placeShort(source)} → ${placeShort(dest)} · ${total} ตัว${vehicle.carRegistration ? ` · ${vehicle.carRegistration}` : ''}`;
            setDone({ docNo, detail });
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: e?.message || 'กรุณาลองใหม่' });
        } finally {
            setBusy(false);
        }
    };

    if (done) {
        return <SuccessCard title={copy.done} docNo={done.docNo} detail={done.detail} showQr={mode === 'branch'} doneLabel="กลับหน้าแรก"
            onDone={() => { setDone(null); setQty({}); setRefNo(''); setNote(''); onDone(); }} />;
    }

    const minDate = bangkokDate(Date.now() - (isAdmin ? BACKDATE_LIMIT_DAYS.ADMIN : 0) * 86400000);
    const btnText = busy ? 'กำลังบันทึก…' : copy.btn;

    return (
        <div className="lg:grid lg:grid-cols-[1fr_340px] lg:gap-4 lg:items-start">
            <div className="space-y-3">
                {/* ปลายทาง + รถ + ผู้ทำ */}
                <div className="pm-lgcard">
                    <div className="pm-label"><span className="hidden lg:inline">1. </span>{copy.to}</div>
                    {targets.length === 0 ? (
                        <div className="pm-sub" style={{ fontSize: 14 }}>สาขานี้ไม่มีคู่ค้าที่ทำรายการทิศนี้ได้ (ตามทะเบียนกติกา)</div>
                    ) : (
                        <div className="grid grid-cols-3 gap-2 lg:flex lg:flex-wrap">
                            {targets.map(t => (
                                <button key={t} type="button" className={`pm-chip ${target === t ? 'pm-on' : ''}`} onClick={() => pick(t)}>
                                    {mode === 'branch' ? (
                                        <>
                                            <span className="hidden lg:inline-flex">{t === 'maintenance_stock' ? <Wrench size={16} /> : <Warehouse size={16} />}</span>
                                            <span className="lg:hidden">{CODE[t] || placeShort(t)}</span>
                                            <span className="hidden lg:inline">{placeShort(t)}</span>
                                        </>
                                    ) : placeShort(t)}
                                </button>
                            ))}
                        </div>
                    )}
                    {/* จอใหญ่ : รถ + ผู้ทำ ในการ์ดเดียวกัน (แบบ W2) */}
                    <div className="hidden lg:grid grid-cols-2 gap-3 mt-4">
                        <div><div className="pm-label">2. รถ (จำค่าล่าสุดของสาขา)</div><VehicleChip branch={branch} value={vehicle} onChange={setVehicle} /></div>
                        <ActorChip label="3. ผู้ทำรายการ" />
                    </div>
                </div>

                {/* มือถือ : แถวบวก / ลบ (แบบ M3) */}
                <div className="pm-card lg:hidden">
                    {pallets.map(p => {
                        const v = qty[p] || 0;
                        const bad = outgoing && v > have(p);
                        return (
                            <div key={p} className="pm-line">
                                <i className="pm-dot" style={{ background: PALLET_DOT[p] }} />
                                <div style={{ minWidth: 0 }}>
                                    <div className="pm-nm">{PALLET_SHORT[p]}</div>
                                    {outgoing && <div className="pm-sub" style={bad ? { color: 'var(--pm-bad)', fontWeight: 600 } : undefined}>มี {have(p).toLocaleString('en-US')}</div>}
                                </div>
                                <Stepper label={PALLET_SHORT[p]} value={v} tone={bad ? 'bad' : undefined} onChange={n => setQ(p, n)} />
                            </div>
                        );
                    })}
                </div>

                {/* จอใหญ่ : ตาราง (แบบ W2) */}
                <div className="pm-card hidden lg:block" style={{ padding: 16 }}>
                    <div className="pm-label">4. จำนวน{mode === 'partnerIn' ? 'ที่รับ' : 'ที่ส่ง'}</div>
                    <table className="pm-table">
                        <thead><tr><th>ชนิด</th>{outgoing && <th className="pm-r">มีอยู่</th>}<th style={{ textAlign: 'center' }}>จำนวน</th>{outgoing && <th className="pm-r">เหลือหลังส่ง</th>}</tr></thead>
                        <tbody>
                            {pallets.map(p => {
                                const v = qty[p] || 0;
                                const bad = outgoing && v > have(p);
                                return (
                                    <tr key={p}>
                                        <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><i className="pm-dot" style={{ background: PALLET_DOT[p] }} /><b>{PALLET_SHORT[p]}</b></span></td>
                                        {outgoing && <td className="pm-r pm-num">{have(p).toLocaleString('en-US')}</td>}
                                        <td><div style={{ display: 'flex', justifyContent: 'center' }}>
                                            <div className="pm-stepper" style={{ margin: 0 }}>
                                                <button type="button" aria-label={`ลด ${PALLET_SHORT[p]}`} disabled={v <= 0} onClick={() => setQ(p, Math.max(0, v - 1))}><Minus size={18} /></button>
                                                <input className={`pm-num ${bad ? 'pm-bad' : v ? 'pm-on' : ''}`} inputMode="numeric" aria-label={`จำนวน ${PALLET_SHORT[p]} (ตาราง)`} value={v || ''} placeholder="0"
                                                    onFocus={e => e.currentTarget.select()} onChange={e => setQ(p, Math.min(99999, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)))} />
                                                <button type="button" className="pm-plus" aria-label={`เพิ่ม ${PALLET_SHORT[p]}`} onClick={() => setQ(p, v + 1)}><Plus size={18} /></button>
                                            </div>
                                        </div></td>
                                        {outgoing && <td className="pm-r pm-num" style={v ? { fontWeight: 600, color: bad ? 'var(--pm-bad)' : 'var(--pm-blue)' } : { color: 'var(--pm-muted)' }}>{(have(p) - v).toLocaleString('en-US')}</td>}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {outgoing && (
                        <div className="pm-notice" style={{ background: 'var(--pm-bad-soft)', color: 'var(--pm-bad)', marginTop: 10 }}>
                            <TriangleAlert size={18} style={{ flex: 'none' }} /> ถ้าใส่เกินที่มี ช่องจะเป็นสีแดงและบันทึกไม่ได้ — ระบบตรวจกับยอดสด ณ วินาทีที่บันทึกอีกครั้ง
                        </div>
                    )}
                </div>

                {/* มือถือ : ชิปรถ (แบบ M3) */}
                <div className="lg:hidden"><VehicleChip branch={branch} value={vehicle} onChange={setVehicle} /></div>

                {/* เลขอ้างอิง / หมายเหตุ / วันที่ (ไม่อยู่ในแบบ แต่จำเป็น : คู่ค้าต้องมีเลขใบคุม · Admin ลงย้อนหลังได้) */}
                {!showMore ? (
                    <button type="button" className="pm-sub" style={{ background: 'none', border: 0, color: 'var(--pm-blue)', fontSize: 14, cursor: 'pointer' }} onClick={() => setShowMore(true)}>+ เลขอ้างอิง / หมายเหตุ{isAdmin ? ' / วันที่' : ''}</button>
                ) : (
                    <div className="pm-lgcard" style={{ display: 'grid', gridTemplateColumns: isAdmin ? 'repeat(auto-fit, minmax(200px, 1fr))' : '1fr', gap: 10 }}>
                        <div>
                            <div className="pm-label">{mode === 'branch' ? 'เลขที่อ้างอิง (ไม่บังคับ)' : 'เลขใบคุมพาเลท / ECD'}</div>
                            <input className="pm-chip" style={{ width: '100%', justifyContent: 'flex-start', cursor: 'text' }} maxLength={50}
                                value={refNo} onChange={e => setRefNo(e.target.value)} placeholder="เช่น เลขใบคุมพาเลท" />
                        </div>
                        <div>
                            <div className="pm-label">หมายเหตุ (ไม่บังคับ)</div>
                            <input className="pm-chip" style={{ width: '100%', justifyContent: 'flex-start', cursor: 'text' }} maxLength={300}
                                value={note} onChange={e => setNote(e.target.value)} placeholder="เช่น ของตามใบขอ" />
                        </div>
                        {isAdmin && (
                            <div>
                                <div className="pm-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CalendarDays size={14} /> วันที่เอกสาร (ย้อนได้ 7 วัน)</div>
                                <input type="date" className="pm-chip" style={{ width: '100%', cursor: 'text' }} value={docDate} min={minDate} max={bangkokDate()} onChange={e => setDocDate(e.target.value)} />
                            </div>
                        )}
                    </div>
                )}

                {ruleError && <div className="pm-notice" style={{ background: 'var(--pm-bad-soft)', color: 'var(--pm-bad)' }}>{ruleError}</div>}

                {/* มือถือ : แถบบันทึกติดล่าง (แบบ M3) */}
                <div className="pm-bottombar-space lg:hidden" />
                <div className="pm-bottombar lg:hidden">
                    <div className="pm-sub" style={{ fontSize: 13 }}>รวม<br /><b style={{ fontSize: 20, color: 'var(--pm-ink)' }} className="pm-num">{total} ตัว</b></div>
                    <button type="button" className="pm-btn pm-btn-primary" style={{ flex: 1, fontSize: 17 }} disabled={busy} onClick={save}>
                        <copy.icon size={20} /> {btnText}{target && !busy ? ` → ${CODE[target] || placeShort(target)}` : ''}
                    </button>
                </div>
            </div>

            {/* จอใหญ่ : สรุปด้านขวา (แบบ W2) */}
            <div className="hidden lg:block lg:sticky lg:top-24">
                <div className="pm-card" style={{ padding: 18 }}>
                    <div className="pm-h" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} /> สรุปก่อนบันทึก</div>
                    <div style={{ fontSize: 14, lineHeight: 2, marginTop: 6 }}>จาก <b>{source ? placeName(source) : '-'}</b> → <b>{dest ? placeName(dest) : '-'}</b>
                        {vehicle.carRegistration && <><br />รถ {vehicle.carRegistration}</>}</div>
                    <div style={{ borderTop: '1px dashed var(--pm-line)', margin: '8px 0', paddingTop: 8 }}>
                        {items.length === 0 && <div className="pm-sub">ยังไม่ได้ใส่จำนวน</div>}
                        {items.map(i => (
                            <div key={i.palletId} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 15 }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><i className="pm-dot" style={{ background: PALLET_DOT[i.palletId] }} />{PALLET_SHORT[i.palletId]}</span>
                                <b className="pm-num">{i.qty}</b>
                            </div>
                        ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18, fontWeight: 700, borderTop: '1px solid var(--pm-line)', paddingTop: 10 }}>
                        <span>รวม</span><span className="pm-num">{total} ตัว</span>
                    </div>
                    <button type="button" className="pm-btn pm-btn-primary" style={{ width: '100%', marginTop: 16, fontSize: 18 }} disabled={busy} onClick={save}>
                        <copy.icon size={20} /> {btnText}
                    </button>
                    <div className="pm-sub" style={{ marginTop: 10, lineHeight: 1.7 }}>
                        • เลขใบออกตอนบันทึก (ไม่ซ้ำ)<br />• ปุ่มล็อกจนบันทึกเสร็จจริง · กดซ้ำไม่ได้
                        {mode === 'branch' && <><br />• ปลายทางไม่รับภายใน 24 ชม. → แจ้งเตือนทั้งสองสาขา</>}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SendJob;
