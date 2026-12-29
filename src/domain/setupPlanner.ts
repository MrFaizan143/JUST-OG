import type {
  Asset,
  SetupChecklistItem,
  SetupPlannerState,
  SetupTier,
  Station,
  StationKind,
} from './types';

export const BUDGET_PRESETS = [200000, 300000, 400000, 500000, 800000] as const;

export const SETUP_TIER_META: Record<
  SetupTier,
  { label: string; audience: string; tagline: string; recommendedStations: number }
> = {
  low: {
    label: 'Low Budget',
    audience: 'For first-time founders & neighborhood lounges',
    tagline: 'Lean console lounge focused on fast payback and low monthly burn.',
    recommendedStations: 3,
  },
  medium: {
    label: 'Medium Range',
    audience: 'For growing city hubs & repeat communities',
    tagline: 'Balanced mix of PS5s, 4K TVs, extra controllers, UPS, seating, and AC.',
    recommendedStations: 5,
  },
  high: {
    label: 'High-End Studio',
    audience: 'For flagship lounges & tournament venues',
    tagline: 'Multi-screen studio with extra DualSense pads, 144Hz monitors, and backup.',
    recommendedStations: 8,
  },
};

export const SETUP_CATALOG: SetupChecklistItem[] = [
  {
    id: 'itm-ps5',
    category: 'Consoles',
    name: 'PS5 Slim / Standard',
    spec: 'With HDMI 2.1 cable & 1 DualSense controller',
    bucket: 'Necessary',
    qty: { low: 2, medium: 4, high: 6 },
    unitCost: { low: 45000, medium: 48000, high: 52000 },
    buyAdvice: 'Highest hourly demand and lowest maintenance among day-one systems.',
    skipReason: 'Core revenue engine — never skip.',
    imageUrl: '/images/ps5_console.jpg',
    stationKind: 'PS5',
    defaultHourlyRate: 50,
  },
  {
    id: 'itm-tv',
    category: 'Displays',
    name: '4K Gaming TV 55"',
    spec: 'Low-latency wall-mounted 4K panel with surge protection',
    bucket: 'Necessary',
    qty: { low: 2, medium: 4, high: 6 },
    unitCost: { low: 32000, medium: 38000, high: 46000 },
    buyAdvice: 'Match one 55" TV per PS5 console; mount cleanly to prevent damage.',
    skipReason: 'Avoid overspending on OLEDs day one — burn-in risk on HUD games.',
    imageUrl: '/images/gaming_tv_55.jpg',
  },
  {
    id: 'itm-ctrl',
    category: 'Controllers',
    name: 'DualSense Wireless Controller',
    spec: 'Extra pads for 4-player FIFA/FC & shared TV controller pool',
    bucket: 'Necessary',
    qty: { low: 4, medium: 8, high: 14 },
    unitCost: { low: 5200, medium: 5600, high: 5900 },
    buyAdvice: 'Every extra controller directly multiplies hourly revenue per TV (₹50/hr/pad).',
    skipReason: 'Zero spare pads causes downtime during charging or stick drift.',
    imageUrl: '/images/dualsense_controller.jpg',
  },
  {
    id: 'itm-monitor',
    category: 'Displays',
    name: '144Hz Gaming Monitor',
    spec: '27" IPS 1ms frameless display for competitive booths',
    bucket: 'Suggested',
    qty: { low: 0, medium: 1, high: 2 },
    unitCost: { low: 14500, medium: 17500, high: 22000 },
    buyAdvice: 'Compact footprint ideal for solo competitive or FC/fighting-game desks.',
    skipReason: 'Add after main 55" TV bays are covered.',
    imageUrl: '/images/gaming_monitor_144hz.jpg',
  },
  {
    id: 'itm-chair',
    category: 'Interiors',
    name: 'Gaming Chair',
    spec: 'Ergonomic lounge seating built for 2–4 hour sessions',
    bucket: 'Necessary',
    qty: { low: 4, medium: 8, high: 14 },
    unitCost: { low: 6500, medium: 9500, high: 14500 },
    buyAdvice: 'Comfort directly drives session extensions from 1 hour to 2+ hours.',
    skipReason: 'Avoid stiff stools — players leave earlier.',
    imageUrl: '/images/gaming_chair.jpg',
  },
  {
    id: 'itm-power',
    category: 'Infrastructure',
    name: 'UPS / Inverter Backup',
    spec: 'Pure sine-wave backup to prevent sudden SSD shutdowns',
    bucket: 'Necessary',
    qty: { low: 1, medium: 1, high: 2 },
    unitCost: { low: 24000, medium: 36000, high: 52000 },
    buyAdvice: 'Keeps TVs & PS5s running safely through voltage drops & brief outages.',
    skipReason: 'Non-negotiable electrical protection for consoles.',
    imageUrl: '/images/ups_inverter.jpg',
  },
  {
    id: 'itm-ac',
    category: 'Infrastructure',
    name: 'Split AC (1.5 Ton Inverter)',
    spec: 'Quiet inverter cooling for console heat & full squads',
    bucket: 'Necessary',
    qty: { low: 1, medium: 1, high: 2 },
    unitCost: { low: 32000, medium: 38000, high: 44000 },
    buyAdvice: 'PS5 lounges run warm with 6+ players inside — good cooling keeps crowds seated.',
    skipReason: 'Warm rooms cut afternoon footfall sharply.',
    imageUrl: '/images/split_ac.jpg',
  },
  {
    id: 'itm-pc',
    category: 'PCs',
    name: 'Gaming PC Rig (RTX 4060)',
    spec: 'Tower + mechanical keyboard, mouse, headset',
    bucket: 'Suggested',
    qty: { low: 0, medium: 1, high: 2 },
    unitCost: { low: 68000, medium: 78000, high: 95000 },
    buyAdvice: 'Unlocks Valorant/CS2 squads who book long 3–5 hour sessions.',
    skipReason: 'Requires higher cooling and power load than consoles.',
    stationKind: 'Gaming PC',
    defaultHourlyRate: 60,
  },
  {
    id: 'itm-xbox',
    category: 'Consoles',
    name: 'Xbox Series X / S',
    spec: 'Game Pass Ultimate ready console bay',
    bucket: 'Suggested',
    qty: { low: 0, medium: 0, high: 1 },
    unitCost: { low: 32000, medium: 46000, high: 49000 },
    buyAdvice: 'Broadens catalog via Game Pass once core PS5 seats stay full.',
    skipReason: 'Local walk-in demand strongly favors PS5 FIFA/FC & GTA first.',
    stationKind: 'Xbox',
    defaultHourlyRate: 50,
  },
  {
    id: 'itm-pool',
    category: 'Social Tables',
    name: 'Pool Table (Slate Bed)',
    spec: 'Includes cues, chalk, rack & overhead lighting',
    bucket: 'Suggested',
    qty: { low: 0, medium: 0, high: 1 },
    unitCost: { low: 65000, medium: 85000, high: 145000 },
    buyAdvice: 'Great group anchor while friends wait for a TV slot to open.',
    skipReason: 'Skip if floor space is under 550 sq ft.',
    stationKind: 'Pool Table',
    defaultHourlyRate: 160,
  },
  {
    id: 'itm-vr',
    category: 'Specialty',
    name: 'VR Pod (Headset + Mat)',
    spec: '6DoF standalone headset + wipeable hygiene covers',
    bucket: 'Suggested',
    qty: { low: 0, medium: 0, high: 1 },
    unitCost: { low: 48000, medium: 58000, high: 82000 },
    buyAdvice: 'Strong birthday/weekend novelty revenue per 30-minute slot.',
    skipReason: 'Higher staff supervision per customer.',
    stationKind: 'VR Pod',
    defaultHourlyRate: 180,
  },
  {
    id: 'itm-net',
    category: 'Infrastructure',
    name: 'Dual-WAN Fiber + Switch',
    spec: '300 Mbps primary + backup SIM/line, Cat6 wired drops',
    bucket: 'Suggested',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 10000, medium: 18000, high: 32000 },
    buyAdvice: 'Always wire stations over Ethernet; Wi-Fi packet loss kills multiplayer.',
    skipReason: 'Start with a single good router and upgrade once full.',
  },
  {
    id: 'itm-tuck',
    category: 'Tuck-Shop',
    name: 'Mini-Fridge & Thermal Printer',
    spec: '58mm/80mm printer + chilled drinks storage',
    bucket: 'Suggested',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 14000, medium: 24000, high: 36000 },
    buyAdvice: 'Drinks & snacks add 18–28% high-margin revenue.',
    skipReason: 'Add once lounge opens.',
  },
  {
    id: 'itm-rgb',
    category: 'Decor',
    name: 'Ambient Wall Lighting',
    spec: 'Warm indirect LED strips & clean acrylic signage',
    bucket: 'Ignorable',
    qty: { low: 1, medium: 1, high: 1 },
    unitCost: { low: 12000, medium: 24000, high: 48000 },
    buyAdvice: 'Use warm indirect strips — easier on eyes and looks timeless.',
    skipReason: 'Zero impact on hourly utilization day one.',
  },
];

