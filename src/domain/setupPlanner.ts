import type {
  Asset,
  SetupChecklistItem,
  SetupPlannerState,
  SetupTier,
  Station,
  StationKind,
} from './types';

export const SETUP_TIER_META: Record<
  SetupTier,
  { label: string; audience: string; tagline: string; recommendedStations: number }
> = {
  low: {
    label: 'Low Budget',
    audience: 'For first-time founders & neighborhood lounges',
    tagline: 'Lean 4-station console setup focused on fast payback and low monthly burn.',
    recommendedStations: 4,
  },
  medium: {
    label: 'Medium Range',
    audience: 'For growing city hubs & repeat communities',
    tagline: 'Balanced 8-station mix of PS5, Gaming PCs, and a social table for peak weekends.',
    recommendedStations: 8,
  },
  high: {
    label: 'High-End Studio',
    audience: 'For flagship lounges & tournament venues',
    tagline: 'Premium 12-station destination with VR, Racing Sim, Snooker, and high-margin cafe.',
    recommendedStations: 12,
  },
};

export const SETUP_CATALOG: SetupChecklistItem[] = [
  {
    id: 'itm-ps5',
    category: 'Consoles',
    name: 'PS5 Slim / Disc Editions',
    spec: 'With HDMI 2.1 cable & 1 DualSense controller',
    bucket: 'Necessary',
    qty: { low: 3, medium: 4, high: 6 },
    unitCost: { low: 46000, medium: 48000, high: 52000 },
    buyAdvice: 'Highest hourly demand and lowest maintenance among day-one systems.',
    skipReason: 'Core revenue engine — never skip.',
    stationKind: 'PS5',
    defaultHourlyRate: 80,
  },
  {
    id: 'itm-xbox',
    category: 'Consoles',
    name: 'Xbox Series X / S',
    spec: 'With Game Pass ready setup',
    bucket: 'Suggested',
    qty: { low: 0, medium: 1, high: 2 },
    unitCost: { low: 32000, medium: 48000, high: 49000 },
    buyAdvice: 'Broadens catalog via Game Pass; useful once core PS5 seats stay full.',
    skipReason: 'Local walk-in demand strongly favors PS5 FIFA/FC & GTA first.',
    stationKind: 'Xbox',
    defaultHourlyRate: 70,
  },
  {
    id: 'itm-pc',
    category: 'PCs',
    name: 'Gaming PC Rigs + 165Hz Monitors',
    spec: 'RTX 4060 class, mechanical keyboard, mouse, headset',
    bucket: 'Necessary',
    qty: { low: 1, medium: 2, high: 3 },
    unitCost: { low: 72000, medium: 88000, high: 128000 },
    buyAdvice: 'Unlocks Valorant/CS2/BGMI squads who book long 3–5 hour sessions.',
    skipReason: 'Requires higher cooling and power load than consoles.',
    stationKind: 'Gaming PC',
    defaultHourlyRate: 60,
  },
  {
    id: 'itm-tv',
    category: 'Displays',
    name: '55" 4K 120Hz Low-Latency Displays',
    spec: 'Wall-mounted, VRR capable, surge-protected',
    bucket: 'Necessary',
    qty: { low: 3, medium: 5, high: 8 },
    unitCost: { low: 32000, medium: 44000, high: 68000 },
    buyAdvice: 'Buy reliable 55" panels for consoles; mount cleanly to prevent accidental damage.',
    skipReason: 'Avoid overspending on OLEDs on day one—burn-in risk is real on HUD games.',
  },
  {
    id: 'itm-ctrl',
    category: 'Controllers',
    name: 'Spare Controllers + Dual Charging Docks',
    spec: 'Extra DualSense/Xbox pads so zero downtime on stick drift',
    bucket: 'Necessary',
    qty: { low: 4, medium: 8, high: 12 },
    unitCost: { low: 5400, medium: 5800, high: 6400 },
    buyAdvice: '2-player FIFA requires pairs plus rotating spares for charging and repairs.',
    skipReason: 'Running without spare pads causes lost revenue during charging or drift.',
  },
  {
    id: 'itm-seating',
    category: 'Interiors',
    name: 'Ergonomic Sofas / Lounge Chairs',
    spec: 'Easy-wipe leatherette, deep seating for 2–3 hour sessions',
    bucket: 'Necessary',
    qty: { low: 4, medium: 8, high: 12 },
    unitCost: { low: 8500, medium: 14500, high: 22000 },
    buyAdvice: 'Comfort directly drives session extensions from 1 hour to 2+ hours.',
    skipReason: 'Skip fragile designer fabrics that stain from cold drinks.',
  },
  {
    id: 'itm-power',
    category: 'Infrastructure',
    name: 'Online UPS, Stabilizers & Commercial AC',
    spec: 'Protects consoles/PCs from brownouts + keeps room comfortable',
    bucket: 'Necessary',
    qty: { low: 1, medium: 2, high: 3 },
    unitCost: { low: 42000, medium: 68000, high: 95000 },
    buyAdvice: 'Prevents corrupted SSDs and keeps peak-hour afternoon crowds seated.',
    skipReason: 'Non-negotiable electrical safety for gaming hardware.',
  },
  {
    id: 'itm-net',
    category: 'Infrastructure',
    name: 'Dual-WAN Fiber + Managed Switch',
    spec: '300 Mbps primary + backup SIM/line, Cat6 wired drops',
    bucket: 'Necessary',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 14000, medium: 24000, high: 42000 },
    buyAdvice: 'Always wire stations over Ethernet; Wi-Fi packet loss kills esports traffic.',
    skipReason: 'One outage during a squad booking costs trust and refunds.',
  },
  {
    id: 'itm-tuck',
    category: 'Tuck-Shop',
    name: 'Mini-Fridge, Display Rack & POS Thermal Printer',
    spec: '58mm/80mm printer + chilled drinks storage',
    bucket: 'Necessary',
    qty: { low: 1, medium: 1, high: 2 },
    unitCost: { low: 18000, medium: 28000, high: 45000 },
    buyAdvice: 'Drinks & snacks add 18–28% high-margin revenue with minimal extra rent.',
    skipReason: 'Even a compact chiller pays itself back in under 60 days.',
  },
  {
    id: 'itm-pool',
    category: 'Social Tables',
    name: 'Pool / Snooker Table (Slate Bed)',
    spec: 'Includes cues, chalk, rack & overhead lighting',
    bucket: 'Suggested',
    qty: { low: 0, medium: 1, high: 1 },
    unitCost: { low: 65000, medium: 85000, high: 165000 },
    buyAdvice: 'Great group anchor while friends wait for a PS5 slot to open.',
    skipReason: 'Skip if floor space is under 550 sq ft—walkways feel cramped.',
    stationKind: 'Pool Table',
    defaultHourlyRate: 160,
  },
  {
    id: 'itm-sim',
    category: 'Specialty',
    name: 'Direct-Drive Racing Sim Cockpit',
    spec: 'Aluminum rig, wheel base, load-cell pedals, bucket seat',
    bucket: 'Suggested',
    qty: { low: 0, medium: 0, high: 1 },
    unitCost: { low: 95000, medium: 135000, high: 225000 },
    buyAdvice: 'High visual draw and premium ₹180–₹250/hr ticket price.',
    skipReason: 'Add after 6 months when repeat audience asks for specialty seats.',
    stationKind: 'Racing Sim',
    defaultHourlyRate: 200,
  },
  {
    id: 'itm-vr',
    category: 'Specialty',
    name: 'VR Pod (Headset + Safety Mat)',
    spec: '6DoF standalone/PC-tethered headset + hygiene covers',
    bucket: 'Suggested',
    qty: { low: 0, medium: 0, high: 1 },
    unitCost: { low: 48000, medium: 62000, high: 88000 },
    buyAdvice: 'Strong birthday/weekend novelty revenue per 30-minute slot.',
    skipReason: 'Higher staff supervision per customer than standard consoles.',
    stationKind: 'VR Pod',
    defaultHourlyRate: 180,
  },
  {
    id: 'itm-rgb',
    category: 'Decor',
    name: 'RGB Wall Panels & Neon Signage',
    spec: 'Programmable hex panels & acrylic wall tubes',
    bucket: 'Ignorable',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 18000, medium: 36000, high: 75000 },
    buyAdvice: 'If adding later, use warm indirect strips—easier on eyes and looks timeless.',
    skipReason: 'Zero impact on hourly utilization or repeat visits on day one.',
  },
  {
    id: 'itm-stream',
    category: 'Content',
    name: 'Dedicated Streaming Booth & Capture Rig',
    spec: 'Dual PC, XLR mic, key lights, sound foam',
    bucket: 'Ignorable',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 85000, medium: 130000, high: 210000 },
    buyAdvice: 'Only justified if you already have partner creators booking monthly retainers.',
    skipReason: 'Rarely booked by walk-in customers; drags payback period by months.',
  },
  {
    id: 'itm-espresso',
    category: 'Tuck-Shop',
    name: 'Commercial Espresso Machine',
    spec: 'Two-group bar machine + grinder',
    bucket: 'Ignorable',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 65000, medium: 110000, high: 185000 },
    buyAdvice: 'Start with bottled cold coffee & energy cans; upgrade once cafe sales cross ₹40k/mo.',
    skipReason: 'Requires trained barista staff, plumbing, and daily cleaning downtime.',
  },
  {
    id: 'itm-tourn',
    category: 'Events',
    name: 'Stage Backdrop & Spectator Risers',
    spec: 'Modular stage truss and seating bleachers',
    bucket: 'Ignorable',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 45000, medium: 95000, high: 180000 },
    buyAdvice: 'Rent AV gear only on tournament weekends instead of owning idle hardware.',
    skipReason: 'Eats prime floor space that could hold 2–3 paying stations daily.',
  },
];

