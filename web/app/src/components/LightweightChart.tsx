import { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, CandlestickSeries, HistogramSeries, LineStyle } from 'lightweight-charts';

interface OHLCV {
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

interface Annotation {
    type: string;
    price: number;
    text?: string;
    time?: string;
}

interface TradePlan {
    entry_trigger?: number;
    stop_loss?: number;
    target_1?: number;
    target_2?: number;
}

interface LightweightChartProps {
    data: OHLCV[];
    annotations?: Annotation[];
    plan?: TradePlan | null;
}

export function LightweightChart({ data, annotations, plan }: LightweightChartProps) {
    const chartContainerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<any>(null);
    const [renderError, setRenderError] = useState<string | null>(null);

    useEffect(() => {
        if (!chartContainerRef.current || !data || data.length === 0) return;

        // Clean up previous chart instance
        if (chartRef.current) {
            try {
                chartRef.current.remove();
            } catch (e) {
                console.error('Error cleaning up previous chart:', e);
            }
            chartRef.current = null;
        }

        try {
            const container = chartContainerRef.current;
            const chart = createChart(container, {
                layout: {
                    background: { type: ColorType.Solid, color: '#050505' },
                    textColor: '#94a3b8',
                },
                grid: {
                    vertLines: { color: 'rgba(30, 41, 59, 0.4)' },
                    horzLines: { color: 'rgba(30, 41, 59, 0.4)' },
                },
                width: container.clientWidth || 600,
                height: 480,
                crosshair: {
                    mode: 0,
                },
                timeScale: {
                    borderColor: 'rgba(30, 41, 59, 1)',
                },
            });
            chartRef.current = chart;

            const handleResize = () => {
                if (chartContainerRef.current && chartRef.current) {
                    chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
                }
            };
            window.addEventListener('resize', handleResize);

            // Add candlestick series using v5 API
            const candlestickSeries = chart.addSeries(CandlestickSeries, {
                upColor: '#10b981',
                downColor: '#ef4444',
                borderVisible: false,
                wickUpColor: '#10b981',
                wickDownColor: '#ef4444',
            });

            // Clean, sort, and deduplicate OHLCV data
            const validData = data
                .filter(d => d && d.date && !isNaN(Number(d.open)) && !isNaN(Number(d.high)) && !isNaN(Number(d.low)) && !isNaN(Number(d.close)))
                .map(d => ({
                    time: d.date.split('T')[0],
                    open: Number(d.open),
                    high: Number(d.high),
                    low: Number(d.low),
                    close: Number(d.close),
                    volume: Number(d.volume) || 0,
                }))
                .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

            // Deduplicate by time for lightweight-charts requirement
            const uniqueMap = new Map<string, typeof validData[0]>();
            for (const item of validData) {
                uniqueMap.set(item.time, item);
            }
            const cleanData = Array.from(uniqueMap.values());

            if (cleanData.length > 0) {
                candlestickSeries.setData(cleanData.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));

                // Add volume series using v5 API
                const volumeSeries = chart.addSeries(HistogramSeries, {
                    color: '#26a69a',
                    priceFormat: {
                        type: 'volume',
                    },
                    priceScaleId: '', // overlay
                });

                volumeSeries.priceScale().applyOptions({
                    scaleMargins: {
                        top: 0.8,
                        bottom: 0,
                    },
                });

                volumeSeries.setData(cleanData.map(d => ({
                    time: d.time,
                    value: d.volume,
                    color: d.close >= d.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
                })));
            }

            // Add trade plan lines if available
            if (plan) {
                if (typeof plan.entry_trigger === 'number' && !isNaN(plan.entry_trigger) && plan.entry_trigger > 0) {
                    candlestickSeries.createPriceLine({
                        price: plan.entry_trigger,
                        color: '#10b981', // Emerald
                        lineWidth: 2,
                        lineStyle: LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: `Entry ₹${plan.entry_trigger.toFixed(1)}`,
                    });
                }
                if (typeof plan.stop_loss === 'number' && !isNaN(plan.stop_loss) && plan.stop_loss > 0) {
                    candlestickSeries.createPriceLine({
                        price: plan.stop_loss,
                        color: '#ef4444', // Red
                        lineWidth: 2,
                        lineStyle: LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: `Stop ₹${plan.stop_loss.toFixed(1)}`,
                    });
                }
                if (typeof plan.target_1 === 'number' && !isNaN(plan.target_1) && plan.target_1 > 0) {
                    candlestickSeries.createPriceLine({
                        price: plan.target_1,
                        color: '#06b6d4', // Cyan
                        lineWidth: 2,
                        lineStyle: LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: `Target 1 ₹${plan.target_1.toFixed(1)}`,
                    });
                }
                if (typeof plan.target_2 === 'number' && !isNaN(plan.target_2) && plan.target_2 > 0) {
                    candlestickSeries.createPriceLine({
                        price: plan.target_2,
                        color: '#a855f7', // Purple
                        lineWidth: 2,
                        lineStyle: LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: `Target 2 ₹${plan.target_2.toFixed(1)}`,
                    });
                }
            }

            // Add support/resistance annotations safely
            if (Array.isArray(annotations)) {
                let sCount = 1;
                let rCount = 1;
                annotations.forEach(a => {
                    const price = Number(a?.price);
                    if (!isNaN(price) && price > 0) {
                        if (a.type === 'support') {
                            candlestickSeries.createPriceLine({
                                price: price,
                                color: 'rgba(59, 130, 246, 0.55)',
                                lineWidth: 1,
                                lineStyle: LineStyle.Dotted,
                                axisLabelVisible: false,
                                title: a.text || `S${sCount++}`,
                            });
                        } else if (a.type === 'resistance') {
                            candlestickSeries.createPriceLine({
                                price: price,
                                color: 'rgba(245, 158, 11, 0.55)',
                                lineWidth: 1,
                                lineStyle: LineStyle.Dotted,
                                axisLabelVisible: false,
                                title: a.text || `R${rCount++}`,
                            });
                        }
                    }
                });
            }

            chart.timeScale().fitContent();
            setRenderError(null);

            return () => {
                window.removeEventListener('resize', handleResize);
                if (chartRef.current) {
                    try {
                        chartRef.current.remove();
                    } catch { /* chart already disposed */ }
                    chartRef.current = null;
                }
            };
        } catch (err: any) {
            console.error('Error rendering chart:', err);
            setRenderError(err.message || 'Error initializing chart');
        }
    }, [data, annotations, plan]);

    if (renderError) {
        return (
            <div className="rounded-xl overflow-hidden border border-red-500/20 bg-red-500/5 p-6 text-center text-slate-400">
                <p className="text-sm font-semibold text-red-400 mb-1">Chart Render Notice</p>
                <p className="text-xs text-slate-500">{renderError}</p>
            </div>
        );
    }

    return (
        <div className="rounded-xl overflow-hidden border border-slate-700/50 relative bg-[#050505]" style={{ height: '500px' }}>
            <div ref={chartContainerRef} style={{ width: '100%', height: '100%' }} />
        </div>
    );
}
