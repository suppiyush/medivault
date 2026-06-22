import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart, Area, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip as RCTooltip,
  ResponsiveContainer, ReferenceArea,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import type { RecordListItem, Appointment, VitalReading } from '../api/client';

/* ═══════════════════════════════════════════════════════════════ TYPES ═══ */

type TimeRange = '3M' | '6M' | '12M';
type ChartStyle = 'Area' | 'Line';
type VitalStatus = 'Normal' | 'Borderline' | 'Low' | 'High';
type ChartKey = 'bp' | 'glu' | 'chol' | 'wt' | 'hb';

interface ChartPoint {
  month: string;
  systolic?: number; diastolic?: number;
  glucose?: number;
  ldl?: number; hdl?: number; total?: number;
  weight?: number;
  hb?: number;
}

/* ═══════════════════════════════════════════════════════════ HELPERS ═══ */

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildChartData(vitals: VitalReading[], range: TimeRange): ChartPoint[] {
  const now = new Date();
  const monthsBack = range === '3M' ? 3 : range === '6M' ? 6 : 12;
  const cutoff = new Date(now.getFullYear(), now.getMonth() - monthsBack + 1, 1);

  const byYM = new Map<string, Record<string, number>>();

  for (const v of vitals) {
    if (v.metric === 'height') continue; // Skip height for charting
    const d = new Date(v.date);
    if (d < cutoff) continue;

    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (!byYM.has(key)) byYM.set(key, {});
    byYM.get(key)![v.metric] = v.value;
  }

  const sorted = [...byYM.entries()].sort();
  return sorted.map(([key, vals]) => ({
    month: MONTH_ABBR[parseInt(key.split('-')[1], 10) - 1],
    systolic: vals.systolic,
    diastolic: vals.diastolic,
    glucose: vals.glucose,
    ldl: vals.ldl,
    hdl: vals.hdl,
    total: vals.total,
    weight: vals.weight,
    hb: vals.hb,
  }));
}

function getLatest(vitals: VitalReading[]): Record<string, VitalReading> {
  const latest: Record<string, VitalReading> = {};
  for (const v of vitals) {
    const existing = latest[v.metric];
    if (!existing || new Date(v.date) > new Date(existing.date)) {
      latest[v.metric] = v;
    }
  }
  return latest;
}

function getSparkline(vitals: VitalReading[], metric: string, n: number): number[] {
  const filtered = vitals.filter(v => v.metric === metric).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  return filtered.slice(-n).map(v => v.value);
}

function getTrend(vitals: VitalReading[], metric: string): { first: number; last: number } | null {
  const filtered = vitals.filter(v => v.metric === metric).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  if (filtered.length < 2) return null;
  return {
    first: filtered[0].value,
    last: filtered[filtered.length - 1].value,
  };
}

function bpStatus(sys?: number, dia?: number): VitalStatus {
  if (sys === undefined || dia === undefined) return 'Normal';
  if (sys < 120 && dia < 80) return 'Normal';
  if (sys < 130 && dia < 80) return 'Borderline';
  return 'High';
}

function glucStatus(v?: number): VitalStatus {
  if (v === undefined) return 'Normal';
  if (v < 100) return 'Normal';
  if (v < 126) return 'Borderline';
  return 'High';
}

function ldlStatus(v?: number): VitalStatus {
  if (v === undefined) return 'Normal';
  if (v < 100) return 'Normal';
  if (v < 130) return 'Borderline';
  return 'High';
}

function hbStatus(v?: number): VitalStatus {
  if (v === undefined) return 'Normal';
  if (v >= 13.5) return 'Normal';
  return 'Low';
}

function wgtStatus(wt?: number, heightCm?: number): VitalStatus {
  if (wt === undefined || heightCm === undefined) return 'Normal';
  const bmi = wt / ((heightCm / 100) ** 2);
  if (bmi >= 18.5 && bmi < 25) return 'Normal';
  if (bmi >= 25 && bmi < 30) return 'Borderline';
  return 'High';
}

interface InsightItem {
  dot: string;
  title: string;
  body: string;
}

function computeInsights(vitals: VitalReading[]): InsightItem[] {
  const insights: InsightItem[] = [];
  const latest = getLatest(vitals);

  // LDL trend
  const ldlTrend = getTrend(vitals, 'ldl');
  if (ldlTrend && ldlTrend.first > 0) {
    const pctDrop = ((ldlTrend.first - ldlTrend.last) / ldlTrend.first) * 100;
    if (pctDrop > 10) {
      insights.push({
        dot: '#23795A',
        title: 'LDL cholesterol improving',
        body: `Down ${pctDrop.toFixed(0)}% over six months. Your current routine is working — keep it up.`,
      });
    }
  }

  // Hemoglobin
  const hbVal = latest.hemoglobin?.value;
  if (hbVal && hbVal < 13.5) {
    const label = hbVal < 12 ? 'significantly low' : 'just below normal';
    insights.push({
      dot: '#A86B2A',
      title: 'Hemoglobin ' + label,
      body: `${hbVal.toFixed(1)} g/dL sits ${label}. Iron-rich foods are recommended.`,
    });
  }

  // Blood pressure
  const bpTrend = getTrend(vitals, 'systolic');
  if (bpTrend && bpTrend.first > bpTrend.last) {
    const sysLatest = latest.systolic?.value;
    const diaLatest = latest.diastolic?.value;
    if (sysLatest && sysLatest < 130 && diaLatest && diaLatest < 80) {
      insights.push({
        dot: '#1B5E4B',
        title: 'Blood pressure stabilized',
        body: 'Readings have held in the healthy range. Continue current management.',
      });
    }
  }

  // Glucose normalization
  const glucTrend = getTrend(vitals, 'glucose');
  if (glucTrend && glucTrend.first >= 126 && glucTrend.last < 126) {
    insights.push({
      dot: '#1B5E4B',
      title: 'Glucose reverting to normal',
      body: 'You\'ve reversed the pre-diabetic trend. Maintain your current habits.',
    });
  }

  return insights.slice(0, 3);
}