export const DEFAULT_SETUP_PLANNER: SetupPlannerState = {
  selectedTier: 'medium',
  avgHourlyRate: 85,
  avgDailyHoursPerStation: 5.5,
  monthlyRent: 38000,
  monthlyElectricity: 16000,
  monthlyWifi: 2800,
  monthlyStaff: 28000,
  snackAttachRatePercent: 22,
  snackMarginPercent: 42,
  cashBufferMonths: 3,
  includeSuggested: true,
  includeIgnorable: false,
  customQtyOverrides: {},
};

export interface SetupLineEvaluation {
  item: SetupChecklistItem;
  qty: number;
  unitCost: number;
  lineTotal: number;
  included: boolean;
}

export interface SetupCalculationResult {
  tier: SetupTier;
  lines: SetupLineEvaluation[];
  necessaryCapex: number;
  suggestedCapex: number;
  ignorableCapex: number;
  totalCapex: number;
  stationCount: number;
  monthlyBurn: number;
  recommendedCashBuffer: number;
  totalLaunchCapital: number;
  projectedMonthlyGamingRevenue: number;
  projectedMonthlySnackRevenue: number;
  projectedMonthlySnackProfit: number;
  projectedMonthlyRevenue: number;
  projectedMonthlyNetProfit: number;
  paybackMonths: number | null;
}

