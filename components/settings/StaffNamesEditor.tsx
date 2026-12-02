import React, { useEffect, useState } from 'react';
import { Users, Save } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { BRANCHES } from '../../constants';
import { useStock } from '../../contexts/StockContext';
import { cleanActorName } from '../../utils/actorName';

/**
 * รายชื่อ "ผู้ทำรายการ" ต่อสาขา (D4) — ใส่ 1 ชื่อต่อบรรทัด
 * มีรายชื่อแล้ว : ผู้ใช้สาขาเลือกจากรายการ · ยังไม่มี : พิมพ์ชื่อเอง
 */
const StaffNamesEditor: React.FC = () => {
    const { config, updateSystemConfig } = useStock();
    const [branch, setBranch] = useState<string>(BRANCHES[0].id);
    const [text, setText] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setText(((config.staffNames || {})[branch] || []).join('\n'));
    }, [branch, config.staffNames]);

    const save = async () => {
        const names = Array.from(new Set(text.split('\n').map(cleanActorName).filter(n => n.length >= 2))).slice(0, 100);
        try {
            setSaving(true);
            await updateSystemConfig({ staffNames: { ...(config.staffNames || {}), [branch]: names } });
            Swal.fire({ icon: 'success', title: `บันทึก ${names.length} ชื่อแล้ว`, timer: 1500, showConfirmButton: false });
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: e?.message || '' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-white rounded-3xl border border-slate-100 p-6 space-y-3">
            <div className="flex items-center gap-2">
                <Users className="text-blue-600" size={20} />
                <h3 className="font-black text-slate-800">รายชื่อผู้ทำรายการ ต่อสาขา</h3>
            </div>
            <p className="text-sm text-slate-500">บัญชีสาขาใช้รหัสร่วมกัน ระบบจึงถามชื่อคนกดทุกเครื่อง (จำไว้ในเครื่อง) — ใส่รายชื่อไว้ที่นี่ให้เลือกได้ทันที 1 ชื่อต่อบรรทัด</p>
            <select value={branch} onChange={e => setBranch(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200" title="เลือกสาขา">
                {BRANCHES.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <textarea value={text} onChange={e => setText(e.target.value)} rows={6}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm" placeholder={'เช่น\nสมชาย\nสมหญิง'} />
            <button onClick={save} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white font-bold disabled:opacity-50">
                <Save size={16} /> บันทึกรายชื่อ
            </button>
        </div>
    );
};

export default StaffNamesEditor;