/* ═══════════════════════════════════════════════════════════ VITALS ═ */

function StatusBadge({ status }: { status: VitalStatus }) {
  const colors: Record<VitalStatus, { bg: string; text: string; border: string; dot: string }> = {
    Normal: { bg: '#E3EDE6', text: '#23795A', border: '#CDE2D2', dot: '#23795A' },
    Borderline: { bg: '#F4EAD6', text: '#A86B2A', border: '#E7D6B2', dot: '#A86B2A' },
    Low: { bg: '#F4E8E4', text: '#B84C36', border: '#E8CCBF', dot: '#B84C36' },
    High: { bg: '#F2E4E8', text: '#9B3360', border: '#DECFC7', dot: '#9B3360' },
  };
  const c = colors[status];
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontSize: 10.5, fontWeight: 700, padding: '3px 9px',
      borderRadius: 999,
      background: c.bg, color: c.text, border: `1px solid ${c.border}`,
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: c.dot }} />
      {status}
    </span>
  );
}

/* ── Sparkline ────────────────────────────────────────────────────────── */
function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) {
    return <div style={{ width: '100%', height: 34, background: '#F2EDE0', borderRadius: 4 }} />;
  }
  const w = 120, h = 36, pad = 3;
  const mn = Math.min(...data), mx = Math.max(...data);
  const rng = (mx - mn) || 1;
  const X = (i: number) => pad + (w - 2 * pad) * i / (data.length - 1);
  const Y = (v: number) => pad + (h - 2 * pad) * (1 - (v - mn) / rng);
  const pts: [number, number][] = data.map((v, i) => [X(i), Y(v)]);
  const dLine = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const dFill = `${dLine} L${X(data.length - 1).toFixed(1)} ${h - pad} L${pad} ${h - pad} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={34} preserveAspectRatio="none" style={{ display: 'block' }}>
      <path d={dFill} fill={color} fillOpacity={0.13} />
      <path d={dLine} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill={color} />
    </svg>
  );
}

/* ── Vital Card ───────────────────────────────────────────────────────── */
interface VitalCardProps {
  title: string;
  value: string;
  unit: string;
  status: VitalStatus;
  trendLabel: string;
  trendColor: string;
  sparkData: number[];
  sparkColor: string;
  sub?: string;
}

function VitalCard({ title, value, unit, status, trendLabel, trendColor, sparkData, sparkColor, sub }: VitalCardProps) {
  return (
    <div style={{
      background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16,
      boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)',
      padding: '16px 16px 13px', display: 'flex', flexDirection: 'column', gap: 11,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#7C7B6E' }}>{title}</span>
        <StatusBadge status={status} />
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{ fontSize: 33, fontWeight: 600, color: '#1E1F1A', letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums', fontFamily: "'Newsreader', serif" }}>{value}</span>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: '#A8A595' }}>{unit}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 11.5, color: trendColor, fontWeight: 600 }}>
          {sub
            ? <>{sub.split(':')[0]}:{' '}<strong style={{ color: '#4A4A3F' }}>{sub.split(':')[1]}</strong></>
            : trendLabel
          }
        </span>
        <div style={{ width: 104 }}>
          <Sparkline data={sparkData} color={sparkColor} />
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ CHART MODAL ═ */

interface ChartModalProps {
  chartKey: ChartKey;
  data: ChartPoint[];
  chartStyle: ChartStyle;
  insights: InsightItem[];
  onClose: () => void;
}

const CHART_META: Record<ChartKey, { title: string; sub: string }> = {
  bp:   { title: 'Blood Pressure',  sub: 'SYSTOLIC / DIASTOLIC · mmHg' },
  glu:  { title: 'Blood Glucose',   sub: 'FASTING · mg/dL' },
  chol: { title: 'Cholesterol',     sub: 'LIPID PANEL · mg/dL' },
  wt:   { title: 'Weight & BMI',    sub: 'BODY WEIGHT · kg' },
  hb:   { title: 'Hemoglobin',      sub: 'CBC · g/dL' },
};

function ChartModal({ chartKey, data, chartStyle, insights, onClose }: ChartModalProps) {
  const meta = CHART_META[chartKey];
  const isArea = chartStyle === 'Area';

  const ChartComponent = isArea ? AreaChart : LineChart;
  const DataSeries = isArea ? Area : Line;

  const chartProps = {
    data,
    margin: { top: 20, right: 20, left: 0, bottom: 12 },
  };

  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', fn);
    return () => document.removeEventListener('keydown', fn);
  }, [onClose]);

  const gridProps = { strokeDasharray: '0', stroke: '#ECE6D6', vertical: false as const };
  const chartXAxisProps = {
    tick: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fill: '#B5B2A2' },
    tickLine: false, axisLine: false,
  };
  const chartYAxisProps = {
    tick: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fill: '#B5B2A2' },
    tickLine: false, axisLine: false, width: 36,
  };
  const tooltipStyle: React.CSSProperties = {
    borderRadius: 8, border: '1px solid #E7E0D0', background: '#FCFAF5',
    boxShadow: '0 4px 12px rgba(40,34,18,0.12)', fontSize: 11, padding: '8px 11px',
    fontFamily: "'Hanken Grotesk', sans-serif",
  };

  const seriesProps = (color: string, fillId: string) => ({
    type: 'monotone' as const,
    stroke: color, strokeWidth: 2.4,
    fill: isArea ? `url(#${fillId})` : 'none',
    dot: { fill: '#FCFAF5', stroke: color, strokeWidth: 2, r: 3 },
    activeDot: { r: 5 },
  });

  const relevantInsight = insights.find(i => i);

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(40,34,18,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: '#FCFAF5', borderRadius: 16, width: 'min(900px, 92vw)',
        maxHeight: '88vh', overflow: 'auto',
        boxShadow: '0 24px 60px rgba(40,34,18,0.30)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 24px', borderBottom: '1px solid #ECE6D6' }}>
          <div>
            <div style={{ fontSize: 19, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>{meta.title}</div>
            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: '#A8A595' }}>{meta.sub}</div>
          </div>
          <div style={{ marginLeft: 'auto' }} />
          <button onClick={onClose} style={{ cursor: 'pointer', width: 34, height: 34, borderRadius: 9, border: '1px solid #E7E0D0', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', color: '#7C7B6E', fontSize: 19 }}>×</button>
        </div>
        {/* Body */}
        <div style={{ padding: '22px 24px 26px' }}>
          <ResponsiveContainer width="100%" height={320}>
            <ChartComponent {...chartProps}>
              <defs>
                {['gradSys', 'gradDia', 'gradGlu', 'gradLdl', 'gradHdl', 'gradTot', 'gradWt', 'gradHb'].map((id, i) => {
                  const colors = ['#1B5E4B', '#7FB39A', '#1B5E4B', '#A8443A', '#23795A', '#2C3A33', '#1B5E4B', '#A86B2A'];
                  return (
                    <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors[i]} stopOpacity={0.14} />
                      <stop offset="95%" stopColor={colors[i]} stopOpacity={0} />
                    </linearGradient>
                  );
                })}
              </defs>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="month" {...chartXAxisProps} />
              <YAxis {...chartYAxisProps} />
              <RCTooltip contentStyle={tooltipStyle} />
              {chartKey === 'bp' && (
                <>
                  {/* @ts-ignore */}
                  <DataSeries dataKey="systolic" name="Systolic"  {...seriesProps('#1B5E4B', 'gradSys')} />
                  {/* @ts-ignore */}
                  <DataSeries dataKey="diastolic" name="Diastolic" {...seriesProps('#7FB39A', 'gradDia')} />
                </>
              )}
              {chartKey === 'glu' && (
                /* @ts-ignore */
                <DataSeries dataKey="glucose" name="Glucose" {...seriesProps('#1B5E4B', 'gradGlu')} />
              )}
              {chartKey === 'chol' && (
                <>
                  {/* @ts-ignore */}
                  <DataSeries dataKey="total" name="Total" {...seriesProps('#2C3A33', 'gradTot')} fill="none" />
                  {/* @ts-ignore */}
                  <DataSeries dataKey="ldl"   name="LDL"   {...seriesProps('#A8443A', 'gradLdl')} fill="none" />
                  {/* @ts-ignore */}
                  <DataSeries dataKey="hdl"   name="HDL"   {...seriesProps('#23795A', 'gradHdl')} fill="none" />
                </>
              )}
              {chartKey === 'wt' && (
                /* @ts-ignore */
                <DataSeries dataKey="weight" name="Weight" {...seriesProps('#1B5E4B', 'gradWt')} />
              )}
              {chartKey === 'hb' && (
                <>
                  <ReferenceArea y1={12} y2={14} fill="#23795A" fillOpacity={0.08} />
                  {/* @ts-ignore */}
                  <DataSeries dataKey="hb" name="Hemoglobin" {...seriesProps('#A86B2A', 'gradHb')} />
                </>
              )}
            </ChartComponent>
          </ResponsiveContainer>
          {relevantInsight && (
            <div style={{ display: 'flex', gap: 10, background: '#E3EDE6', border: '1px solid #CFE2D6', borderRadius: 12, padding: '12px 14px', marginTop: 16 }}>
              <div style={{ width: 24, height: 24, flexShrink: 0, borderRadius: 7, background: 'linear-gradient(135deg,#1B5E4B,#2E8B66)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="13" height="13" viewBox="0 0 18 18" fill="none" stroke="#FCFAF5" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2.5l1.6 3.9 3.9 1.6-3.9 1.6L9 13.5 7.4 9.6 3.5 8l3.9-1.6z" /></svg>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#164A3B', marginBottom: 3 }}>AI analysis</div>
                <div style={{ fontSize: 12.5, color: '#3A5247', lineHeight: 1.5 }}>{relevantInsight.body}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════ CHART CONFIGS ═ */

const chartXAxisProps = {
  tick: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fill: '#B5B2A2' },
  tickLine: false, axisLine: false,
};
const chartYAxisProps = {
  tick: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fill: '#B5B2A2' },
  tickLine: false, axisLine: false, width: 36,
};
const tooltipStyle: React.CSSProperties = {
  borderRadius: 8, border: '1px solid #E7E0D0', background: '#FCFAF5',
  boxShadow: '0 4px 12px rgba(40,34,18,0.12)', fontSize: 11, padding: '8px 11px',
  fontFamily: "'Hanken Grotesk', sans-serif",
};
const gridProps = { strokeDasharray: '0', stroke: '#ECE6D6', vertical: false as const };

/* ── Chart wrapper card ───────────────────────────────────────────────── */
function ChartCard({
  title, sub, legend, height = 236, children, onExpand,
}: {
  title: string; sub: string; legend?: React.ReactNode; height?: number;
  children: React.ReactNode; onExpand?: () => void;
}) {
  return (
    <div style={{
      background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16,
      boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)',
      padding: '18px 20px 12px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: '#1E1F1A' }}>{title}</span>
          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: '#A8A595' }}>{sub}</span>
        </div>
        {legend}
      </div>
      <div
        style={{ height, cursor: 'zoom-in', position: 'relative' }}
        onClick={onExpand}
      >
        {children}
        {onExpand && (
          <span style={{ position: 'absolute', top: 6, right: 9, fontSize: 14, color: '#BCB9A8', pointerEvents: 'none' }}>⤢</span>
        )}
      </div>
    </div>
  );
}

