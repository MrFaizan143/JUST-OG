import React from 'react';

/**
 * Smooth dotted area/curve sparkline for Hero Metric Card with floating matte-black callout pill
 * and softly pulsing live dot on the latest point.
 */
export const HeroDottedCurve: React.FC<{
  values: number[];
  calloutLabel: string;
}> = ({ values, calloutLabel }) => {
  const safeVals = values.length >= 2 ? values : [0, 200, 150, 320, 480];
  const max = Math.max(1, ...safeVals);
  const w = 320;
  const h = 80;
  const padX = 12;
  const padTop = 16;
  const padBot = 10;

  const points = safeVals.map((v, i) => {
    const x = padX + (i / (safeVals.length - 1)) * (w - padX * 2);
    const y = h - padBot - (v / max) * (h - padTop - padBot);
    return { x, y, v };
  });

  // Smooth cubic bezier path
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = (prev.x + curr.x) / 2;
    d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  const areaD = `${d} L ${points[points.length - 1].x} ${h - 2} L ${points[0].x} ${h - 2} Z`;
  const last = points[points.length - 1];

  const lastLeftPct = (last.x / w) * 100;
  const lastTopPct = (last.y / h) * 100;

  return (
    <div className="relative w-full overflow-hidden rounded-[12px] pt-7">
      {/* Floating matte-black callout pill anchored above latest point */}
      <div
        className="absolute right-2 top-0 z-10 inline-flex items-center gap-1.5 rounded-full bg-[#141518] dark:bg-white px-2.5 py-1 text-[10px] font-mono font-medium tabular-nums text-white dark:text-[#141518] shadow-sm whitespace-nowrap"
      >
        <span className="breathe-dot w-1.5 h-1.5 rounded-full bg-emerald-400 dark:bg-emerald-600" aria-hidden="true" />
        {calloutLabel}
      </div>

      <div className="relative w-full h-[80px]">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-full block overflow-visible"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="heroCurveFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <path d={areaD} fill="url(#heroCurveFill)" className="text-ink" />
          <path
            d={d}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="3 4"
            strokeLinecap="round"
            className="text-ink/75"
          />
          {points.slice(0, -1).map((pt, i) => (
            <circle
              key={i}
              cx={pt.x}
              cy={pt.y}
              r={2.2}
              className="fill-ink/40"
            />
          ))}
          {/* Vertical guide to latest point */}
          <line
            x1={last.x}
            y1={last.y + 5}
            x2={last.x}
            y2={h - 2}
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeDasharray="2 3"
            className="text-ink"
          />
        </svg>

        {/* Crisp aspect-ratio-safe live dot & pulsing halo overlay */}
        <span
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
          style={{ left: `${lastLeftPct}%`, top: `${lastTopPct}%` }}
          aria-hidden="true"
        >
          <span className="live-ring-halo absolute w-5 h-5 rounded-full bg-emerald-400/40 dark:bg-emerald-400/50" />
          <span className="relative w-2.5 h-2.5 rounded-full bg-[#141518] dark:bg-white ring-2 ring-white dark:ring-[#141518]" />
        </span>
      </div>
    </div>
  );
};

/**
 * Animated circular progress ring with glowing moving tip for active station cards.
 */
export const LiveTimerRing: React.FC<{
  progress: number; // 0..1
  isOpenSession?: boolean;
  isRunning: boolean;
  isOvertime?: boolean;
  inverted?: boolean; // Matte-black featured card
  size?: number;
}> = ({
  progress,
  isOpenSession = false,
  isRunning,
  isOvertime = false,
  inverted = false,
  size = 44,
}) => {
  const stroke = 3.5;
  const radius = (size - stroke * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = isOpenSession ? 0.68 : Math.max(0.04, Math.min(1, progress));
  const dashOffset = circumference * (1 - clamped);
  const cx = size / 2;
  const cy = size / 2;

  // Moving tip position around circle (starts at -90deg top)
  const angleRad = (clamped * 2 * Math.PI) - Math.PI / 2;
  const tipX = cx + radius * Math.cos(angleRad);
  const tipY = cy + radius * Math.sin(angleRad);

  const trackColor = inverted ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.10)';
  const strokeColor = isOvertime
    ? inverted
      ? '#FDA4AF'
      : '#DC2626'
    : isRunning
      ? inverted
        ? '#6EE7B7'
        : '#16A34A'
      : inverted
        ? '#FDE68A'
        : '#D97706';

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill="none"
        stroke={trackColor}
        strokeWidth={stroke}
      />
      <g className={isOpenSession && isRunning ? 'open-ring-orbit' : undefined}>
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
        {isRunning && (
          <>
            <circle
              cx={tipX}
              cy={tipY}
              r={5.5}
              fill={strokeColor}
              fillOpacity={0.3}
              className="live-ring-halo"
            />
            <circle cx={tipX} cy={tipY} r={2.8} fill={strokeColor} />
          </>
        )}
      </g>
      <circle
        cx={cx}
        cy={cy}
        r={2.5}
        fill={strokeColor}
        className={isRunning ? 'breathe-dot' : undefined}
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      />
    </svg>
  );
};

