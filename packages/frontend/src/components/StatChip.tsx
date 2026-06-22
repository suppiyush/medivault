interface StatChipProps {
  label: string;
  value: string | number;
  sub?: string;
  colorClass?: string;
}

export default function StatChip({ label, value, sub, colorClass = 'text-teal' }: StatChipProps) {
  return (
    <div className="bg-white border border-slate-100 shadow-card rounded-xl px-4 py-3 flex flex-col gap-0.5">
      <span className={`text-xl font-bold ${colorClass}`}>{value}</span>
      <span className="text-xs font-medium text-slate-700">{label}</span>
      {sub && <span className="text-[10px] text-slate-400">{sub}</span>}
    </div>
  );
}
