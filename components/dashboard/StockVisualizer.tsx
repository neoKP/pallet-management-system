import React from 'react';
import { BarChart3 } from 'lucide-react';
import { PALLET_TYPES } from '../../constants';
import { PALLET_DOT, PALLET_SHORT } from '../../utils/palletUi';

interface StockBarProps {
    width: number;
    color: string;
}

const StockBar: React.FC<StockBarProps> = ({ width, color }) => {
    const barRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (barRef.current) {
            barRef.current.style.width = `${width}%`;
        }
    }, [width]);

    return (
        <div
            ref={barRef}
            className="h-full rounded-full transition-all duration-1000"
            style={{ background: color }}
        />
    );
};

interface StockVisualizerProps {
    currentStock: Record<string, number>;
    totalStock: number;
}

const StockVisualizer: React.FC<StockVisualizerProps> = ({ currentStock, totalStock }) => {
    return (
        <div className="pm-card" style={{ padding: 16 }}>
            <div className="flex items-center gap-3 mb-4">
                <div className="pm-ic-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center' }}><BarChart3 size={20} /></div>
                <div>
                    <h3 className="pm-h">สัดส่วนตามชนิดพาเลท</h3>
                    <p className="pm-sub" style={{ fontSize: 13 }}>ยอดในคลัง + ระหว่างทาง เทียบกับยอดรวม</p>
                </div>
            </div>

            {/* Visual Bars */}
            <div className="space-y-4">
                {PALLET_TYPES.map(pallet => {
                    const qty = currentStock[pallet.id] || 0;
                    const barWidth = totalStock > 0 ? (qty / totalStock) * 100 : 0;

                    return (
                        <div key={pallet.id} className={qty === 0 ? 'opacity-40' : ''}>
                            <div className="flex justify-between mb-1" style={{ fontSize: 14 }}>
                                <span className="flex items-center gap-2" style={{ color: 'var(--pm-ink)' }}>
                                    <i className="pm-dot" style={{ background: PALLET_DOT[pallet.id], width: 10, height: 10, borderRadius: 3 }} />
                                    {PALLET_SHORT[pallet.id] || pallet.name}
                                </span>
                                <b className="pm-num" style={{ color: qty < 0 ? 'var(--pm-bad)' : 'var(--pm-ink)' }}>{qty.toLocaleString()}</b>
                            </div>
                            <div className="h-2.5 rounded-full overflow-hidden" style={{ background: '#EEF2F8' }}>
                                <StockBar width={barWidth} color={PALLET_DOT[pallet.id] || '#0A4FE0'} />
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default StockVisualizer;