/**
 * Smooth horizontal progress track with active shimmer sweep and pulsing leading tip.
 */
export const LiveProgressTrack: React.FC<{
  percent: number;
  isRunning: boolean;
  isOvertime?: boolean;
  inverted?: boolean;
}> = ({ percent, isRunning, isOvertime = false, inverted = false }) => {
  const clamped = Math.max(6, Math.min(100, Math.round(percent)));
  const fillClass = isOvertime
    ? inverted
      ? 'bg-rose-300'
      : 'bg-rose-500'
    : isRunning
      ? inverted
        ? 'bg-emerald-300'
        : 'bg-emerald-500'
      : inverted
        ? 'bg-amber-200'
        : 'bg-amber-500';

  return (
    <div
      className={`relative w-full h-[5px] rounded-full overflow-hidden ${
        inverted ? 'bg-white/12' : 'bg-ink/[0.08]'
      }`}
      aria-hidden="true"
    >
      <div
        className={`relative h-full rounded-full transition-all duration-700 ease-out overflow-hidden ${fillClass} ${
          isRunning ? 'progress-shimmer' : ''
        }`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};

/**
 * Animated liquid-fill battery wave bar for docked controllers in GearView.
 */
export const ChargingBatteryWave: React.FC<{
  percent: number;
}> = ({ percent }) => {
  const clamped = Math.max(8, Math.min(100, Math.round(percent)));
  return (
    <div className="relative h-6 w-full rounded-[10px] bg-ink/[0.06] border border-hairline overflow-hidden">
      {/* Liquid fill container */}
      <div
        className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#2E9B6E] to-[#34D399] transition-all duration-700 ease-out flex items-center"
        style={{ width: `${clamped}%` }}
      >
        {/* Subtle animated crest wave overlay along right edge */}
        <svg
          className="battery-wave absolute inset-0 w-[200%] h-full opacity-35"
          viewBox="0 0 200 24"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 10 Q 25 2, 50 10 T 100 10 T 150 10 T 200 10 V 24 H 0 Z"
            fill="#FFFFFF"
          />
        </svg>
      </div>
      <div className="relative z-10 h-full px-2.5 flex items-center justify-between text-[10px] font-mono tabular-nums font-semibold">
        <span className={clamped >= 42 ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.2)]' : 'text-ink'}>
          Charging
        </span>
        <span className={clamped >= 42 ? 'w-1.5 h-1.5 rounded-full bg-white/85 breathe-dot' : 'w-1.5 h-1.5 rounded-full bg-emerald-500 breathe-dot'} aria-hidden="true" />
      </div>
    </div>
  );
};

/**
 * Minimalist editorial SVG hardware illustrations for the visual Setup Store.
 */
export const HardwareGlyph: React.FC<{ itemId: string; className?: string }> = ({
  itemId,
  className = 'w-14 h-14',
}) => {
  switch (itemId) {
    case 'itm-ps5':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <path d="M22 10c-2 6-3 18-3 44h26c0-26-1-38-3-44H22Z" fill="#141518" />
          <path d="M18 11c-2 7-2 22-1 43h5V11h-4Z" fill="#FFFFFF" stroke="#141518" strokeWidth="1.8" />
          <path d="M46 11c2 7 2 22 1 43h-5V11h4Z" fill="#FFFFFF" stroke="#141518" strokeWidth="1.8" />
          <path d="M31 15v14" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="30" y="42" width="4" height="6" rx="1" fill="#9CA3AF" />
        </svg>
      );
    case 'itm-xbox':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="20" y="10" width="24" height="44" rx="3" fill="#141518" />
          <ellipse cx="32" cy="15" rx="9" ry="2.2" fill="#22C55E" fillOpacity="0.6" />
          <circle cx="26" cy="24" r="2.2" fill="#FFFFFF" />
          <rect x="25" y="44" width="14" height="2.2" rx="1" fill="#374151" />
        </svg>
      );
    case 'itm-pc':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="8" y="14" width="32" height="22" rx="3" fill="#141518" />
          <rect x="11" y="17" width="26" height="16" rx="1.5" fill="#CFE6FA" />
          <path d="M19 36v6M29 36v6M15 42h18" stroke="#141518" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="44" y="14" width="12" height="34" rx="2.5" fill="#FFFFFF" stroke="#141518" strokeWidth="1.8" />
          <circle cx="50" cy="24" r="3" fill="#E6DDF7" stroke="#141518" strokeWidth="1.4" />
          <circle cx="50" cy="34" r="3" fill="#FCE3D8" stroke="#141518" strokeWidth="1.4" />
          <circle cx="50" cy="43" r="1.5" fill="#10B981" />
        </svg>
      );
    case 'itm-tv':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="6" y="14" width="52" height="30" rx="3.5" fill="#141518" />
          <rect x="9" y="17" width="46" height="24" rx="2" fill="url(#tvGrad)" />
          <path d="M24 44v6M40 44v6M18 50h28" stroke="#141518" strokeWidth="2.2" strokeLinecap="round" />
          <defs>
            <linearGradient id="tvGrad" x1="9" y1="17" x2="55" y2="41" gradientUnits="userSpaceOnUse">
              <stop stopColor="#CFE6FA" />
              <stop offset="0.5" stopColor="#E6DDF7" />
              <stop offset="1" stopColor="#FCE3D8" />
            </linearGradient>
          </defs>
        </svg>
      );
    case 'itm-ctrl':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <path d="M18 22c-6 0-10 8-10 18 0 6 4 10 8 8l6-7h20l6 7c4 2 8-2 8-8 0-10-4-18-10-18H18Z" fill="#FFFFFF" stroke="#141518" strokeWidth="2" />
          <rect x="24" y="23" width="16" height="7" rx="2" fill="#141518" />
          <path d="M16 32h6M19 29v6" stroke="#141518" strokeWidth="2" strokeLinecap="round" />
          <circle cx="44" cy="30" r="1.8" fill="#60A5FA" />
          <circle cx="47" cy="33" r="1.8" fill="#F472B6" />
          <circle cx="41" cy="33" r="1.8" fill="#34D399" />
          <circle cx="44" cy="36" r="1.8" fill="#FBBF24" />
        </svg>
      );
    case 'itm-seating':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="18" y="10" width="28" height="28" rx="6" fill="#FCE3D8" stroke="#141518" strokeWidth="2" />
          <rect x="14" y="34" width="36" height="10" rx="4" fill="#141518" />
          <path d="M14 28v8M50 28v8M32 44v9M22 53h20" stroke="#141518" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'itm-power':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="10" y="14" width="44" height="18" rx="4" fill="#FFFFFF" stroke="#141518" strokeWidth="2" />
          <path d="M16 26h32" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" />
          <path d="M34 36l-6 10h6l-4 10" stroke="#141518" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="46" cy="21" r="2" fill="#10B981" />
        </svg>
      );
    case 'itm-net':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="10" y="34" width="44" height="14" rx="4" fill="#141518" />
          <circle cx="20" cy="41" r="2" fill="#34D399" />
          <circle cx="27" cy="41" r="2" fill="#60A5FA" />
          <path d="M22 28a14 14 0 0 1 20 0M16 22a22 22 0 0 1 32 0" stroke="#141518" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'itm-tuck':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="14" y="10" width="26" height="44" rx="4" fill="#E4F4F0" stroke="#141518" strokeWidth="2" />
          <rect x="18" y="14" width="18" height="24" rx="2" fill="#FFFFFF" stroke="#141518" strokeWidth="1.4" />
          <rect x="21" y="21" width="5" height="9" rx="1" fill="#FCA5A5" />
          <rect x="28" y="19" width="5" height="11" rx="1" fill="#93C5FD" />
          <rect x="44" y="34" width="12" height="20" rx="2" fill="#141518" />
          <rect x="46" y="26" width="8" height="10" fill="#FFFFFF" stroke="#141518" strokeWidth="1.4" />
        </svg>
      );
    case 'itm-pool':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="8" y="20" width="48" height="26" rx="5" fill="#141518" />
          <rect x="12" y="24" width="40" height="18" rx="3" fill="#2E9B6E" />
          <circle cx="24" cy="33" r="3" fill="#FFFFFF" />
          <circle cx="38" cy="30" r="2.2" fill="#FDE047" />
          <circle cx="42" cy="34" r="2.2" fill="#F87171" />
          <circle cx="38" cy="36" r="2.2" fill="#60A5FA" />
        </svg>
      );
    case 'itm-sim':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <circle cx="32" cy="28" r="14" stroke="#141518" strokeWidth="4" />
          <circle cx="32" cy="28" r="4" fill="#141518" />
          <path d="M18 28h10M36 28h10M32 32v10" stroke="#141518" strokeWidth="3" strokeLinecap="round" />
          <rect x="16" y="48" width="32" height="5" rx="2.5" fill="#E6DDF7" stroke="#141518" strokeWidth="1.6" />
        </svg>
      );
    case 'itm-vr':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="10" y="22" width="44" height="22" rx="8" fill="#141518" />
          <rect x="15" y="26" width="34" height="14" rx="5" fill="#E6DDF7" />
          <path d="M32 40c-2 0-3-2-3-2h6s-1 2-3 2Z" fill="#141518" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect x="12" y="14" width="40" height="36" rx="8" fill="#E6DDF7" stroke="#141518" strokeWidth="1.8" />
          <circle cx="32" cy="32" r="9" fill="#FFFFFF" stroke="#141518" strokeWidth="1.8" />
          <circle cx="32" cy="32" r="3" fill="#141518" />
        </svg>
      );
  }
};