export function getSetupItemQty(state: SetupPlannerState, item: SetupChecklistItem): number {
  const override = state.customQtyOverrides[item.id];
  if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
    return Math.round(override);
  }
  return item.qty[state.selectedTier];
}

export function calculateSetupPlan(state: SetupPlannerState): SetupCalculationResult {
  const tier = state.selectedTier;
  let necessaryCapex = 0;
  let suggestedCapex = 0;
  let ignorableCapex = 0;
  let stationCount = 0;

  const lines: SetupLineEvaluation[] = SETUP_CATALOG.map((item) => {
    const qty = getSetupItemQty(state, item);
    const unitCost = item.unitCost[tier];
    const lineTotal = qty * unitCost;
    const included =
      item.bucket === 'Necessary' ||
      (item.bucket === 'Suggested' && state.includeSuggested) ||
      (item.bucket === 'Ignorable' && state.includeIgnorable);

    if (item.bucket === 'Necessary') necessaryCapex += lineTotal;
    else if (item.bucket === 'Suggested') suggestedCapex += lineTotal;
    else ignorableCapex += lineTotal;

    if (included && item.stationKind) {
      stationCount += qty;
    }

    return { item, qty, unitCost, lineTotal, included };
  });

  const totalCapex =
    necessaryCapex +
    (state.includeSuggested ? suggestedCapex : 0) +
    (state.includeIgnorable ? ignorableCapex : 0);

  const n = (v: number) => (Number.isFinite(v) ? v : 0);

  const monthlyBurn =
    Math.max(0, n(state.monthlyRent)) +
    Math.max(0, n(state.monthlyElectricity)) +
    Math.max(0, n(state.monthlyWifi)) +
    Math.max(0, n(state.monthlyStaff));

  const recommendedCashBuffer = monthlyBurn * Math.max(0, n(state.cashBufferMonths));
  const totalLaunchCapital = totalCapex + recommendedCashBuffer;

  const effectiveStations = Math.max(0, stationCount);
  const projectedMonthlyGamingRevenue =
    effectiveStations * Math.max(0, n(state.avgDailyHoursPerStation)) * Math.max(0, n(state.avgHourlyRate)) * 30;
  const projectedMonthlySnackRevenue =
    projectedMonthlyGamingRevenue * (Math.max(0, n(state.snackAttachRatePercent)) / 100);
  const projectedMonthlySnackProfit =
    projectedMonthlySnackRevenue * (Math.max(0, n(state.snackMarginPercent)) / 100);
  const projectedMonthlyRevenue = projectedMonthlyGamingRevenue + projectedMonthlySnackRevenue;
  const projectedMonthlyNetProfit =
    projectedMonthlyGamingRevenue + projectedMonthlySnackProfit - monthlyBurn;

  const paybackMonths =
    projectedMonthlyNetProfit > 0 && Number.isFinite(totalCapex / projectedMonthlyNetProfit)
      ? Number((totalCapex / projectedMonthlyNetProfit).toFixed(1))
      : null;

  return {
    tier,
    lines,
    necessaryCapex: Math.round(necessaryCapex) || 0,
    suggestedCapex: Math.round(suggestedCapex) || 0,
    ignorableCapex: Math.round(ignorableCapex) || 0,
    totalCapex: Math.round(totalCapex) || 0,
    stationCount: effectiveStations,
    monthlyBurn: Math.round(monthlyBurn) || 0,
    recommendedCashBuffer: Math.round(recommendedCashBuffer) || 0,
    totalLaunchCapital: Math.round(totalLaunchCapital) || 0,
    projectedMonthlyGamingRevenue: Math.round(projectedMonthlyGamingRevenue) || 0,
    projectedMonthlySnackRevenue: Math.round(projectedMonthlySnackRevenue) || 0,
    projectedMonthlySnackProfit: Math.round(projectedMonthlySnackProfit) || 0,
    projectedMonthlyRevenue: Math.round(projectedMonthlyRevenue) || 0,
    projectedMonthlyNetProfit: Math.round(projectedMonthlyNetProfit) || 0,
    paybackMonths,
  };
}

