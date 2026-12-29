import type { CampaignOffer, Customer, MembershipTier } from './types';

export interface CampaignEvaluation {
  campaignId: string;
  campaignName: string;
  minutesAdded: number;
  newProgressMinutes: number;
  unlockedRewardsCount: number;
  unlockedMinutesTotal: number;
  progressPercent: number;
  minutesToNextReward: number;
}

export function evaluateCampaignProgress(
  customer: Pick<Customer, 'campaignProgressMinutes' | 'freeRewardMinutes'>,
  addedSessionMinutes: number,
  campaign: CampaignOffer | null
): CampaignEvaluation | null {
  if (!campaign || !campaign.active || campaign.thresholdHours <= 0 || campaign.rewardMinutes <= 0) {
    return null;
  }

  const thresholdMinutes = Math.round(campaign.thresholdHours * 60);
  const combined = Math.max(0, customer.campaignProgressMinutes) + Math.max(0, Math.floor(addedSessionMinutes));
  const unlockedRewardsCount = Math.floor(combined / thresholdMinutes);
  const newProgressMinutes = combined % thresholdMinutes;
  const unlockedMinutesTotal = unlockedRewardsCount * campaign.rewardMinutes;
  const progressPercent = Math.min(100, Math.round((newProgressMinutes / thresholdMinutes) * 100));

  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    minutesAdded: Math.max(0, Math.floor(addedSessionMinutes)),
    newProgressMinutes,
    unlockedRewardsCount,
    unlockedMinutesTotal,
    progressPercent,
    minutesToNextReward: thresholdMinutes - newProgressMinutes,
  };
}

export function resolveMembershipDiscount(
  customer: Customer | null,
  tiers: MembershipTier[]
): { tier: MembershipTier | null; discountPercent: number } {
  if (!customer || !customer.membershipTierId) {
    return { tier: null, discountPercent: 0 };
  }
  const tier = tiers.find((t) => t.id === customer.membershipTierId) ?? null;
  return { tier, discountPercent: tier ? Math.max(0, Math.min(100, tier.discountPercent)) : 0 };
}

export function suggestMembershipTier(
  lifetimeMinutes: number,
  tiers: MembershipTier[]
): MembershipTier | null {
  const hours = lifetimeMinutes / 60;
  const sorted = [...tiers].sort((a, b) => b.minLifetimeHours - a.minLifetimeHours);
  return sorted.find((t) => hours >= t.minLifetimeHours) ?? null;
}

export function formatMinutesCompact(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}
