import React from "react";

interface SparklineProps {
  values: number[];
  positive?: boolean;
  belowThreshold?: boolean;
}

export const Sparkline: React.FC<SparklineProps> = ({
  values,
  positive = true,
  belowThreshold = false,
}) => {
  const width = 92;
  const height = 26;
  const pad = 3;

  if (belowThreshold || values.length < 2) {
    return (
      <div
        className="flex h-[26px] w-[92px] items-center justify-center text-[11px] text-slate-600"
        title={belowThreshold ? "Below 1,000 stream visibility threshold" : "Insufficient history"}
      >
        <span className="h-[1px] w-14 border-b border-dashed border-slate-700" />
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const points = values.map((val, idx) => {
    const x = pad + (idx / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - min) / span) * (height - pad * 2);
    return { x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)},${height} L${points[0].x.toFixed(1)},${height} Z`;

  const stroke = positive ? "#1ED760" : "#94A3B8";
  const last = points[points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      aria-label="14-day stream trend"
    >
      <path d={areaPath} fill={stroke} fillOpacity={0.12} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r={2.2} fill={stroke} />
    </svg>
  );
};