export function buildLiveLoungeFromSetup(
  state: SetupPlannerState,
  todayStr: string
): { stations: Station[]; assets: Asset[] } {
  const result = calculateSetupPlan(state);
  const stations: Station[] = [];
  const assets: Asset[] = [];

  let order = 1;
  let ctrlIdx = 1;
  const futureYear = (years: number) => {
    const [y, m, d] = todayStr.split('-').map(Number);
    return `${y + years}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  for (const line of result.lines) {
    if (!line.included || line.qty <= 0) continue;

    if (line.item.stationKind) {
      const kind: StationKind = line.item.stationKind;
      const prefix =
        kind === 'PS5'
          ? 'PS5'
          : kind === 'PS4'
            ? 'PS4'
            : kind === 'Xbox'
              ? 'XBX'
              : kind === 'Gaming PC'
                ? 'PC'
                : kind === 'Pool Table'
                  ? 'POOL'
                  : kind === 'Snooker Table'
                    ? 'SNK'
                    : kind === 'VR Pod'
                      ? 'VR'
                      : 'SIM';

      for (let i = 1; i <= line.qty; i++) {
        const stationId = `st-gen-${prefix.toLowerCase()}-${i}`;
        const assetId = `as-gen-${prefix.toLowerCase()}-${i}`;
        const stationName = `${prefix} ${String(i).padStart(2, '0')}`;
        const zone =
          kind === 'Gaming PC'
            ? 'Esports Bay'
            : kind === 'Pool Table' || kind === 'Snooker Table'
              ? 'Social Deck'
              : kind === 'VR Pod' || kind === 'Racing Sim'
                ? 'Studio Corner'
                : 'Console Lounge';

        const category: Asset['category'] =
          kind === 'Gaming PC'
            ? 'PC Rig'
            : kind === 'VR Pod'
              ? 'VR Headset'
              : kind === 'Racing Sim'
                ? 'Wheel'
                : kind === 'Pool Table' || kind === 'Snooker Table'
                  ? 'Table'
                  : 'Console';

        stations.push({
          id: stationId,
          name: stationName,
          kind,
          hourlyRate: line.item.defaultHourlyRate ?? state.avgHourlyRate,
          status: 'Available',
          activeSession: null,
          linkedAssetIds: [assetId],
          capexCost: line.unitCost,
          lifetimeMinutes: 0,
          lifetimeRevenue: 0,
          zone,
          sortOrder: order++,
        });

        assets.push({
          id: assetId,
          tag: `${prefix}-UNIT-${String(i).padStart(2, '0')}`,
          serial: `SN-${prefix}-${String(1000 + i * 7)}`,
          name: `${kind} Unit ${i}`,
          category,
          stationId,
          capexCost: line.unitCost,
          purchasedAt: todayStr,
          warrantyUntil: futureYear(1),
          amcUntil: futureYear(2),
          status: 'Ready',
          batteryPercent: 100,
          dockSlot: null,
          chargingStartedAt: null,
          continuousMinutes: 0,
          totalUsageMinutes: 0,
          totalAttributedRevenue: 0,
          notes: 'Imported from Setup Planner',
        });
      }
    } else if (line.item.id === 'itm-ctrl') {
      for (let i = 1; i <= line.qty; i++) {
        const tag = `DS5-${String(ctrlIdx).padStart(2, '0')}`;
        assets.push({
          id: `as-gen-ctrl-${ctrlIdx}`,
          tag,
          serial: `CTRL-${String(4100 + ctrlIdx * 13)}`,
          name: `Spare Controller ${ctrlIdx}`,
          category: 'Controller',
          stationId: null,
          capexCost: line.unitCost,
          purchasedAt: todayStr,
          warrantyUntil: futureYear(1),
          amcUntil: futureYear(1),
          status: i <= Math.min(4, line.qty) ? 'Charging' : 'Ready',
          batteryPercent: i <= Math.min(4, line.qty) ? 68 : 100,
          dockSlot: i <= Math.min(4, line.qty) ? i : null,
          chargingStartedAt: i <= Math.min(4, line.qty) ? Date.now() - 25 * 60000 : null,
          continuousMinutes: 0,
          totalUsageMinutes: 0,
          totalAttributedRevenue: 0,
          notes: 'Imported from Setup Planner',
        });
        ctrlIdx++;
      }
    }
  }

  return { stations, assets };
}
