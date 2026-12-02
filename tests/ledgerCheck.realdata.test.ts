/**
 * ตรวจยอดทุกคืนกับ "สำเนาข้อมูลจริง" (อ่านจากไฟล์ ไม่แตะฐานจริง)
 * รันเฉพาะเมื่อมี REALDATA_FILE : REALDATA_FILE=<ไฟล์ .json> npx vitest run tests/ledgerCheck.realdata.test.ts
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { runLedgerCheck } from '../api/cron/ledger-check';
import { normalizeTransactions, createMovementMutator, createConfirmReceiveMutator, createCancelMutator } from '../utils/stockMutation';
import { newDocMarker } from '../utils/ledger';
import { Transaction, PalletId } from '../types';

const FILE = process.env.REALDATA_FILE;

describe.skipIf(!FILE)('ตรวจยอดทุกคืน กับสำเนาข้อมูลจริง', () => {
    const root = FILE ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
    const now = Date.parse('2026-12-02T02:00:00Z');

    it('รันครั้งแรก = ตั้งจุดตัด และยอดตรง 100%', () => {
        const { result } = runLedgerCheck(root, now);
        console.log('[realdata] cells', result.cells, 'pending>24h', result.pendingOver24h, 'noActor', result.newRowsWithoutActor);
        expect(result.createdCheckpoint).toBe(true);
        expect(result.diffs).toEqual([]);
    });

    it('หลังจุดตัด : ส่ง → รับไม่ครบ → ยกเลิกใบอื่น ยอดที่เก็บยังตรงกับยอดคำนวณ', () => {
        const { checkpoint } = runLedgerCheck(root, now);
        let stock = root.stock;
        let txs: Transaction[] = normalizeTransactions(root.transactions);
        const run = (m: any) => { const r = m(stock, txs); stock = r.stock; txs = r.txs; };

        run(createMovementMutator([{ id: now, date: new Date(now).toISOString(), docNo: newDocMarker('INT', '2026-12-02'), type: 'OUT', status: 'PENDING',
            source: 'hub_nw', dest: 'plk', palletId: 'loscam_red' as PalletId, qty: 10 } as Transaction]));
        const sent = txs[txs.length - 1];
        run(createConfirmReceiveMutator([{ ...sent, qty: 8 }], undefined, { actor: { username: 't', name: 'ทดสอบ', role: 'USER' }, nowMs: now }));
        // ยกเลิกใบโอนเก่าที่ยังค้างรับ (มีอยู่จริงในข้อมูล)
        const oldPending = txs.find(t => t.status === 'PENDING' && !t.difKind && t.id <= checkpoint.cutoffId);
        if (oldPending) run(createCancelMutator(oldPending.id));

        const { result } = runLedgerCheck({ ...root, stock, transactions: txs, audit: { ledgerCheckpoint: checkpoint } }, now);
        expect(result.diffs).toEqual([]);
    });
});
