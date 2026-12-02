/**
 * ตรวจยอดกับประวัติทุกคืน (แผนพัฒนา P0-2 · D8 คุณเท็นอนุมัติ 2 ธ.ค. 69)
 *
 *   Vercel Cron เรียกทุกคืน (vercel.json) → อ่านฐานด้วยกุญแจเซิร์ฟเวอร์ (อ่านอย่างเดียว ยกเว้น /audit)
 *   → คำนวณยอดจาก "จุดตัด + รายการหลังจากนั้น" (utils/ledger.ts ตัวเดียวกับเทสต์)
 *   → เทียบยอดที่เก็บทุกช่อง · หาเลขเอกสารซ้ำ · นับใบค้าง > 24 ชม. / รอตรวจสอบ > 3 วัน / รายการใหม่ที่ไม่มีผู้ทำ
 *   → เก็บผลที่ /audit/ledgerCheck · ไม่ตรง = แจ้ง Telegram กลุ่มเดิม (ตรงหมด = เงียบ ไม่รบกวน)
 *
 * ครั้งแรกที่รัน (ยังไม่มีจุดตัด) : ตั้งจุดตัด = ยอดที่เก็บ ณ ตอนนั้น
 *   ยอดก่อนหน้านั้นที่อธิบายจากประวัติไม่ได้ (21 ช่อง ณ 2 ธ.ค. 69) แก้ด้วยการนับจริง (ระยะ 2) ไม่ใช่เขียนทับ
 *
 * ตั้งค่า Vercel → Environment Variables :
 *   CRON_SECRET = ข้อความสุ่มยาว ๆ (Vercel แนบมากับคำขอของ Cron ให้เอง) — ไม่ตั้ง = endpoint ปฏิเสธทุกคำขอ
 *   FIREBASE_SERVICE_ACCOUNT · TELEGRAM_BOT_TOKEN · TELEGRAM_ALLOWED_CHAT_IDS (มีอยู่แล้ว)
 */
export const config = { runtime: 'edge' };

import { adminDbGet, adminDbPut, errorResponse, json, HttpError } from '../_lib/firebaseServer';
import { normalizeTransactions } from '../../utils/stockMutation';
import { LedgerCheckpoint, makeCheckpoint, replayStock, diffStock, findDuplicateDocNos, bangkokDate } from '../../utils/ledger';
import { Stock, Transaction } from '../../types';
import { BRANCHES, PALLET_TYPES } from '../../constants';

const HOUR = 3600 * 1000;

export interface LedgerCheckResult {
    at: string;
    ok: boolean;
    checkpointAt: string;
    cells: number;
    diffs: { branchId: string; palletId: string; stored: number; expected: number; diff: number }[];
    duplicateDocNos: string[];
    pendingOver24h: number;
    openDiffOver3d: number;
    newRowsWithoutActor: number;
    createdCheckpoint: boolean;
}

/** ตัวคำนวณ (แยกจาก handler เพื่อทดสอบได้) */
export const runLedgerCheck = (root: { stock?: Stock; transactions?: unknown; audit?: any }, nowMs: number): { result: LedgerCheckResult; checkpoint: LedgerCheckpoint } => {
    const stock = (root.stock || {}) as Stock;
    const txs = normalizeTransactions(root.transactions as any);
    let checkpoint = root.audit?.ledgerCheckpoint as LedgerCheckpoint | undefined;
    const createdCheckpoint = !checkpoint;
    if (!checkpoint) {
        checkpoint = makeCheckpoint(stock, txs, new Date(nowMs).toISOString(),
            'จุดตัดแรก (ระยะ 0) : ยอดก่อนหน้านี้แก้ด้วยการนับจริงในระยะ 2');
    }
    const diffs = diffStock(stock, replayStock(checkpoint, txs));
    const cells = Object.values(stock).reduce((n, b) => n + Object.keys(b || {}).length, 0);
    const pendingOver24h = new Set(txs.filter(t => t.status === 'PENDING' && !t.difKind
        && nowMs - Date.parse(t.createdAt || t.date) > 24 * HOUR).map(t => `${t.docNo}|${t.date}`)).size;
    const openDiffOver3d = txs.filter(t => t.difKind && t.difStatus === 'OPEN'
        && nowMs - Date.parse(t.createdAt || t.date) > 72 * HOUR).length;
    const newRowsWithoutActor = txs.filter(t => t.id > checkpoint!.cutoffId && !t.createdBy).length;
    const duplicateDocNos = findDuplicateDocNos(txs, checkpoint.cutoffId);
    return {
        checkpoint,
        result: {
            at: new Date(nowMs).toISOString(), ok: diffs.length === 0 && duplicateDocNos.length === 0,
            checkpointAt: checkpoint.at, cells, diffs: diffs.slice(0, 50), duplicateDocNos: duplicateDocNos.slice(0, 50),
            pendingOver24h, openDiffOver3d, newRowsWithoutActor, createdCheckpoint,
        },
    };
};