/**
 * Mini vertical bar sparkline for 2x2 KPI tiles (Occupancy %, Avg Session).
 */
export const MiniBarSparkline: React.FC<{
  values: number[];
  highlightLast?: boolean;
}> = ({ values, highlightLast = true }) => {
  const max = Math.max(1, ...values);
  return (
    <div className="flex items-end gap-[4px] h-8" aria-hidden="true">
      {values.map((v, i) => {
        const pct = Math.max(16, Math.round((v / max) * 100));
        const isLast = highlightLast && i === values.length - 1;
        return (
          <div
            key={i}
            className={`w-[5px] rounded-full transition-all duration-300 ${
              isLast ? 'bg-[#141518] dark:bg-white' : 'bg-ink/15'
            }`}
            style={{ height: `${pct}%` }}
          />
        );
      })}
    </div>
  );
};

/**
 * Dashed horizontal progress ticks for Charging Docks / Turnaround KPI tile.
 */
export const DashedProgressTicks: React.FC<{
  filled: number;
  total: number;
}> = ({ filled, total }) => {
  const safeTotal = Math.max(1, total);
  return (
    <div className="flex items-center gap-[5px] h-4" aria-hidden="true">
      {Array.from({ length: safeTotal }).map((_, i) => (
        <span
          key={i}
          className={`h-[5px] flex-1 rounded-full transition-colors duration-300 ${
            i < filled ? 'bg-[#141518] dark:bg-white' : 'bg-ink/12'
          }`}
        />
      ))}
    </div>
  );
};

