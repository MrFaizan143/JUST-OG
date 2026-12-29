import React, { useState } from 'react';
import { Plus, X, Check, MessageCircle } from 'lucide-react';
import { generateCustomerToken, normalizePhone } from '../domain/billing';
import { formatMoney } from '../domain/brand';
import { formatMinutesCompact } from '../domain/offers';
import type { CampaignOffer, Customer, MembershipTier } from '../domain/types';
import { PastelProgressBar } from './MicroCharts';

interface OffersViewProps {
  campaigns: CampaignOffer[];
  memberships: MembershipTier[];
  customers: Customer[];
  currency: string;
  onToggleCampaign: (id: string) => void;
  onCreateCampaign: (params: {
    name: string;
    description: string;
    thresholdHours: number;
    rewardMinutes: number;
  }) => void;
  onUpdateTier: (tierId: string, discountPercent: number) => void;
  onAssignTier: (customerId: string, tierId: string | null) => void;
  onSellPrepaidPack: (params: {
    customerId: string;
    tier: MembershipTier;
    method: 'Cash' | 'UPI' | 'Card';
  }) => void;
  onSettleUdhaar: (params: {
    customerId: string;
    amount: number;
    method: 'Cash' | 'UPI' | 'Card';
    utrNote: string;
  }) => void;
  onAddCustomer: (params: { name: string; phone: string }) => void;
}

