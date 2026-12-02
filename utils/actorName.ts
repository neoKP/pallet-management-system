/**
 * ชื่อ "ผู้ทำรายการ" (D4 · คุณเท็นอนุมัติ 2 ธ.ค. 69)
 * รหัสผ่านสาขาใช้ร่วมกัน ระบบจึงรู้แค่บัญชีสาขา — ต้องถามชื่อคนกดด้วย
 * จำชื่อล่าสุดไว้ในเครื่อง (ต่อบัญชี) กดครั้งต่อไปไม่ต้องกรอกซ้ำ เปลี่ยนได้ทุกเมื่อ
 */
// @ts-ignore
import Swal from 'sweetalert2';

const KEY = (username: string) => `pallet.actorName.${username}`;

export const getStoredActorName = (username: string): string => {
    try { return (localStorage.getItem(KEY(username)) || '').trim(); } catch { return ''; }
};

export const setStoredActorName = (username: string, name: string): void => {
    try { localStorage.setItem(KEY(username), name.trim()); } catch { /* เครื่องไม่ให้เก็บ = ถามทุกครั้ง */ }
    try { window.dispatchEvent(new CustomEvent('pallet-actor-changed', { detail: name.trim() })); } catch { /* ไม่มี window (เทสต์) */ }
};

export const cleanActorName = (raw: unknown): string =>
    String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * คืนชื่อผู้ทำรายการ ถามเมื่อยังไม่มี (หรือเมื่อ force = เปลี่ยนชื่อ)
 * @param staff รายชื่อพนักงานของสาขา (ตั้งที่หน้าตั้งค่า) — ว่าง = พิมพ์เอง
 * @returns ชื่อ หรือ null เมื่อผู้ใช้กดยกเลิก
 */
export const ensureActorName = async (username: string, staff: string[] = [], force = false): Promise<string | null> => {
    const stored = getStoredActorName(username);
    if (stored && !force) return stored;

    const list = staff.map(cleanActorName).filter(Boolean);
    const result = await Swal.fire({
        title: 'ใครเป็นผู้ทำรายการ?',
        text: 'บัญชีสาขาใช้ร่วมกัน จึงต้องระบุชื่อคนกด (ระบบจำไว้ในเครื่องนี้)',
        input: list.length ? 'select' : 'text',
        inputOptions: list.length ? Object.fromEntries(list.map(n => [n, n])) : undefined,
        inputValue: stored,
        inputPlaceholder: list.length ? 'เลือกชื่อ' : 'ชื่อ-นามสกุล หรือชื่อเล่น',
        showCancelButton: true,
        confirmButtonText: 'ตกลง',
        cancelButtonText: 'ยกเลิก',
        // ปุ่มตกลงต้องไม่รับ Enter ของเครื่องสแกนโดยไม่ตั้งใจ : ต้องมีชื่อก่อนเสมอ
        inputValidator: (v: string) => (cleanActorName(v).length < 2 ? 'กรุณาระบุชื่ออย่างน้อย 2 ตัวอักษร' : undefined),
    });
    if (!result.isConfirmed) return null;
    const name = cleanActorName(result.value);
    setStoredActorName(username, name);
    return name;
};
