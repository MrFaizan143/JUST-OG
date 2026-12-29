export const DB_SCHEMA_VERSION = 1;

export type NavTab = 'floor' | 'setup' | 'gear' | 'stock' | 'offers' | 'ledger' | 'roi';

export type StationKind =
  | 'PS5'
  | 'PS4'
  | 'Xbox'
  | 'Gaming PC'
  | 'VR Pod'
  | 'Pool Table'
  | 'Snooker Table'
  | 'Racing Sim';

export type StationStatus = 'Available' | 'Running' | 'Paused' | 'Maintenance';

export type BillingMode = 'exact' | 'slab30' | 'slab60';
export type RoundingRule = 'exact' | 'min5' | 'rs10';
export type AutoLockSeconds = 0 | 30 | 60 | 120;

export type AssetStatus = 'Ready' | 'In Session' | 'Charging' | 'Maintenance' | 'Retired';

export type PaymentMode = 'Cash' | 'UPI' | 'Card' | 'Split' | 'Prepaid' | 'Udhaar';

export type StockCategory = 'Drinks' | 'Snacks' | 'Cables' | 'Accessories' | 'Merch';

export type SetupTier = 'low' | 'medium' | 'high';

export type RequirementBucket = 'Necessary' | 'Suggested' | 'Ignorable';

export type ExpenseKind = 'Fixed' | 'Ad-Hoc' | 'Maintenance' | 'Wastage';

export type ExpensePaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Bank';

export type SessionMode = 'open' | 'preset';

export interface BrandingConfig {
  loungeName: string;
  tagline: string;
  cityAddress: string;
  currency: string;
  logoSvgOrDataUrl: string | null;
  operatingHours: string;
  gstEnabled: boolean;
  gstPercent: number;
  receiptFooter: string;
  receiptWidthMm: 58 | 80;
  billingMode: BillingMode;
  minCharge: number;
  graceMinutes: number;
  happyHourEnabled: boolean;
  happyHourStart: string; // HH:MM
  happyHourEnd: string;   // HH:MM
  happyHourDiscountPercent: number;
  peakEnabled: boolean;
  peakStart: string;      // HH:MM
  peakEnd: string;        // HH:MM
  peakMultiplier: number;
  staffMaxDiscountPercent: number;
  openingFloatDefault: number;
  onboardingComplete: boolean;
  ownerPinHash: string;
  ownerPinIsDefault: boolean;
  // Counter anti-tamper & biometrics
  biometricCredentialId?: string | null;
  biometricLabel?: string;
  autoLockSeconds?: AutoLockSeconds;
  requirePinForTimerStop?: boolean;
  counterLocked?: boolean;
  // Incident billing & Power Cut
  roundingRule?: RoundingRule;
  voidGraceMinutes?: number;
  powerCutActive?: boolean;
  powerCutAt?: number | null;
  powerCutStationIds?: string[];
  perControllerHourlyRate?: number;
}

export interface SessionCartItem {
  skuId: string;
  name: string;
  qty: number;
  unitSellPrice: number;
  unitCostPrice: number;
}

export interface ControllerSwapRecord {
  at: number;
  fromAssetId: string | null;
  fromTag: string;
  toAssetId: string;
  toTag: string;
  reason: string;
}

export interface SessionEvent {
  at: number;
  type:
    | 'START'
    | 'PAUSE'
    | 'RESUME'
    | 'CTRL_ON'
    | 'CTRL_OFF'
    | 'CTRL_SWAP'
    | 'CTRL_MOVE_OUT'
    | 'CTRL_MOVE_IN'
    | 'CTRL_SETTLE'
    | 'EXTEND'
    | 'COMP'
    | 'SNACK'
    | 'DAMAGE'
    | 'NOTE';
  detail: string;
  controllerTag?: string;
}

export interface ControllerSessionEntry {
  assetId: string;
  tag: string;
  playerName: string;
  startedAt: number;
  pausedAt: number | null;
  totalPausedMs: number;
  frozenAt: number | null;
  hourlyRateSnapshot: number;
  accruedCharge: number;
  minutesPlayed: number;
  status: 'active' | 'frozen' | 'settled';
}

