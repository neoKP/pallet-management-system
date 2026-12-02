import React, { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useStock } from '../../contexts/StockContext';
import { getStoredActorName } from '../../utils/actorName';

/**
 * "ผู้ทำรายการ" ของเครื่องนี้ + ปุ่มเปลี่ยน (D4 · แบบ M2 แถว "ผู้รับ" / W2 "ผู้ทำรายการ")
 * รหัสสาขาใช้ร่วมกัน ระบบจึงบันทึกชื่อคนกดไว้กับทุกรายการ
 */
const ActorChip: React.FC<{ label?: string; plain?: boolean }> = ({ label = 'ผู้ทำรายการ', plain }) => {
    const { currentUser } = useAuth();
    const { changeActorName } = useStock();
    const [name, setName] = useState('');

    useEffect(() => {
        if (!currentUser) return;
        setName(getStoredActorName(currentUser.username));
        // ชื่อที่กรอกตอนบันทึกครั้งแรก ต้องขึ้นที่ป้ายทันที
        const onChange = () => setName(getStoredActorName(currentUser.username));
        window.addEventListener('pallet-actor-changed', onChange);
        return () => window.removeEventListener('pallet-actor-changed', onChange);
    }, [currentUser]);

    if (!currentUser) return null;
    return (
        <div>
            {!plain && <div className="pm-label">{label}</div>}
            <button
                type="button"
                className="pm-chip"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={async () => { const n = await changeActorName(); if (n) setName(n); }}
            >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <UserRound size={18} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || '(ยังไม่ระบุ — ถามตอนบันทึก)'}</span>
                </span>
                <span style={{ color: 'var(--pm-blue)', fontWeight: 600 }}>เปลี่ยน</span>
            </button>
        </div>
    );
};

export default ActorChip;