/* ── Legend item ──────────────────────────────────────────────────────── */
function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 600, color: '#6B6A5E' }}>
      <span style={{ width: 10, height: 3, borderRadius: 2, background: color }} />
      {label}
    </span>
  );
}

/* ═══════════════════════════════════════════════════════ FAMILY CALENDAR ═ */

function FamilyCalendar({ appointments }: { appointments: Appointment[] }) {
  const [selDay, setSelDay] = useState<number | null>(null);
  const now        = new Date();
  const year       = now.getFullYear();
  const month      = now.getMonth();
  const TODAY      = now.getDate();
  const WD_LABELS  = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const WD_NAMES   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  const FIRST_DAY = new Date(year, month, 1).getDay();
  const DAYS      = new Date(year, month + 1, 0).getDate();

  const monthAppts = appointments.filter(a => {
    const d = new Date(a.scheduledAt);
    return d.getFullYear() === year && d.getMonth() === month;
  });

  const eventsByDay = monthAppts.reduce<Record<number, Appointment[]>>((acc, a) => {
    const d = new Date(a.scheduledAt).getDate();
    acc[d] = [...(acc[d] ?? []), a];
    return acc;
  }, {});

  const visibleEvents = selDay
    ? (eventsByDay[selDay] ?? [])
    : monthAppts.slice().sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: '#1E1F1A' }}>{MONTH_NAMES[month]} {year}</span>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: '#A8A595' }}>{monthAppts.length} EVENT{monthAppts.length !== 1 ? 'S' : ''}</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 3, marginBottom: 4 }}>
        {WD_LABELS.map((x, i) => (
          <div key={i} style={{ textAlign: 'center', fontSize: 10, fontWeight: 700, color: '#A8A595', fontFamily: "'IBM Plex Mono', monospace" }}>{x}</div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 3 }}>
        {Array.from({ length: FIRST_DAY }).map((_, i) => (
          <div key={`e${i}`} style={{ height: 34 }} />
        ))}
        {Array.from({ length: DAYS }, (_, i) => i + 1).map(d => {
          const evs = eventsByDay[d] ?? [];
          const isT = d === TODAY, isS = d === selDay;
          return (
            <div key={d} onClick={() => setSelDay(isS ? null : d)} style={{
              height: 34, borderRadius: 8, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer',
              background: isS ? '#E3EDE6' : isT ? '#F2EDE0' : 'transparent',
              border: `1.5px solid ${isS ? '#1B5E4B' : isT ? '#D8D0BE' : 'transparent'}`,
            }}>
              <span style={{ fontSize: 12, fontWeight: isT ? 800 : 600, color: isT ? '#164A3B' : evs.length ? '#33332B' : '#A8A595', fontVariantNumeric: 'tabular-nums' }}>{d}</span>
              {evs.length > 0 && (
                <div style={{ display: 'flex', gap: 2, height: 5 }}>
                  {evs.slice(0, 3).map((_, j) => (
                    <span key={j} style={{ width: 5, height: 5, borderRadius: '50%', background: '#1B5E4B' }} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ height: 1, background: '#ECE6D6', margin: '12px 0' }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: '#1E1F1A' }}>
          {selDay ? `${MONTH_NAMES[month].slice(0, 3)} ${selDay}` : 'This month'}
        </span>
        {selDay
          ? <button onClick={() => setSelDay(null)} style={{ fontSize: 11, fontWeight: 700, color: '#1B5E4B', background: 'none', border: 'none', cursor: 'pointer' }}>Clear</button>
          : <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: '#A8A595' }}>{visibleEvents.length} events</span>
        }
      </div>
      <div style={{ maxHeight: 196, overflowY: 'auto' }}>
        {visibleEvents.length === 0
          ? <div style={{ padding: '14px 0', fontSize: 12.5, color: '#A8A595', textAlign: 'center' }}>
              {monthAppts.length === 0 ? 'No appointments this month.' : 'No appointments on this day.'}
            </div>
          : visibleEvents.map((a, i) => {
              const d      = new Date(a.scheduledAt);
              const dayNum = d.getDate();
              const isPast = d < now;
              return (
                <div key={a.id} style={{
                  display: 'flex', alignItems: 'center', gap: 11, padding: '9px 0',
                  borderTop: i ? '1px solid #F0EBDD' : 'none',
                  opacity: isPast ? 0.55 : 1,
                }}>
                  <div style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, background: '#1B5E4B', flexShrink: 0 }} />
                  <div style={{ flexShrink: 0, width: 38, textAlign: 'center' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, fontWeight: 600, color: '#A8A595' }}>{WD_NAMES[d.getDay()]}</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#4A4A3F', lineHeight: 1 }}>{dayNum}</div>
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#33332B' }}>{a.doctorName}</div>
                    <div style={{ fontSize: 11.5, color: '#7C7B6E' }}>
                      {a.location ? `${a.location} · ` : ''}{d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()}
                    </div>
                  </div>
                </div>
              );
            })
        }
      </div>
    </div>
  );
}

/* ═════════════════════════════════════════════════════════ TREND INSIGHTS ═ */

function TrendInsights({ items, loading }: { items: InsightItem[]; loading: boolean }) {
  return (
    <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', padding: '18px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <div style={{ width: 26, height: 26, borderRadius: 8, background: 'linear-gradient(135deg,#1B5E4B,#2E8B66)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="#FCFAF5" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2.5l1.6 3.9 3.9 1.6-3.9 1.6L9 13.5 7.4 9.6 3.5 8l3.9-1.6z" /></svg>
          </div>
          <span style={{ fontSize: 14, fontWeight: 800, color: '#1E1F1A' }}>Trend insights</span>
        </div>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.08em', color: '#A8A595', background: '#F2EDE0', border: '1px solid #ECE6D6', padding: '3px 7px', borderRadius: 6 }}>AI INSIGHTS</span>
      </div>
      {loading
        ? <div style={{ padding: '14px 0', fontSize: 12.5, color: '#A8A595', textAlign: 'center' }}>Loading insights…</div>
        : items.length === 0
        ? <div style={{ padding: '14px 0', fontSize: 12.5, color: '#A8A595', textAlign: 'center' }}>No insights yet</div>
        : items.map((ins, i) => (
          <div key={i} style={{ display: 'flex', gap: 11, padding: i ? '13px 0' : '14px 0 13px', borderTop: i ? '1px solid #F0EBDD' : 'none' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: ins.dot, marginTop: 4, flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#33332B', marginBottom: 3 }}>{ins.title}</div>
              <div style={{ fontSize: 12.5, color: '#7C7B6E', lineHeight: 1.5 }}>{ins.body}</div>
            </div>
          </div>
        ))
      }
    </div>
  );
}

/* ═══════════════════════════════════════════════════════ RECENT REPORTS ═ */

function RecentReports({ records }: { records: RecordListItem[] }) {
  const navigate = useNavigate();

  const REPORTS = records.length > 0
    ? records.slice(0, 3).map(r => ({
        title: r.doctorName ?? r.recordType.replace('_', ' '),
        date: new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(),
        id: r.id,
      }))
    : [];

  return (
    <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', padding: '18px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: '#1E1F1A' }}>Recent reports</span>
        <button onClick={() => navigate('/reports')} style={{ fontSize: 11.5, fontWeight: 700, color: '#1B5E4B', background: 'none', border: 'none', cursor: 'pointer' }}>View all</button>
      </div>
      {REPORTS.length === 0
        ? <div style={{ padding: '14px 0', fontSize: 12.5, color: '#A8A595', textAlign: 'center' }}>No reports yet</div>
        : REPORTS.map((r, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: i ? '11px 0' : '11px 0', borderTop: i ? '1px solid #F0EBDD' : 'none' }}>
            <div style={{ flexShrink: 0, width: 34, height: 34, borderRadius: 9, background: '#F2EDE0', border: '1px solid #ECE6D6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="#7C7B6E" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 2.5h6l4 4v9H4z" /><path d="M10 2.5v4h4M6.5 10h5M6.5 12.5h5" /></svg>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#33332B' }}>{r.title}</div>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: '#A8A595' }}>{r.date}</div>
            </div>
            <span style={{ fontSize: 10.5, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: '#E3EDE6', color: '#23795A', border: '1px solid #CDE2D2' }}>Analyzed</span>
          </div>
        ))
      }
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ DASHBOARD ═ */

export default function Dashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [records, setRecords]         = useState<RecordListItem[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [vitals, setVitals]           = useState<VitalReading[]>([]);
  const [vitalsLoading, setVitalsLoading] = useState(true);
  const [timeRange, setTimeRange]     = useState<TimeRange>('6M');
  const [chartStyle, setChartStyle]   = useState<ChartStyle>('Area');
  const [expandedChart, setExpandedChart] = useState<ChartKey | null>(null);

  useEffect(() => {
    if (!profile) return;
    Promise.all([
      api.records.list(profile.id).then(setRecords).catch(() => {}),
      api.profiles.listAppointments(profile.id).then(setAppointments).catch(() => {}),
      api.profiles.listVitals(profile.id)
        .then(v => { setVitals(v); setVitalsLoading(false); })
        .catch(() => setVitalsLoading(false)),
    ]);
  }, [profile]);

  const chartData = useMemo(() => buildChartData(vitals, timeRange), [vitals, timeRange]);
  const latest = useMemo(() => getLatest(vitals), [vitals]);
  const insights = useMemo(() => computeInsights(vitals), [vitals]);
  const rangeLabel = timeRange === '3M' ? '3 months' : timeRange === '6M' ? '6 months' : '12 months';

  // Derived vital values
  const lSys = latest.systolic?.value;
  const lDia = latest.diastolic?.value;
  const lGlu = latest.glucose?.value;
  const lLdl = latest.ldl?.value;
  const lWt  = latest.weight?.value;
  const lHb  = latest.hemoglobin?.value;
  const lHt  = latest.height?.value;
  const bmi  = lWt && lHt ? (lWt / ((lHt / 100) ** 2)).toFixed(1) : undefined;

  // Trend labels
  const bpTrend = getTrend(vitals, 'systolic');
  const bpTrendLabel = bpTrend
    ? `▼ ${(bpTrend.first - bpTrend.last).toFixed(0)}/${(getTrend(vitals, 'diastolic')?.first ?? 0 - (getTrend(vitals, 'diastolic')?.last ?? 0)).toFixed(0)} since start`
    : '';
  const ldlTrend = getTrend(vitals, 'ldl');
  const ldlTrendLabel = ldlTrend
    ? `▼ ${(((ldlTrend.first - ldlTrend.last) / ldlTrend.first) * 100).toFixed(0)}% since start`
    : '';
  const hbTrend = getTrend(vitals, 'hemoglobin');
  const hbTrendLabel = hbTrend
    ? `▲ ${(hbTrend.last - hbTrend.first).toFixed(1)} since start`
    : '';

  const isArea = chartStyle === 'Area';
  const ChartComponent = isArea ? AreaChart : LineChart;
  const DataSeries = isArea ? Area : Line;

  const commonSeriesProps = (color: string, gradId: string) => ({
    type: 'monotone' as const,
    stroke: color, strokeWidth: 2.4,
    fill: isArea ? `url(#${gradId})` : 'none',
    dot: { fill: '#FCFAF5', stroke: color, strokeWidth: 2, r: 2.2 },
    activeDot: { r: 4 },
  });

  const GRADS = [
    { id: 'gradSys', color: '#1B5E4B' },
    { id: 'gradDia', color: '#7FB39A' },
    { id: 'gradGlu', color: '#1B5E4B' },
    { id: 'gradLdl', color: '#A8443A' },
    { id: 'gradHdl', color: '#23795A' },
    { id: 'gradTot', color: '#2C3A33' },
    { id: 'gradWt',  color: '#1B5E4B' },
    { id: 'gradHb',  color: '#A86B2A' },
  ];

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {/* ── Top bar ──────────────────────────────────────────────────── */}
        <header style={{
          position: 'sticky', top: 0, zIndex: 5,
          background: 'rgba(233,227,214,0.82)', backdropFilter: 'blur(8px)',
          borderBottom: '1px solid #E7E0D0', padding: '18px 32px',
          display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 25, fontWeight: 600, color: '#1E1F1A', letterSpacing: '-0.01em', fontFamily: "'Newsreader', serif" }}>Health Overview</h1>
            <p style={{ margin: 0, fontSize: 12.5, color: '#7C7B6E' }}>
              {profile?.name ?? 'User'} · {lWt ? 'Real-time data' : 'No vitals yet'}
            </p>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div onClick={() => navigate('/profile')} title="Open your profile" style={{ width: 38, height: 38, borderRadius: '50%', background: '#1E1F1A', color: '#FCFAF5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>
              {(profile?.name ?? 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
            </div>
          </div>
        </header>

        <main style={{ padding: '26px 32px 40px', display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* ── Vital summary cards ───────────────────────────────────── */}
          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
            {vitalsLoading ? (
              <>
                {[1,2,3,4,5].map(i => (
                  <div key={i} style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, padding: '16px', height: 160, opacity: 0.5 }} />
                ))}
              </>
            ) : lSys && lDia && lGlu && lLdl && lWt && lHb ? (
              <>
                <VitalCard
                  title="Blood Pressure"
                  value={`${Math.round(lSys)}/${Math.round(lDia)}`}
                  unit="mmHg"
                  status={bpStatus(lSys, lDia)}
                  trendLabel={bpTrendLabel}
                  trendColor="#23795A"
                  sparkData={getSparkline(vitals, 'systolic', 6)}
                  sparkColor="#1B5E4B"
                />
                <VitalCard
                  title="Fasting Glucose"
                  value={Math.round(lGlu).toString()}
                  unit="mg/dL"
                  status={glucStatus(lGlu)}
                  trendLabel=""
                  trendColor="#7C7B6E"
                  sparkData={getSparkline(vitals, 'glucose', 6)}
                  sparkColor="#1B5E4B"
                  sub="HbA1c: 5.6%"
                />
                <VitalCard
                  title="LDL Cholesterol"
                  value={Math.round(lLdl).toString()}
                  unit="mg/dL"
                  status={ldlStatus(lLdl)}
                  trendLabel={ldlTrendLabel}
                  trendColor="#23795A"
                  sparkData={getSparkline(vitals, 'ldl', 6)}
                  sparkColor="#A86B2A"
                />
                <VitalCard
                  title="Weight"
                  value={lWt.toFixed(1)}
                  unit="kg"
                  status={wgtStatus(lWt, lHt)}
                  trendLabel=""
                  trendColor="#7C7B6E"
                  sparkData={getSparkline(vitals, 'weight', 6)}
                  sparkColor="#1B5E4B"
                  sub={`BMI: ${bmi}`}
                />
                <VitalCard
                  title="Hemoglobin"
                  value={lHb.toFixed(1)}
                  unit="g/dL"
                  status={hbStatus(lHb)}
                  trendLabel={hbTrendLabel}
                  trendColor={hbTrendLabel.startsWith('▲') ? '#23795A' : '#7C7B6E'}
                  sparkData={getSparkline(vitals, 'hemoglobin', 6)}
                  sparkColor="#A86B2A"
                />
              </>
            ) : (
              <div style={{ gridColumn: '1 / -1', padding: '40px 20px', textAlign: 'center', color: '#A8A595', fontSize: 14 }}>
                No vital data available
              </div>
            )}
          </section>

          {/* ── Trends heading ────────────────────────────────────────── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#1E1F1A', letterSpacing: '-0.01em' }}>Trends over time</h2>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: '#A8A595' }}>Last {rangeLabel}</span>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {/* Time range */}
              <div style={{ display: 'flex', gap: 2, background: '#ECE6D6', padding: 4, borderRadius: 10 }}>
                {(['3M', '6M', '12M'] as TimeRange[]).map(r => (
                  <button key={r} onClick={() => setTimeRange(r)} style={{
                    padding: '6px 12px', borderRadius: 7, border: 'none', cursor: 'pointer',
                    background: timeRange === r ? '#FCFAF5' : 'transparent',
                    color: timeRange === r ? '#1B5E4B' : '#A8A595',
                    fontWeight: 700, fontSize: 11.5, fontFamily: 'inherit',
                    boxShadow: timeRange === r ? '0 1px 3px rgba(40,34,18,0.08)' : 'none',
                  }}>{r}</button>
                ))}
              </div>
              {/* Chart style */}
              <div style={{ display: 'flex', gap: 2, background: '#ECE6D6', padding: 4, borderRadius: 10 }}>
                {(['Area', 'Line'] as ChartStyle[]).map(s => (
                  <button key={s} onClick={() => setChartStyle(s)} style={{
                    padding: '6px 12px', borderRadius: 7, border: 'none', cursor: 'pointer',
                    background: chartStyle === s ? '#FCFAF5' : 'transparent',
                    color: chartStyle === s ? '#1B5E4B' : '#A8A595',
                    fontWeight: 700, fontSize: 11.5, fontFamily: 'inherit',
                    boxShadow: chartStyle === s ? '0 1px 3px rgba(40,34,18,0.08)' : 'none',
                  }}>{s}</button>
                ))}
              </div>
            </div>
          </div>

          {/* ── Charts + side panels ──────────────────────────────────── */}
          <section style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>

            {/* Left: charts */}
            <div style={{ flex: '3 1 600px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>

              {/* Shared defs for gradients */}
              <svg width="0" height="0" style={{ position: 'absolute' }}>
                <defs>
                  {GRADS.map(g => (
                    <linearGradient key={g.id} id={g.id} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={g.color} stopOpacity={0.14} />
                      <stop offset="95%" stopColor={g.color} stopOpacity={0} />
                    </linearGradient>
                  ))}
                </defs>
              </svg>

              {/* BP chart */}
              <ChartCard
                title="Blood Pressure" sub="SYSTOLIC / DIASTOLIC · mmHg" height={236}
                onExpand={() => setExpandedChart('bp')}
                legend={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <LegendItem color="#1B5E4B" label="Systolic" />
                    <LegendItem color="#7FB39A" label="Diastolic" />
                  </div>
                }
              >
                <ResponsiveContainer width="100%" height="100%">
                  <ChartComponent data={chartData} margin={{ top: 16, right: 18, left: 0, bottom: 12 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="month" {...chartXAxisProps} />
                    <YAxis domain={[60, 140]} {...chartYAxisProps} />
                    <RCTooltip contentStyle={tooltipStyle} />
                    {/* @ts-ignore */}
                    <DataSeries dataKey="systolic" name="Systolic" {...commonSeriesProps('#1B5E4B', 'gradSys')} />
                    {/* @ts-ignore */}
                    <DataSeries dataKey="diastolic" name="Diastolic" {...commonSeriesProps('#7FB39A', 'gradDia')} />
                  </ChartComponent>
                </ResponsiveContainer>
              </ChartCard>

              {/* Glucose + Cholesterol row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 18 }}>
                <ChartCard title="Blood Glucose" sub="FASTING · mg/dL" height={196} onExpand={() => setExpandedChart('glu')}
                  legend={<span style={{ fontSize: 11, fontWeight: 600, color: '#7C7B6E' }}>HbA1c 5.6%</span>}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <ChartComponent data={chartData} margin={{ top: 16, right: 18, left: 0, bottom: 12 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="month" {...chartXAxisProps} />
                      <YAxis domain={[70, 120]} {...chartYAxisProps} />
                      <RCTooltip contentStyle={tooltipStyle} />
                      {/* @ts-ignore */}
                      <DataSeries dataKey="glucose" name="Glucose" {...commonSeriesProps('#1B5E4B', 'gradGlu')} />
                    </ChartComponent>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Cholesterol" sub="LIPID PANEL · mg/dL" height={196} onExpand={() => setExpandedChart('chol')}
                  legend={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <LegendItem color="#2C3A33" label="Total" />
                      <LegendItem color="#A8443A" label="LDL" />
                      <LegendItem color="#23795A" label="HDL" />
                    </div>
                  }
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <ChartComponent data={chartData} margin={{ top: 16, right: 18, left: 0, bottom: 12 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="month" {...chartXAxisProps} />
                      <YAxis domain={[30, 220]} {...chartYAxisProps} />
                      <RCTooltip contentStyle={tooltipStyle} />
                      {/* @ts-ignore */}
                      <DataSeries dataKey="total" name="Total" {...commonSeriesProps('#2C3A33', 'gradTot')} fill="none" />
                      {/* @ts-ignore */}
                      <DataSeries dataKey="ldl" name="LDL" {...commonSeriesProps('#A8443A', 'gradLdl')} fill="none" />
                      {/* @ts-ignore */}
                      <DataSeries dataKey="hdl" name="HDL" {...commonSeriesProps('#23795A', 'gradHdl')} fill="none" />
                    </ChartComponent>
                  </ResponsiveContainer>
                </ChartCard>
              </div>

              {/* Weight + Hemoglobin row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 18 }}>
                <ChartCard title="Weight & BMI" sub="BODY WEIGHT · kg" height={196} onExpand={() => setExpandedChart('wt')}
                  legend={<span style={{ fontSize: 11, fontWeight: 600, color: '#7C7B6E' }}>BMI {bmi}</span>}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <ChartComponent data={chartData} margin={{ top: 16, right: 18, left: 0, bottom: 12 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="month" {...chartXAxisProps} />
                      <YAxis domain={[66, 76]} {...chartYAxisProps} />
                      <RCTooltip contentStyle={tooltipStyle} />
                      {/* @ts-ignore */}
                      <DataSeries dataKey="weight" name="Weight" {...commonSeriesProps('#1B5E4B', 'gradWt')} />
                    </ChartComponent>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Hemoglobin" sub="CBC · g/dL" height={196} onExpand={() => setExpandedChart('hb')}
                  legend={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 600, color: '#23795A' }}>
                      <span style={{ width: 10, height: 8, borderRadius: 2, background: '#E3EDE6', border: '1px solid #CDE2D2' }} />
                      Healthy ≥ 12
                    </span>
                  }
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <ChartComponent data={chartData} margin={{ top: 16, right: 18, left: 0, bottom: 12 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="month" {...chartXAxisProps} />
                      <YAxis domain={[10, 14]} {...chartYAxisProps} />
                      <RCTooltip contentStyle={tooltipStyle} />
                      <ReferenceArea y1={12} y2={14} fill="#23795A" fillOpacity={0.08} />
                      {/* @ts-ignore */}
                      <DataSeries dataKey="hb" name="Hemoglobin" {...commonSeriesProps('#A86B2A', 'gradHb')} />
                    </ChartComponent>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
            </div>

            {/* Right: side panels */}
            <div style={{ flex: '1 1 320px', minWidth: 300, maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 18 }}>
              <TrendInsights items={insights} loading={vitalsLoading} />
              {/* Family Calendar card */}
              <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', padding: '18px 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                  <span style={{ fontSize: 14, fontWeight: 800, color: '#1E1F1A', whiteSpace: 'nowrap' }}>Family Calendar</span>
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.08em', color: '#A8A595', background: '#F2EDE0', border: '1px solid #ECE6D6', padding: '3px 7px', borderRadius: 6, whiteSpace: 'nowrap' }}>ALL MEMBERS</span>
                </div>
                <FamilyCalendar appointments={appointments} />
              </div>
              <RecentReports records={records} />
            </div>
          </section>



        </main>
      </div>

      {/* Chart modal */}
      {expandedChart && (
        <ChartModal
          chartKey={expandedChart}
          data={chartData}
          chartStyle={chartStyle}
          insights={insights}
          onClose={() => setExpandedChart(null)}
        />
      )}
    </>
  );
}