export interface ActiveSession {
  id: string;
  stationId: string;
  mode: SessionMode;
  startedAt: number;
  presetMinutes: number | null;
  pausedAt: number | null;
  totalPausedMs: number;
  extendedMinutes: number;
  hourlyRateSnapshot: number;
  playerCount: number;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerToken: string;
  controllerAssetIds: string[];
  controllers?: Record<string, ControllerSessionEntry>;
  settledControllerCharge?: number;
  settledControllerMinutes?: number;
  events?: SessionEvent[];
  swapHistory: ControllerSwapRecord[];
  controllerAssignedAt?: Record<string, number>;
  frozenControllers?: Record<string, number>; // assetId -> frozen timestamp (battery dead / OFF)
  compMinutes?: number;
  damageFee?: number;
  damageNote?: string;
  partialSettledAmount?: number;
  partialSettledPlayers?: number;
  cart: SessionCartItem[];
  notes: string;
}

export interface Station {
  id: string;
  name: string;
  kind: StationKind;
  hourlyRate: number;
  status: StationStatus;
  activeSession: ActiveSession | null;
  linkedAssetIds: string[];
  capexCost: number;
  lifetimeMinutes: number;
  lifetimeRevenue: number;
  zone: string;
  sortOrder: number;
}

export interface Asset {
  id: string;
  tag: string;
  serial: string;
  name: string;
  category: 'Console' | 'Controller' | 'PC Rig' | 'Display' | 'VR Headset' | 'Wheel' | 'Table' | 'Dock';
  stationId: string | null;
  capexCost: number;
  purchasedAt: string;   // YYYY-MM-DD
  warrantyUntil: string; // YYYY-MM-DD
  amcUntil: string;      // YYYY-MM-DD
  status: AssetStatus;
  batteryPercent: number;
  dockSlot: number | null;
  chargingStartedAt: number | null;
  continuousMinutes: number;
  totalUsageMinutes: number;
  totalAttributedRevenue: number;
  notes: string;
}

export interface MaintenanceTicket {
  id: string;
  assetId: string;
  assetTag: string;
  issue: string;
  status: 'Open' | 'In Repair' | 'Resolved';
  estimatedCost: number;
  actualCost: number;
  expenseId: string | null;
  createdAt: number;
  resolvedAt: number | null;
}

export interface StockItem {
  id: string;
  sku: string;
  name: string;
  category: StockCategory;
  costPrice: number;
  sellPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  unit: string;
  soldQty: number;
  photoUrl?: string | null;
}

export interface WastageLog {
  id: string;
  skuId: string;
  skuName: string;
  qty: number;
  costValue: number;
  reason: string;
  recordedAt: number;
  expenseId: string | null;
}

export interface MembershipTier {
  id: string;
  name: string;
  discountPercent: number;
  minLifetimeHours: number;
  packHours: number;
  packPrice: number;
  description: string;
}

export interface CampaignOffer {
  id: string;
  name: string;
  description: string;
  thresholdHours: number;
  rewardMinutes: number;
  active: boolean;
  redemptions: number;
}

export interface Customer {
  id: string;
  token: string;
  name: string;
  phone: string;
  membershipTierId: string | null;
  lifetimeMinutes: number;
  lifetimeSpend: number;
  visits: number;
  campaignProgressMinutes: number;
  freeRewardMinutes: number;
  prepaidMinutes: number;
  udhaarBalance: number;
  lastVisitAt: number;
  createdAt: number;
}

export interface UdhaarSettlement {
  id: string;
  customerId: string;
  customerName: string;
  customerToken: string;
  amount: number;
  paymentMethod: 'Cash' | 'UPI' | 'Card';
  utrNote: string;
  at: number;
  recordedBy: 'Staff' | 'Owner';
}

export interface InvoiceLineItem {
  label: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  total: number;
  type: 'gaming' | 'stock';
  skuId?: string;
}

export interface PaymentBreakdown {
  mode: PaymentMode;
  cashAmount: number;
  upiAmount: number;
  cardAmount: number;
  prepaidMinutesUsed: number;
  prepaidValue: number;
  udhaarAmount: number;
  utrRef: string;
}

