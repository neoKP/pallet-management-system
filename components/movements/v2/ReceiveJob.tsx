import React, { useMemo, useState } from 'react';
import { Warehouse, Truck, TriangleAlert, Plus, ChevronRight, Inbox, ScanLine, CircleCheck } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { Transaction, PalletId } from '../../../types';
import { useStock } from '../../../contexts/StockContext';
import { PALLET_DOT, PALLET_SHORT, PALLET_ORDER, placeName, thaiDateTime } from '../../../utils/palletUi';
import Stepper from '../../pm/Stepper';
import SuccessCard from './SuccessCard';
import ActorChip from '../ActorChip';

type Line = { key: string; id: number; palletId: PalletId; sent: number; qty: number };

const REASONS = ['ยังไม่ทราบ', 'ชำรุด', 'ผิดชนิด', 'ต้นทางนับผิด'];

/** เอกสารรอรับของสาขา (ใบเดียว = เลข + เวลาสร้าง + ต้นทาง + ปลายทาง) */
export const pendingDocsFor = (transactions: Transaction[], branch: string): Transaction[][] => {
    const groups = new Map<string, Transaction[]>();
    transactions.forEach(t => {
        if (!t || t.status !== 'PENDING' || t.difKind || t.dest !== branch) return;
        const k = `${t.docNo}|${t.date}|${t.source}|${t.dest}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(t);
    });
    return [...groups.values()].sort((a, b) => b[0].id - a[0].id);
};

interface Props { branch: string; onScan: () => void; onDone: () => void; onHome?: () => void; setTitle: (t: string) => void; backRef?: React.MutableRefObject<(() => boolean) | null> }

/**
 * รับของเข้า (แบบ M2)
 *   รายการใบรอรับ → แตะใบ → ใส่จำนวนที่รับจริงต่อชนิด → ยืนยัน
 *   ขาด / เกิน / ผิดชนิด → ระบบส่งไป "รอตรวจสอบ" (ไม่คืนต้นทางเอง) ผ่านคำสั่งบันทึกเดิมที่ตรวจแล้ว
 */
const ReceiveJob: React.FC<Props> = ({ branch, onScan, onDone, onHome, setTitle, backRef }) => {
    const { transactions, confirmTransactionsBatch } = useStock();
    const docs = useMemo(() => pendingDocsFor(transactions, branch), [transactions, branch]);
    const [open, setOpen] = useState<Transaction[] | null>(null);
    const [lines, setLines] = useState<Line[]>([]);
    const [reason, setReason] = useState('ยังไม่ทราบ');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState<{ docNo: string; detail: string } | null>(null);

    const start = (rows: Transaction[]) => {
        setOpen(rows);
        setLines(rows.map(r => ({ key: String(r.id), id: r.id, palletId: r.palletId, sent: r.qty, qty: r.qty })));
        setReason('ยังไม่ทราบ');
        setTitle(`รับของเข้า`);
    };

    const back = () => { setOpen(null); setTitle('รับของเข้า'); };
    // ปุ่ม "กลับ" บนหัวหน้า : อยู่ในใบ = กลับไปรายการใบรอรับ
    if (backRef) backRef.current = open ? () => { back(); return true; } : null;

    // ผลต่างรายชนิด (ใช้ทั้งแสดงผล และตรงกับวิธีที่คำสั่งบันทึกคิด)
    const diff = useMemo(() => {
        const sent = new Map<PalletId, number>(), recv = new Map<PalletId, number>();
        lines.forEach(l => {
            if (l.sent) sent.set(l.palletId, (sent.get(l.palletId) || 0) + l.sent);
            recv.set(l.palletId, (recv.get(l.palletId) || 0) + l.qty);
        });
        const out: { palletId: PalletId; d: number }[] = [];
        new Set([...sent.keys(), ...recv.keys()]).forEach(p => {
            const d = (recv.get(p) || 0) - (sent.get(p) || 0);
            if (d) out.push({ palletId: p, d });
        });
        return out;
    }, [lines]);
    const sentTotal = lines.reduce((a, l) => a + l.sent, 0);
    const recvTotal = lines.reduce((a, l) => a + l.qty, 0);

    const addType = async () => {
        const used = new Set(lines.map(l => l.palletId));
        const opts = PALLET_ORDER.filter(p => !used.has(p));
        if (!opts.length) return;
        const { value } = await Swal.fire({
            title: 'ได้รับชนิดอื่นที่ไม่ได้อยู่ในใบ',
            input: 'select',
            inputOptions: Object.fromEntries(opts.map(p => [p, PALLET_SHORT[p]])),
            inputPlaceholder: 'เลือกชนิดที่ได้รับจริง',
            showCancelButton: true, confirmButtonText: 'เพิ่ม', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#0A4FE0',
            inputValidator: (v: string) => (!v ? 'กรุณาเลือกชนิด' : undefined),
        });
        if (value) setLines(ls => [...ls, { key: `x-${value}`, id: -(ls.length + 1), palletId: value as PalletId, sent: 0, qty: 0 }]);
    };

    const confirm = async () => {
        if (!open || busy) return;
        if (recvTotal === 0) {
            const r = await Swal.fire({ icon: 'warning', title: 'ไม่ได้รับของเลย?', text: 'ทั้งใบจะไปที่ "รอตรวจสอบ" ให้ Admin ปิดเรื่อง', showCancelButton: true, confirmButtonText: 'ยืนยันรับ 0', cancelButtonText: 'กลับไปแก้', confirmButtonColor: '#0A4FE0' });
            if (!r.isConfirmed) return;
        }
        // แถวผิดชนิดที่เพิ่มแต่ไม่ได้ใส่จำนวน (ส่งมา 0 รับ 0) ไม่มีผลกับยอด จึงไม่ส่งเข้าใบรับ
        const results = lines.filter(l => l.sent > 0 || l.qty > 0).map(l => ({ ...(open.find(o => o.id === l.id) || open[0]), id: l.id, palletId: l.palletId, qty: l.qty } as Transaction));
        try {
            setBusy(true);
            await confirmTransactionsBatch(results, undefined, diff.length ? reason : undefined);
            const detail = diff.length
                ? `รับ ${recvTotal} จาก ${sentTotal} ตัว · ส่วนต่างไป "รอตรวจสอบ" แล้ว`
                : `รับครบ ${recvTotal} ตัว จาก ${placeName(open[0].source)}`;
            setDone({ docNo: open[0].docNo, detail });
            setOpen(null);
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'รับของไม่สำเร็จ', text: e?.message || 'กรุณาลองใหม่' });
        } finally {
            setBusy(false);
        }
    };

    if (done) return <SuccessCard title="รับของเรียบร้อย" docNo={done.docNo} detail={done.detail} showQr={false} doneLabel="กลับหน้าแรก" onDone={() => { setDone(null); (onHome || onDone)(); }} />;

    // ---------- รายการใบรอรับ ----------
    if (!open) {
        return (
            <div className="space-y-3">
                <button type="button" className="pm-scanbar" onClick={onScan}>
                    <ScanLine size={22} color="var(--pm-blue)" /> สแกน QR ใบโอน เพื่อรับของ
                    <span className="pm-cam"><ScanLine size={20} /></span>
                </button>
                <div className="pm-h">ใบรอรับเข้า ({docs.length})</div>
                {docs.length === 0 && (
                    <div className="pm-card" style={{ padding: 24, textAlign: 'center' }}>
                        <Inbox size={36} color="var(--pm-muted)" style={{ margin: '0 auto' }} />
                        <div style={{ marginTop: 8, fontWeight: 600 }}>ไม่มีใบรอรับ</div>
                        <div className="pm-sub">ใบโอนจากสาขาอื่นจะขึ้นที่นี่</div>
                    </div>
                )}
                {docs.map(rows => {
                    const t = rows[0];
                    const total = rows.reduce((a, r) => a + r.qty, 0);
                    const late = Date.now() - Date.parse(t.createdAt || t.date) > 24 * 3600 * 1000;
                    return (
                        <button key={`${t.docNo}|${t.date}|${t.source}`} type="button" className="pm-card pm-task" onClick={() => start(rows)}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <b style={{ fontSize: 16 }}>{t.docNo}</b>
                                    <span className={`pm-pill ${late ? 'pm-p-bad' : 'pm-p-warn'}`} style={{ marginLeft: 'auto' }}>{late ? 'ค้างเกิน 24 ชม.' : 'รอรับ'}</span>
                                </div>
                                <div className="pm-sub" style={{ fontSize: 13, marginTop: 4 }}>จาก {placeName(t.source)} · {thaiDateTime(t.date)}{t.carRegistration ? ` · ${t.carRegistration}` : ''}</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginTop: 6, fontSize: 13 }}>
                                    {rows.map(r => <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i className="pm-dot" style={{ background: PALLET_DOT[r.palletId], width: 10, height: 10, borderRadius: 3 }} />{PALLET_SHORT[r.palletId]} <b className="pm-num">{r.qty}</b></span>)}
                                    <span className="pm-sub">รวม {total} ตัว</span>
                                </div>
                            </div>
                            <ChevronRight size={20} color="var(--pm-blue)" />
                        </button>
                    );
                })}
            </div>
        );
    }

    // ---------- หน้ารับใบเดียว (แบบ M2) ----------
    const t = open[0];
    const shortTxt = diff.filter(x => x.d < 0).map(x => `${PALLET_SHORT[x.palletId]} ขาด ${-x.d}`).join(' · ');
    const overTxt = diff.filter(x => x.d > 0).map(x => `${PALLET_SHORT[x.palletId]} เกิน ${x.d}`).join(' · ');
    return (
        <div className="space-y-3">
            <div className="pm-card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b style={{ fontSize: 17 }}>{t.docNo}</b>
                    <span className="pm-pill pm-p-warn" style={{ marginLeft: 'auto' }}>รอรับ</span>
                </div>
                <div className="pm-sub" style={{ fontSize: 14, marginTop: 6, lineHeight: 1.7 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Warehouse size={16} /> จาก {placeName(t.source)} → {placeName(t.dest)}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Truck size={16} /> {[t.carRegistration, t.driverName].filter(Boolean).join(' · ') || 'ไม่ระบุรถ'} · ส่งเมื่อ {thaiDateTime(t.date)}</div>
                </div>
            </div>

            <div className="pm-card">
                {lines.map((l, i) => (
                    <div key={l.key} className="pm-line">
                        <i className="pm-dot" style={{ background: PALLET_DOT[l.palletId], width: 16, height: 16 }} />
                        <div style={{ minWidth: 0 }}>
                            <div className="pm-nm">{PALLET_SHORT[l.palletId]}</div>
                            <div className="pm-sub">{l.sent ? <>ส่งมา <b>{l.sent}</b> ตัว</> : 'ไม่อยู่ในใบ (ได้รับจริง)'}</div>
                        </div>
                        <Stepper
                            label={PALLET_SHORT[l.palletId]}
                            value={l.qty}
                            tone={l.qty !== l.sent ? 'warn' : undefined}
                            onChange={v => setLines(ls => ls.map((x, j) => (j === i ? { ...x, qty: v } : x)))}
                        />
                    </div>
                ))}
                <div className="pm-line">
                    <button type="button" className="pm-chip" style={{ width: '100%' }} onClick={addType}><Plus size={18} /> ได้รับชนิดอื่น (ผิดชนิด)</button>
                </div>
            </div>

            {diff.length > 0 && (
                <>
                    <div className="pm-notice" style={{ background: 'var(--pm-warn-soft)', color: '#8A4B00' }}>
                        <TriangleAlert size={20} color="var(--pm-warn)" style={{ flex: 'none' }} />
                        <div>
                            <b>{[shortTxt, overTxt].filter(Boolean).join(' · ')}</b> → ไปที่ "รอตรวจสอบ" ไม่บวกคืนต้นทาง<br />
                            Admin เป็นผู้ปิดเรื่อง (หาย / คืนต้นทาง / เจอภายหลัง)
                        </div>
                    </div>
                    <div>
                        <div className="pm-label">สาเหตุ (ถ้าทราบ)</div>
                        <div className="pm-chips">
                            {REASONS.map(r => <button key={r} type="button" className={`pm-chip ${reason === r ? 'pm-on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}
                        </div>
                    </div>
                </>
            )}

            <ActorChip label="ผู้รับ" />
            <div className="pm-bottombar-space" />
            <div className="pm-bottombar">
                <div className="pm-sub" style={{ fontSize: 13 }}>รับจริง<br /><b style={{ fontSize: 20, color: 'var(--pm-ink)' }} className="pm-num">{recvTotal} / {sentTotal}</b></div>
                <button type="button" className="pm-btn pm-btn-primary" style={{ flex: 1, fontSize: 17 }} disabled={busy} onClick={confirm}>
                    <CircleCheck size={20} /> {busy ? 'กำลังบันทึก…' : `ยืนยันรับ ${recvTotal} ตัว`}
                </button>
            </div>
        </div>
    );
};

export default ReceiveJob;
