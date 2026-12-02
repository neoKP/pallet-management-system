import React, { useEffect, useRef } from 'react';
import { CircleCheck, Printer, Share2, House } from 'lucide-react';
// @ts-ignore
import bwipjs from 'bwip-js';

interface Props {
    title: string;
    docNo: string;
    detail: string;
    /** ใบโอนระหว่างสาขา : แสดง QR ให้ปลายทางสแกนรับ */
    showQr: boolean;
    onDone: () => void;
    doneLabel?: string;
}

/**
 * หน้าบันทึกสำเร็จ (แบบ M5) — แสดงหลังบันทึกลงฐานจริงแล้วเท่านั้น
 * QR = ลิงก์ ?receive=<เลขใบ> ที่ระบบเดิมรองรับอยู่แล้ว (ปลายทางสแกนแล้วเปิดหน้ารับได้ทันที)
 */
const SuccessCard: React.FC<Props> = ({ title, docNo, detail, showQr, onDone, doneLabel = 'กลับหน้างาน' }) => {
    const canvas = useRef<HTMLCanvasElement>(null);
    const link = `${window.location.origin}/?receive=${encodeURIComponent(docNo)}`;

    useEffect(() => {
        if (!showQr || !canvas.current) return;
        try {
            bwipjs.toCanvas(canvas.current, { bcid: 'qrcode', text: link, scale: 4, barcolor: '0B1F5E', paddingwidth: 2, paddingheight: 2 });
        } catch (e) { console.error('QR', e); }
    }, [showQr, link]);

    const share = async () => {
        try {
            if ((navigator as any).share) await (navigator as any).share({ title: `ใบโอน ${docNo}`, text: `รับพาเลทใบ ${docNo}`, url: link });
            else { await navigator.clipboard.writeText(link); alert('คัดลอกลิงก์แล้ว'); }
        } catch { /* ผู้ใช้ปิดหน้าต่างแชร์ */ }
    };

    return (
        <div className="space-y-3 max-w-[480px] mx-auto">
            <div style={{ textAlign: 'center', marginTop: 10 }}>
                <div style={{ width: 84, height: 84, borderRadius: '50%', background: 'var(--pm-ok-soft)', display: 'inline-grid', placeItems: 'center', color: 'var(--pm-ok)' }}>
                    <CircleCheck size={48} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 600, marginTop: 10 }}>{title}</div>
                <div className="pm-sub" style={{ fontSize: 14 }}>บันทึกลงฐานข้อมูลแล้วจริง</div>
            </div>
            <div className="pm-card" style={{ padding: 16, textAlign: 'center' }}>
                <div className="pm-sub" style={{ fontSize: 13 }}>{showQr ? 'เลขที่ใบโอน' : 'เลขที่เอกสาร'}</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--pm-navy)' }}>{docNo}</div>
                {showQr && <canvas ref={canvas} style={{ width: 190, height: 190, margin: '10px auto', display: 'block' }} aria-label={`QR ของใบ ${docNo}`} />}
                <div style={{ fontSize: 14 }}>{detail}</div>
                {showQr && <div className="pm-sub" style={{ marginTop: 4 }}>ให้ปลายทางสแกน QR นี้เพื่อรับของ</div>}
            </div>
            {showQr && (
                <div style={{ display: 'flex', gap: 10 }}>
                    <button className="pm-btn pm-btn-ghost" style={{ flex: 1 }} onClick={() => window.print()}><Printer size={20} /> พิมพ์ใบ</button>
                    <button className="pm-btn pm-btn-ghost" style={{ flex: 1 }} onClick={share}><Share2 size={20} /> ส่ง QR</button>
                </div>
            )}
            <button className="pm-btn pm-btn-gold" style={{ width: '100%' }} onClick={onDone}><House size={20} /> {doneLabel}</button>
        </div>
    );
};

export default SuccessCard;
