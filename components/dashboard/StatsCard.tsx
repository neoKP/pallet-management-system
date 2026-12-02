import { AlertCircle, Truck, Warehouse } from 'lucide-react';

interface StatsCardProps {
    title: string;
    value: number;
    icon: React.ElementType;
    color: string;
    textColor: string;
    subtext: string;
    alert?: boolean;
    pendingValue?: number;
    confirmedValue?: number;
}

/** สีของแถบบนการ์ด (แบบ W1 : การ์ดขาว + แถบสีของชนิดพาเลท) แปลงจากคลาสสีเดิมที่ผู้เรียกส่งมา */
const STRIPE: Record<string, string> = {
    'bg-red-600': '#D92D20', 'bg-yellow-400': '#F5B800', 'bg-blue-400': '#2E90FA', 'bg-orange-500': '#F97316',
    'bg-gray-400': '#8B6B4A', 'bg-teal-500': '#0E9F9A', 'bg-indigo-500': '#667085', 'bg-slate-900': '#0B1F5E',
};

/**
 * การ์ดยอด (ธีมเดียวทั้งระบบ D9 · แบบ W1) — การ์ดขาว แถบสีด้านบน ตัวเลขใหญ่ ป้ายระหว่างทางสีส้ม
 * props / ข้อมูลเหมือนเดิมทุกตัว
 */
const StatsCard: React.FC<StatsCardProps> = ({ title, value, icon: Icon, color, subtext, alert, pendingValue = 0, confirmedValue = 0 }) => {
    const stripe = STRIPE[color] || '#0A4FE0';
    return (
        <div
            className="pm-card"
            style={{ padding: '14px 16px', borderTop: `4px solid ${stripe}`, ...(alert ? { boxShadow: '0 0 0 3px #FDECEA', borderColor: '#F6C9C4' } : {}) }}
        >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="pm-sub" style={{ fontSize: 13, lineHeight: 1.3 }}>{title}</div>
                    <div className="pm-num" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15, color: value < 0 ? 'var(--pm-bad)' : 'var(--pm-ink)', marginTop: 4 }}>
                        {value.toLocaleString()}
                    </div>
                </div>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: `${stripe}1A`, color: stripe, display: 'grid', placeItems: 'center', flex: 'none' }}>
                    <Icon size={18} />
                </div>
            </div>

            {pendingValue > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    <span className="pm-pill" style={{ background: '#F3F6FB', color: 'var(--pm-muted)', fontSize: 12, padding: '2px 8px' }}>
                        <Warehouse size={12} /> ในสาขา {confirmedValue.toLocaleString()}
                    </span>
                    <span className="pm-pill pm-p-warn" style={{ fontSize: 12, padding: '2px 8px' }}>
                        <Truck size={12} /> ระหว่างทาง {pendingValue.toLocaleString()}
                    </span>
                </div>
            ) : (
                <div className="pm-sub" style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 4, color: alert || value < 0 ? 'var(--pm-bad)' : undefined }}>
                    {alert && <AlertCircle size={12} />} {subtext}
                </div>
            )}
        </div>
    );
};

export default StatsCard;
