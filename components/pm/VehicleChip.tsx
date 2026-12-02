import React, { useEffect, useState } from 'react';
import { Truck } from 'lucide-react';
// @ts-ignore
import Swal from 'sweetalert2';
import { VEHICLE_TYPES } from '../../constants';

export interface VehicleInfo {
    carRegistration: string;
    vehicleType: string;
    driverName: string;
    transportCompany: string;
}

const EMPTY: VehicleInfo = { carRegistration: '', vehicleType: '', driverName: '', transportCompany: '' };
const KEY = (branch: string) => `pallet.lastVehicle.${branch}`;

/** รถล่าสุดของสาขา (จำไว้ในเครื่อง — ไม่ใช่ข้อมูลสำคัญ) */
export const loadLastVehicle = (branch: string): VehicleInfo => {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY(branch)) || '{}') }; } catch { return { ...EMPTY }; }
};
export const saveLastVehicle = (branch: string, v: VehicleInfo) => {
    try { localStorage.setItem(KEY(branch), JSON.stringify(v)); } catch { /* เครื่องไม่ให้เก็บ = ไม่จำ */ }
};

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/**
 * ชิปรถ "71-1193 · 6 ล้อ · NEO   เปลี่ยน" (แบบ M3 / W2)
 * จำค่าล่าสุดของสาขา กดเปลี่ยนได้ — ไม่บังคับกรอก
 */
const VehicleChip: React.FC<{ branch: string; value: VehicleInfo; onChange: (v: VehicleInfo) => void }> = ({ branch, value, onChange }) => {
    const [loaded, setLoaded] = useState(false);
    useEffect(() => {
        if (loaded) return;
        const last = loadLastVehicle(branch);
        if (last.carRegistration || last.vehicleType || last.transportCompany) onChange(last);
        setLoaded(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [branch]);

    const typeName = VEHICLE_TYPES.find(v => v.id === value.vehicleType)?.name.replace('รถ ', '') || '';
    const text = [value.carRegistration, typeName, value.transportCompany].filter(Boolean).join(' · ');

    const edit = async () => {
        const { value: res } = await Swal.fire({
            title: 'ข้อมูลรถ',
            html:
                `<input id="vc-reg" class="swal2-input" placeholder="ทะเบียนรถ" maxlength="60" value="${esc(value.carRegistration)}">` +
                `<select id="vc-type" class="swal2-select" style="display:flex;width:80%;margin:12px auto"><option value="">ประเภทรถ</option>${VEHICLE_TYPES.map(v => `<option value="${v.id}" ${v.id === value.vehicleType ? 'selected' : ''}>${v.name}</option>`).join('')}</select>` +
                `<input id="vc-driver" class="swal2-input" placeholder="ชื่อคนขับ" maxlength="100" value="${esc(value.driverName)}">` +
                `<input id="vc-co" class="swal2-input" placeholder="บริษัทรถ เช่น NEO" maxlength="150" value="${esc(value.transportCompany)}">`,
            showCancelButton: true,
            confirmButtonText: 'ใช้ข้อมูลนี้',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#0A4FE0',
            focusConfirm: false,
            preConfirm: () => ({
                carRegistration: (document.getElementById('vc-reg') as HTMLInputElement).value.trim(),
                vehicleType: (document.getElementById('vc-type') as HTMLSelectElement).value,
                driverName: (document.getElementById('vc-driver') as HTMLInputElement).value.trim(),
                transportCompany: (document.getElementById('vc-co') as HTMLInputElement).value.trim(),
            }),
        });
        if (res) { onChange(res); saveLastVehicle(branch, res); }
    };

    return (
        <button type="button" className="pm-chip" style={{ width: '100%', justifyContent: 'space-between' }} onClick={edit}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <Truck size={18} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text || 'ใส่ข้อมูลรถ (ไม่บังคับ)'}</span>
            </span>
            <span style={{ color: 'var(--pm-blue)', fontWeight: 600 }}>{text ? 'เปลี่ยน' : 'ใส่'}</span>
        </button>
    );
};

export default VehicleChip;
