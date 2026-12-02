import React from 'react';
import { Minus, Plus } from 'lucide-react';

interface StepperProps {
    value: number;
    onChange: (v: number) => void;
    max?: number;
    tone?: 'on' | 'warn' | 'bad';
    label?: string;
    disabled?: boolean;
}

/** ปุ่มลบ / ช่องจำนวน / ปุ่มบวก ขนาดนิ้วกด (แบบ M2 / M3) */
const Stepper: React.FC<StepperProps> = ({ value, onChange, max, tone, label, disabled }) => {
    const set = (v: number) => {
        let n = Number.isFinite(v) ? Math.floor(v) : 0;
        if (n < 0) n = 0;
        if (n > 99999) n = 99999;
        onChange(n);
    };
    const cls = tone === 'bad' ? 'pm-bad' : tone === 'warn' ? 'pm-warn' : value > 0 ? 'pm-on' : '';
    return (
        <div className="pm-stepper">
            <button type="button" aria-label={`ลด ${label || ''}`} disabled={disabled || value <= 0} onClick={() => set(value - 1)}><Minus size={20} /></button>
            <input
                className={`pm-num ${cls}`}
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label={label ? `จำนวน ${label}` : 'จำนวน'}
                value={value === 0 ? '' : String(value)}
                placeholder="0"
                disabled={disabled}
                onFocus={e => e.currentTarget.select()}
                onChange={e => set(parseInt(e.target.value.replace(/\D/g, '') || '0', 10))}
            />
            <button type="button" className="pm-plus" aria-label={`เพิ่ม ${label || ''}`} disabled={disabled || (max !== undefined && value >= max)} onClick={() => set(value + 1)}><Plus size={20} /></button>
        </div>
    );
};

export default Stepper;