export interface TransactionRecord {
  id: string;
  receiptNo: string;
  createdAt: number;
  type: 'session' | 'walkin' | 'pack';
  stationId: string | null;
  stationName: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerToken: string;
  durationMinutes: number;
  billableMinutes: number;
  rewardMinutesApplied: number;
  hourlyRate: number;
  gamingSubtotal: number;
  stockSubtotal: number;
  cogsTotal: number;
  discountPercent: number;
  discountAmount: number;
  discountReason: string;
  gstAmount: number;
  grandTotal: number;
  payment: PaymentBreakdown;
  items: InvoiceLineItem[];
  status: 'Completed' | 'Voided';
  voidReason: string;
  voidedAt: number | null;
  handledBy: 'Staff' | 'Owner';
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: string;
  kind: ExpenseKind;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  date: string; // YYYY-MM-DD
  notes: string;
  createdAt: number;
  isMonthlyTemplate?: boolean;
}

export interface AuditLogEntry {
  id: string;
  at: number;
  actor: 'Staff' | 'Owner';
  action:
    | 'VOID_RECEIPT'
    | 'RATE_EDIT'
    | 'RULE_EDIT'
    | 'DISCOUNT_OVERRIDE'
    | 'ZREPORT_CLOSE'
    | 'PIN_CHANGE'
    | 'SETUP_CONVERT'
    | 'DATA_RESTORE'
    | 'DATA_RESET'
    | 'CONTROLLER_SWAP'
    | 'TICKET_LOG'
    | 'WASTAGE_LOG'
    | 'SESSION_CANCEL'
    | 'STATION_TRANSFER'
    | 'PAYMENT_EDIT'
    | 'EXPENSE_VOID'
    | 'STOCK_EDIT'
    | 'PARTIAL_SETTLE'
    | 'POWER_CUT_FREEZE'
    | 'POWER_CUT_RESUME'
    | 'CONTROLLER_FREEZE'
    | 'COMP_MINUTES'
    | 'DAMAGE_FEE'
    | 'COUNTER_LOCK'
    | 'COUNTER_UNLOCK'
    | 'BIOMETRIC_ENROLL'
    | 'BIOMETRIC_REMOVE'
    | 'ROI_UNLOCK'
    | 'CONTROLLERS_MOVE'
    | 'CONTROLLER_OFF';
  target: string;
  reason: string;
  detail: string;
}

export interface ZReportRecord {
  id: string;
  date: string; // YYYY-MM-DD
  closedAt: number;
  openingFloat: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  prepaidValue: number;
  udhaarIssued: number;
  udhaarCollectedCash: number;
  udhaarCollectedOther: number;
  cashExpenses: number;
  expectedDrawerCash: number;
  countedDrawerCash: number;
  variance: number;
  grossSales: number;
  netSales: number;
  discounts: number;
  cogs: number;
  transactionCount: number;
  voidCount: number;
  notes: string;
  closedBy: 'Owner';
}

export interface SetupChecklistItem {
  id: string;
  category: string;
  name: string;
  spec: string;
  bucket: RequirementBucket;
  qty: Record<SetupTier, number>;
  unitCost: Record<SetupTier, number>;
  buyAdvice: string;
  skipReason: string;
  imageUrl?: string;
  stationKind?: StationKind;
  defaultHourlyRate?: number;
}

export interface SetupPlannerState {
  selectedTier: SetupTier;
  targetBudget?: number;
  controllerHourlyRate?: number;
  avgHourlyRate: number;
  avgDailyHoursPerStation: number;
  monthlyRent: number;
  monthlyElectricity: number;
  monthlyWifi: number;
  monthlyStaff: number;
  snackAttachRatePercent: number;
  snackMarginPercent: number;
  cashBufferMonths: number;
  includeSuggested: boolean;
  includeIgnorable: boolean;
  customQtyOverrides: Record<string, number>;
  customPhotoOverrides?: Record<string, string>;
}

export interface LoungeDatabase {
  schemaVersion: number;
  updatedAt: number;
  branding: BrandingConfig;
  stations: Station[];
  assets: Asset[];
  tickets: MaintenanceTicket[];
  stock: StockItem[];
  wastage: WastageLog[];
  memberships: MembershipTier[];
  campaigns: CampaignOffer[];
  customers: Customer[];
  settlements: UdhaarSettlement[];
  transactions: TransactionRecord[];
  expenses: ExpenseRecord[];
  auditLog: AuditLogEntry[];
  zReports: ZReportRecord[];
  setupPlanner: SetupPlannerState;
  dailyOpeningFloat: number;
  receiptSequence: number;
}