export function buildZeroCartOverrides(): Record<string, number> {
  const overrides: Record<string, number> = {};
  for (const item of SETUP_CATALOG) {
    overrides[item.id] = 0;
  }
  return overrides;
}

export const DEFAULT_SETUP_PLANNER: SetupPlannerState = {
  selectedTier: 'medium',
  targetBudget: 300000,
  controllerHourlyRate: 50,
  avgHourlyRate: 50,
  avgDailyHoursPerStation: 5.5,
  monthlyRent: 25000,
  monthlyElectricity: 10000,
  monthlyWifi: 2000,
  monthlyStaff: 15000,
  snackAttachRatePercent: 20,
  snackMarginPercent: 40,
  cashBufferMonths: 2,
  includeSuggested: false,
  includeIgnorable: false,
  customQtyOverrides: buildZeroCartOverrides(),
  customPhotoOverrides: {},
};

export interface BudgetRecommendation {
  budget: number;
  qtyByItemId: Record<string, number>;
  totalCost: number;
  remainingBudget: number;
  stationsCount: number;
  controllersCount: number;
  summaryLabel: string;
}

/**
 * Computes a balanced, ready-to-launch kit that strictly fits inside the owner's selected budget
 * (₹1,00,000 to ₹10,00,000+). Returns explicit per-item quantities for PS5, 4K TV, 144Hz Monitor,
 * DualSense controllers, UPS backup, Gaming Chairs, and Split AC.
 */