const branchName = (id: string) => BRANCHES.find(b => b.id === id)?.name || id;
const palletName = (id: string) => PALLET_TYPES.find(p => p.id === id)?.name || id;

export const formatLedgerMessage = (r: LedgerCheckResult): string => {
    const lines = [`🧾 *ตรวจยอดพาเลทกับประวัติ* (${bangkokDate(Date.parse(r.at))})`];
    if (r.diffs.length) {
        lines.push(`❌ ยอดไม่ตรงประวัติ ${r.diffs.length} ช่อง :`);
        r.diffs.slice(0, 15).forEach(d => lines.push(`• ${branchName(d.branchId)} / ${palletName(d.palletId)} : เก็บ ${d.stored} คำนวณ ${d.expected} (${d.diff > 0 ? '+' : ''}${d.diff})`));
    }
    if (r.duplicateDocNos.length) lines.push(`❌ เลขเอกสารซ้ำ : ${r.duplicateDocNos.slice(0, 10).join(', ')}`);
    lines.push(`ใบค้างรับ > 24 ชม. : ${r.pendingOver24h} ใบ · รอตรวจสอบ > 3 วัน : ${r.openDiffOver3d} · รายการใหม่ไม่มีผู้ทำ : ${r.newRowsWithoutActor}`);
    lines.push('ห้ามปรับยอดโดยไม่มีใบอ้างอิง — ตรวจเอกสารของช่องที่ไม่ตรงก่อน');
    return lines.join('\n');
};

const sendTelegram = async (chatId: string, text: string): Promise<void> => {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const allowed = (process.env.TELEGRAM_ALLOWED_CHAT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!token || !chatId || !allowed.includes(chatId)) return;
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
    }).catch(() => undefined);
};

export default async function handler(req: Request): Promise<Response> {
    try {
        const secret = process.env.CRON_SECRET;
        if (!secret) throw new HttpError(503, 'ยังไม่ได้ตั้ง CRON_SECRET');
        if (req.headers.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'ไม่มีสิทธิ์');

        const got = await adminDbGet('');
        if (!got.ok) throw new HttpError(502, `อ่านฐานข้อมูลไม่สำเร็จ (${got.status})`);
        const root = (got.data || {}) as any;
        const { result, checkpoint } = runLedgerCheck(root, Date.now());

        if (result.createdCheckpoint) await adminDbPut('audit/ledgerCheckpoint', checkpoint);
        await adminDbPut('audit/ledgerCheck/latest', result);
        await adminDbPut(`audit/ledgerCheck/history/${bangkokDate(Date.parse(result.at))}`, {
            at: result.at, ok: result.ok, diffs: result.diffs.length, duplicateDocNos: result.duplicateDocNos.length,
            pendingOver24h: result.pendingOver24h, openDiffOver3d: result.openDiffOver3d,
        });

        const chatId = String(root?.config?.telegramChatId || '');
        if (result.createdCheckpoint) {
            await sendTelegram(chatId, `🧾 เริ่มตรวจยอดพาเลทกับประวัติทุกคืนแล้ว · จุดตัด ${result.checkpointAt}`);
        } else if (!result.ok) {
            await sendTelegram(chatId, formatLedgerMessage(result));
        }
        return json(200, { ok: true, result: { ...result, diffs: result.diffs.length } });
    } catch (e) {
        return errorResponse(e);
    }
}