export const OffersView: React.FC<OffersViewProps> = ({
  campaigns,
  memberships,
  customers,
  currency,
  onToggleCampaign,
  onCreateCampaign,
  onUpdateTier,
  onAssignTier,
  onSellPrepaidPack,
  onSettleUdhaar,
  onAddCustomer,
}) => {
  const [showNewCmp, setShowNewCmp] = useState(false);
  const [cmpName, setCmpName] = useState('');
  const [cmpThreshold, setCmpThreshold] = useState(6);
  const [cmpReward, setCmpReward] = useState(60);
  const [settleTarget, setSettleTarget] = useState<Customer | null>(null);
  const [settleAmt, setSettleAmt] = useState(0);
  const [settleMethod, setSettleMethod] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [settleUtr, setSettleUtr] = useState('');
  const [packTarget, setPackTarget] = useState<Customer | null>(null);
  const [showNewCust, setShowNewCust] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [search, setSearch] = useState('');

  const totalUdhaar = customers.reduce((s, c) => s + c.udhaarBalance, 0);
  const visibleCustomers = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const digits = q.replace(/\D/g, '');
    return (
      `${c.name} ${c.phone} ${c.token}`.toLowerCase().includes(q) ||
      (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits))
    );
  });

  return (
    <div className="space-y-5 sm:space-y-6 reveal-rise">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink">Offers &amp; Players</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="glass-well px-2.5 py-1 rounded-full">
              <span className="font-mono tabular-nums font-semibold text-ink">{customers.length}</span> players
            </span>
            <span className="badge-running px-2.5 py-1 rounded-full">
              <span className="font-mono tabular-nums font-semibold">{campaigns.filter((c) => c.active).length}</span> active campaigns
            </span>
            <span className={`px-2.5 py-1 rounded-full ${totalUdhaar > 0 ? 'badge-paused' : 'glass-well'}`}>
              Udhaar <span className="font-mono tabular-nums font-semibold">{formatMoney(totalUdhaar, currency)}</span>
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowNewCust(true)}
            className="press-tactile h-11 sm:h-9 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap"
          >
            + Add Player
          </button>
          <button
            type="button"
            onClick={() => setShowNewCmp(true)}
            className="press-tactile inline-flex items-center gap-1.5 h-11 sm:h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer whitespace-nowrap shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            New Campaign
          </button>
        </div>
      </div>

      {/* Campaigns & Memberships Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Reward Campaigns</h2>
          <div className="glass-card rounded-[20px] divide-y divide-hairline overflow-hidden">
            {campaigns.length === 0 ? (
              <div className="p-7 text-center space-y-2.5">
                <p className="text-xs text-ink-muted">No active campaigns yet. Reward repeat squads with bonus minutes.</p>
                <button
                  type="button"
                  onClick={() => setShowNewCmp(true)}
                  className="press-tactile inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Campaign
                </button>
              </div>
            ) : campaigns.map((cmp) => {
              const targetPct = Math.min(100, Math.max(12, cmp.redemptions * 12));
              return (
                <div key={cmp.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-semibold text-ink">{cmp.name}</div>
                      <p className="text-xs text-ink-muted">{cmp.description}</p>
                      <p className="text-[11px] text-ink-subtle font-mono tabular-nums pt-0.5">
                        {cmp.thresholdHours}h → +{cmp.rewardMinutes}m free · {cmp.redemptions} redeemed
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleCampaign(cmp.id)}
                      className={`press-tactile h-8 px-3.5 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                        cmp.active
                          ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518]'
                          : 'border border-hairline bg-surface-subtle text-ink-muted hover:text-ink'
                      }`}
                    >
                      {cmp.active ? 'Active' : 'Paused'}
                    </button>
                  </div>
                  <PastelProgressBar percent={targetPct} tone={cmp.active ? 'lavender' : 'sky'} />
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Membership Tiers &amp; Hour Packs</h2>
          <div className="glass-card rounded-[20px] divide-y divide-hairline overflow-hidden">
            {memberships.length === 0 ? (
              <div className="p-7 text-center space-y-1.5">
                <p className="text-xs font-medium text-ink">No membership tiers configured</p>
                <p className="text-[11px] text-ink-muted">
                  Start serving players right away or load sample tiers from Settings.
                </p>
              </div>
            ) : memberships.map((tier, idx) => (
              <div key={tier.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-semibold text-ink">{tier.name}</div>
                    <p className="text-xs text-ink-muted">{tier.description}</p>
                    <p className="text-[11px] text-ink-subtle font-mono tabular-nums">
                      Pack: {tier.packHours}h for {formatMoney(tier.packPrice, currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={50}
                      aria-label={`${tier.name} discount percent`}
                      value={tier.discountPercent}
                      onChange={(e) =>
                        onUpdateTier(tier.id, Math.max(0, Math.min(50, Number(e.target.value) || 0)))
                      }
                      className="w-16 rounded-full border border-hairline bg-surface-subtle px-2 py-1.5 text-center text-xs font-mono tabular-nums text-ink [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="text-xs text-ink-subtle">% off</span>
                  </div>
                </div>
                <PastelProgressBar
                  percent={Math.min(100, tier.discountPercent * 3.3)}
                  tone={idx === 0 ? 'sky' : idx === 1 ? 'peach' : 'mint'}
                />
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Customer Directory */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-ink">Player Tokens &amp; Udhaar Ledger</h2>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, or token…"
            className="w-full sm:w-64 rounded-full border border-hairline bg-surface-subtle px-4 py-2 text-xs text-ink focus:outline-none focus:border-hairline-strong"
          />
        </div>

        <div className="glass-card rounded-[20px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[760px]">
              <thead>
                <tr className="border-b border-hairline text-xs text-ink-subtle">
                  <th className="py-3 px-4 font-medium">Player &amp; Token</th>
                  <th className="py-3 px-4 font-medium">Tier</th>
                  <th className="py-3 px-4 font-medium text-right">Playtime</th>
                  <th className="py-3 px-4 font-medium text-right">Prepaid / Free</th>
                  <th className="py-3 px-4 font-medium text-right">Udhaar Due</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {visibleCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center space-y-2.5">
                      <p className="text-xs text-ink-muted">
                        {customers.length === 0
                          ? 'No players yet. Tokens are created automatically on checkout or add your first regular.'
                          : 'No players match your search.'}
                      </p>
                      {customers.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setShowNewCust(true)}
                          className="press-tactile inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add First Player
                        </button>
                      )}
                    </td>
                  </tr>
                ) : visibleCustomers.map((cust) => (
                  <tr key={cust.id} className="hover:bg-ink/[0.02] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-ink">{cust.name}</div>
                      <div className="text-[11px] text-ink-subtle font-mono tabular-nums">
                        {cust.token} · {cust.phone} · {cust.visits} visits
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Membership tier for ${cust.name}`}
                        value={cust.membershipTierId ?? ''}
                        onChange={(e) => onAssignTier(cust.id, e.target.value || null)}
                        className="rounded-full border border-hairline bg-surface-subtle px-3 py-1 text-xs text-ink"
                      >
                        <option value="">None</option>
                        {memberships.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.discountPercent}%)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink-muted">
                      {formatMinutesCompact(cust.lifetimeMinutes)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink">
                      {formatMinutesCompact(cust.prepaidMinutes)}
                      {cust.freeRewardMinutes > 0 && (
                        <span className="text-ok font-semibold"> +{cust.freeRewardMinutes}m</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full font-mono tabular-nums text-xs font-medium ${
                          cust.udhaarBalance > 0 ? 'badge-paused' : 'text-ink-subtle'
                        }`}
                      >
                        {formatMoney(cust.udhaarBalance, currency)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPackTarget(cust)}
                          className="px-2.5 py-1 rounded-full border border-hairline bg-surface-subtle text-xs text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap"
                        >
                          +Pack
                        </button>
                        {cust.udhaarBalance > 0 && (
                          <>
                            <a
                              href={`https://wa.me/91${cust.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                                `Hi ${cust.name}, friendly reminder from JUST×OG: your pending balance is ${formatMoney(cust.udhaarBalance, currency)} (Token ${cust.token}). Thank you!`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Send WhatsApp Udhaar reminder to ${cust.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full badge-running text-[11px] font-medium hover:opacity-90 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3 h-3" strokeWidth={1.9} />
                              Remind
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setSettleTarget(cust);
                                setSettleAmt(cust.udhaarBalance);
                                setSettleMethod('Cash');
                                setSettleUtr('');
                              }}
                              className="px-2.5 py-1 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-medium cursor-pointer whitespace-nowrap"
                            >
                              Settle
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* New Campaign Bottom Sheet / Modal */}
      {showNewCmp && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowNewCmp(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!cmpName.trim()) return;
              onCreateCampaign({
                name: cmpName.trim(),
                description: `Complete ${cmpThreshold} hours, get ${cmpReward} minutes free.`,
                thresholdHours: Math.max(1, cmpThreshold),
                rewardMinutes: Math.max(15, cmpReward),
              });
              setShowNewCmp(false);
              setCmpName('');
            }}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-ink">Create Custom Campaign</h3>
              <button
                type="button"
                onClick={() => setShowNewCmp(false)}
                className="w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center cursor-pointer text-ink-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Campaign Name</span>
              <input
                required
                value={cmpName}
                onChange={(e) => setCmpName(e.target.value)}
                placeholder="Play 6 Get 1 Hour"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 text-ink-muted">
                <span>Threshold (hours)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  value={cmpThreshold}
                  onChange={(e) => setCmpThreshold(Number(e.target.value) || 6)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>Free Reward (minutes)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={15}
                  step={15}
                  value={cmpReward}
                  onChange={(e) => setCmpReward(Number(e.target.value) || 30)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewCmp(false)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile flex-1 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                Save Campaign
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Settle Udhaar Bottom Sheet */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSettleTarget(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSettleUdhaar({
                customerId: settleTarget.id,
                amount: Math.min(settleTarget.udhaarBalance, Math.max(1, settleAmt)),
                method: settleMethod,
                utrNote: settleUtr,
              });
              setSettleTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-semibold text-ink">
              Settle Udhaar · {settleTarget.name}
            </h3>
            <p className="text-xs text-ink-muted font-mono tabular-nums">
              {settleTarget.token} · Pending {formatMoney(settleTarget.udhaarBalance, currency)}
            </p>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Amount Collected ({currency})</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={settleTarget.udhaarBalance}
                value={settleAmt}
                onChange={(e) => setSettleAmt(Number(e.target.value) || 0)}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
              />
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Cash', 'UPI', 'Card'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSettleMethod(m)}
                  className={`h-10 rounded-full border text-xs font-medium cursor-pointer ${
                    settleMethod === m
                      ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent'
                      : 'border-hairline bg-surface-subtle text-ink-muted'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {settleMethod === 'UPI' && (
              <input
                value={settleUtr}
                onChange={(e) => setSettleUtr(e.target.value)}
                placeholder="Manual UTR ref"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-xs font-mono text-ink"
              />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile flex-1 inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Record Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Prepaid Hour Pack Bottom Sheet */}
      {packTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPackTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-semibold text-ink">
              Top Up Prepaid Pack · {packTarget.name}
            </h3>
            <div className="space-y-2">
              {memberships.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    onSellPrepaidPack({ customerId: packTarget.id, tier, method: 'UPI' });
                    setPackTarget(null);
                  }}
                  className="press-tactile w-full flex items-center justify-between p-3.5 rounded-[16px] glass-well hover:border-hairline-strong text-left cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      {tier.name} · {tier.packHours}h
                    </div>
                    <div className="text-xs text-ink-muted">
                      Adds {tier.packHours * 60} prepaid minutes
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-semibold text-ink">
                    {formatMoney(tier.packPrice, currency)}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPackTarget(null)}
              className="w-full h-11 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink-muted cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Add Customer Bottom Sheet */}
      {showNewCust && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowNewCust(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!custName.trim() || normalizePhone(custPhone).length < 10) return;
              onAddCustomer({ name: custName.trim(), phone: normalizePhone(custPhone) });
              setShowNewCust(false);
              setCustName('');
              setCustPhone('');
            }}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-semibold text-ink">Register Regular Player</h3>
            <input
              required
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="Full name"
              className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
            />
            <input
              required
              type="tel"
              inputMode="numeric"
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="10-digit phone number"
              className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono text-ink"
            />
            {normalizePhone(custPhone).length >= 4 && (
              <p className="text-xs text-ink-muted glass-well px-3 py-2">
                Auto token:{' '}
                <span className="font-mono font-semibold text-ink">
                  {generateCustomerToken(custPhone)}
                </span>
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowNewCust(false)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                Save Player
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