export function recommendBundleForBudget(rawBudget: number, tier: SetupTier = 'medium'): BudgetRecommendation {
  const budget = Math.max(100000, Math.round(Number.isFinite(rawBudget) ? rawBudget : 300000));
  const unitCost = (id: string) => {
    const itm = SETUP_CATALOG.find((i) => i.id === id);
    return itm ? itm.unitCost[tier] : 0;
  };

  const qtyByItemId = buildZeroCartOverrides();
  let spent = 0;

  const tryAdd = (id: string, maxAdd = 1): number => {
    const cost = unitCost(id);
    if (cost <= 0) return 0;
    let added = 0;
    while (added < maxAdd && spent + cost <= budget) {
      qtyByItemId[id] = (qtyByItemId[id] ?? 0) + 1;
      spent += cost;
      added++;
    }
    return added;
  };

  // Phase 1: Essential electrical safety + first PS5 & TV + controllers
  tryAdd('itm-ps5', 1);
  if (spent + unitCost('itm-tv') <= budget) {
    tryAdd('itm-tv', 1);
  } else {
    tryAdd('itm-monitor', 1);
  }
  tryAdd('itm-ctrl', 2);
  tryAdd('itm-power', 1);

  // Phase 2: Scale balanced PS5 + 4K TV pairs (up to 6 on ₹10L)
  const targetStations = Math.min(
    8,
    Math.max(1, Math.floor((budget - 55000) / (unitCost('itm-ps5') + unitCost('itm-tv') + unitCost('itm-ctrl') * 2)))
  );

  for (let i = qtyByItemId['itm-ps5']; i < targetStations; i++) {
    const pairCost = unitCost('itm-ps5') + unitCost('itm-tv');
    if (spent + pairCost <= budget) {
      tryAdd('itm-ps5', 1);
      tryAdd('itm-tv', 1);
      // Pair with 2 controllers if budget allows
      tryAdd('itm-ctrl', 2);
    } else if (spent + unitCost('itm-ps5') + unitCost('itm-monitor') <= budget) {
      tryAdd('itm-ps5', 1);
      tryAdd('itm-monitor', 1);
      tryAdd('itm-ctrl', 1);
    }
  }

  // Phase 3: Comfort & cooling essentials
  if (budget >= 250000) {
    tryAdd('itm-ac', budget >= 650000 ? 2 : 1);
  }
  if (budget >= 600000 && qtyByItemId['itm-power'] < 2) {
    tryAdd('itm-power', 1);
  }

  // Chairs roughly matching seating needs (at least 1 per controller up to 16)
  const desiredChairs = Math.min(16, Math.max(qtyByItemId['itm-ps5'] * 2, qtyByItemId['itm-ctrl']));
  const currentChairs = qtyByItemId['itm-chair'] ?? 0;
  if (desiredChairs > currentChairs) {
    tryAdd('itm-chair', desiredChairs - currentChairs);
  }

  // Phase 4: Use remaining budget on extra high-ROI DualSense pads (capped neatly per TV) & backup monitor
  const maxUsefulControllers = Math.max(4, qtyByItemId['itm-ps5'] * 4);
  if ((qtyByItemId['itm-ctrl'] ?? 0) < maxUsefulControllers) {
    tryAdd('itm-ctrl', Math.min(4, maxUsefulControllers - (qtyByItemId['itm-ctrl'] ?? 0)));
  }

  // If plenty of budget remains after 4+ stations, add a 144Hz monitor or extra chair
  if (budget >= 400000 && (qtyByItemId['itm-monitor'] ?? 0) === 0) {
    tryAdd('itm-monitor', 1);
  }
  if ((qtyByItemId['itm-ctrl'] ?? 0) < maxUsefulControllers) {
    tryAdd('itm-ctrl', maxUsefulControllers - (qtyByItemId['itm-ctrl'] ?? 0));
  }

  const stationsCount = qtyByItemId['itm-ps5'] + qtyByItemId['itm-pc'] + qtyByItemId['itm-xbox'] + qtyByItemId['itm-pool'] + qtyByItemId['itm-vr'];
  const controllersCount = qtyByItemId['itm-ctrl'] ?? 0;

  const summaryParts: string[] = [];
  if (qtyByItemId['itm-ps5']) summaryParts.push(`${qtyByItemId['itm-ps5']} PS5`);
  if (qtyByItemId['itm-tv']) summaryParts.push(`${qtyByItemId['itm-tv']} TV`);
  if (qtyByItemId['itm-monitor']) summaryParts.push(`${qtyByItemId['itm-monitor']} Monitor`);
  if (controllersCount) summaryParts.push(`${controllersCount} Controllers`);
  if (qtyByItemId['itm-power']) summaryParts.push(`${qtyByItemId['itm-power']} UPS`);
  if (qtyByItemId['itm-ac']) summaryParts.push(`${qtyByItemId['itm-ac']} AC`);
  if (qtyByItemId['itm-chair']) summaryParts.push(`${qtyByItemId['itm-chair']} Chairs`);

  return {
    budget,
    qtyByItemId,
    totalCost: Math.round(spent),
    remainingBudget: Math.max(0, Math.round(budget - spent)),
    stationsCount,
    controllersCount,
    summaryLabel: summaryParts.join(' · ') || 'Empty kit',
  };
}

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
  controllerCount: number;
  controllerHourlyRate: number;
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
  const override = state.customQtyOverrides?.[item.id];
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
  let controllerCount = 0;

  const lines: SetupLineEvaluation[] = SETUP_CATALOG.map((item) => {
    const qty = getSetupItemQty(state, item);
    const unitCost = item.unitCost[tier];
    const lineTotal = qty * unitCost;
    const hasCustomOverride =
      typeof state.customQtyOverrides?.[item.id] === 'number';
    const included = hasCustomOverride
      ? qty > 0
      : item.bucket === 'Necessary' ||
        (item.bucket === 'Suggested' && state.includeSuggested) ||
        (item.bucket === 'Ignorable' && state.includeIgnorable);

    if (item.bucket === 'Necessary') necessaryCapex += lineTotal;
    else if (item.bucket === 'Suggested') suggestedCapex += lineTotal;
    else ignorableCapex += lineTotal;

    if (included && item.stationKind) {
      stationCount += qty;
    }
    if (included && item.id === 'itm-ctrl') {
      controllerCount += qty;
    }

    return { item, qty, unitCost, lineTotal, included };
  });

  const totalCapex = lines.reduce((sum, l) => sum + (l.included ? l.lineTotal : 0), 0);

  const n = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

  const monthlyBurn =
    Math.max(0, n(state.monthlyRent)) +
    Math.max(0, n(state.monthlyElectricity)) +
    Math.max(0, n(state.monthlyWifi)) +
    Math.max(0, n(state.monthlyStaff));

  const recommendedCashBuffer = monthlyBurn * Math.max(0, n(state.cashBufferMonths));
  const totalLaunchCapital = totalCapex + recommendedCashBuffer;

  const controllerHourlyRate = Math.max(0, n(state.controllerHourlyRate ?? state.avgHourlyRate ?? 50));
  const dailyHours = Math.max(0, n(state.avgDailyHoursPerStation));

  // Income is driven strictly by selected controllers × per-controller hourly rate × daily play hours × 30
  const effectiveEarningUnits = Math.max(0, controllerCount);
  const projectedMonthlyGamingRevenue = effectiveEarningUnits * controllerHourlyRate * dailyHours * 30;
  const projectedMonthlySnackRevenue =
    projectedMonthlyGamingRevenue * (Math.max(0, n(state.snackAttachRatePercent)) / 100);
  const projectedMonthlySnackProfit =
    projectedMonthlySnackRevenue * (Math.max(0, n(state.snackMarginPercent)) / 100);
  const projectedMonthlyRevenue = projectedMonthlyGamingRevenue + projectedMonthlySnackRevenue;
  const projectedMonthlyNetProfit =
    projectedMonthlyGamingRevenue + projectedMonthlySnackProfit - monthlyBurn;

  const paybackMonths =
    totalCapex > 0 && projectedMonthlyNetProfit > 0 && Number.isFinite(totalCapex / projectedMonthlyNetProfit)
      ? Number((totalCapex / projectedMonthlyNetProfit).toFixed(1))
      : null;

  return {
    tier,
    lines,
    necessaryCapex: Math.round(necessaryCapex) || 0,
    suggestedCapex: Math.round(suggestedCapex) || 0,
    ignorableCapex: Math.round(ignorableCapex) || 0,
    totalCapex: Math.round(totalCapex) || 0,
    stationCount: Math.max(0, stationCount),
    controllerCount: Math.max(0, controllerCount),
    controllerHourlyRate,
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
  const perCtrlRate = Math.max(0, state.controllerHourlyRate ?? 50);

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
          ? 'TV'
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
        const stationName = kind === 'PS5' ? `TV ${i}` : `${prefix} ${String(i).padStart(2, '0')}`;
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
          hourlyRate: kind === 'PS5' || kind === 'PS4' || kind === 'Xbox' ? perCtrlRate : (line.item.defaultHourlyRate ?? perCtrlRate),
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
          notes: 'Launched from Setup Builder',
        });
      }
    } else if (line.item.id === 'itm-ctrl') {
      for (let i = 1; i <= line.qty; i++) {
        const tag = `C${ctrlIdx}`;
        assets.push({
          id: `as-gen-ctrl-${ctrlIdx}`,
          tag,
          serial: `DS5-${String(4100 + ctrlIdx * 13)}`,
          name: `Controller ${ctrlIdx}`,
          category: 'Controller',
          stationId: null,
          capexCost: line.unitCost,
          purchasedAt: todayStr,
          warrantyUntil: futureYear(1),
          amcUntil: futureYear(1),
          status: 'Ready',
          batteryPercent: 100,
          dockSlot: null,
          chargingStartedAt: null,
          continuousMinutes: 0,
          totalUsageMinutes: 0,
          totalAttributedRevenue: 0,
          notes: 'Shared controller pool — launched from Setup Builder',
        });
        ctrlIdx++;
      }
    }
  }

  return { stations, assets };
}