/**
 * Subtle dot-matrix visual grid for Active Players / Repeat Tokens KPI tile.
 */
export const DotMatrixGrid: React.FC<{
  active: number;
  total?: number;
}> = ({ active, total = 15 }) => {
  const filled = Math.min(total, Math.max(0, active));
  return (
    <div className="grid grid-cols-5 gap-[5px] w-fit" aria-hidden="true">
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={`w-[6px] h-[6px] rounded-full transition-colors duration-300 ${
            i < filled ? 'bg-[#141518] dark:bg-white' : 'bg-ink/15'
          }`}
        />
      ))}
    </div>
  );
};

/**
 * Pastel horizontal rounded progress bar for CapEx Payback, Campaigns, and Membership Tiers.
 */
export const PastelProgressBar: React.FC<{
  percent: number;
  tone?: 'mint' | 'sky' | 'lavender' | 'peach' | 'ink';
  height?: 'sm' | 'md';
}> = ({ percent, tone = 'ink', height = 'sm' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const fillClass =
    tone === 'mint'
      ? 'bg-[#2E9B6E] dark:bg-[#4ADE80]'
      : tone === 'sky'
        ? 'bg-[#3B82B6] dark:bg-[#7DD3FC]'
        : tone === 'lavender'
          ? 'bg-[#7A63B8] dark:bg-[#C4B5FD]'
          : tone === 'peach'
            ? 'bg-[#C97B57] dark:bg-[#FDBA74]'
            : 'bg-[#141518] dark:bg-white';

  return (
    <div className={`w-full rounded-full bg-ink/[0.07] overflow-hidden ${height === 'md' ? 'h-2.5' : 'h-2'}`}>
      <div
        className={`h-full rounded-full transition-all duration-700 ease-out ${fillClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};
