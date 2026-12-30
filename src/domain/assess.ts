/** Puts every rule together into one assessment per vendor, and rolls them up for the portfolio. */
import { vendorAlerts, noticeDeadline, nextRenewal, sortAlerts, type Alert } from './alerts';
import { assessBaa, type BaaAssessment } from './baa';
import { reviewSchedule, type ReviewSchedule } from './cadence';
import { scoreQuestionnaire, type ControlRating, type QuestionnaireScore } from './questionnaire';
import { residualRank, residualRisk, type ResidualLevel, type ResidualRisk } from './residual';
import { inherentRisk, type InherentRisk, type Tier } from './tiering';
import type { Vendor } from './types';

export interface Assessment {
  vendor: Vendor;
  inherent: InherentRisk;
  controls: QuestionnaireScore;
  /** Tier 4 vendors do not need a questionnaire. */
  questionnaireRequired: boolean;
  residual: ResidualRisk;
  baa: BaaAssessment;
  review: ReviewSchedule;
  alerts: Alert[];
  renewsOn: string | null;
  noticeBy: string | null;
}

export function assessVendor(vendor: Vendor, today: string): Assessment {
  const inherent = inherentRisk(vendor);
  const controls = scoreQuestionnaire(vendor.questionnaire, vendor.evidence, inherent.tier, today);
  const baa = assessBaa(vendor, today);
  const residual = residualRisk(inherent.score, controls, { baaGap: baa.gap });
  const review = reviewSchedule(vendor, inherent.tier, residual.level, today);
  return {
    vendor,
    inherent,
    controls,
    questionnaireRequired: inherent.tier < 4,
    residual,
    baa,
    review,
    alerts: vendorAlerts(vendor, today, { baaRequired: baa.requirement.required }),
    renewsOn: nextRenewal(vendor.contract, today),
    noticeBy: noticeDeadline(vendor.contract, today),
  };
}

export const isLive = (a: Assessment) => a.vendor.status !== 'offboarded';

export const RATINGS: Exclude<ControlRating, 'not-assessed'>[] = ['strong', 'adequate', 'weak', 'poor'];
export const TIERS: Tier[] = [1, 2, 3, 4];
export const LEVELS: ResidualLevel[] = ['critical', 'high', 'medium', 'low'];

export interface Portfolio {
  live: Assessment[];
  vendorCount: number;
  annualSpendUsd: number;
  byTier: Record<Tier, number>;
  byResidual: Record<ResidualLevel, number>;
  phiVendors: Assessment[];
  baaRequired: Assessment[];
  baaGaps: Assessment[];
  clauseGaps: Assessment[];
  overdue: Assessment[];
  dueSoon: Assessment[];
  alerts: Alert[];
  /** Inherent tier (rows) against control rating (columns), counting live vendors. */
  heatmap: Record<Tier, Record<ControlRating, number>>;
  topResidual: Assessment[];
  evidenceGaps: number;
  offboarding: Assessment[];
}

export function portfolio(all: readonly Assessment[]): Portfolio {
  const live = all.filter(isLive);
  const byTier: Record<Tier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const byResidual: Record<ResidualLevel, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const emptyRow = (): Record<ControlRating, number> => ({
    strong: 0,
    adequate: 0,
    weak: 0,
    poor: 0,
    'not-assessed': 0,
  });
  const heatmap: Record<Tier, Record<ControlRating, number>> = {
    1: emptyRow(),
    2: emptyRow(),
    3: emptyRow(),
    4: emptyRow(),
  };
  for (const a of live) {
    byTier[a.inherent.tier]++;
    byResidual[a.residual.level]++;
    heatmap[a.inherent.tier][a.controls.rating]++;
  }
  return {
    live,
    vendorCount: live.length,
    annualSpendUsd: live.reduce((s, a) => s + a.vendor.contract.annualValueUsd, 0),
    byTier,
    byResidual,
    phiVendors: live.filter((a) => a.vendor.dataTypes.includes('phi')),
    baaRequired: live.filter((a) => a.baa.requirement.required),
    baaGaps: live.filter((a) => a.baa.gap),
    clauseGaps: live.filter((a) => a.baa.position === 'clause-gaps'),
    overdue: live
      .filter((a) => a.review.state === 'overdue')
      .sort((x, y) => (x.review.daysUntilDue ?? 0) - (y.review.daysUntilDue ?? 0)),
    dueSoon: live
      .filter((a) => a.review.state === 'due-soon')
      .sort((x, y) => (x.review.daysUntilDue ?? 0) - (y.review.daysUntilDue ?? 0)),
    alerts: sortAlerts(live.flatMap((a) => a.alerts)),
    heatmap,
    topResidual: [...live]
      .sort(
        (x, y) =>
          residualRank(y.residual.level) - residualRank(x.residual.level) ||
          y.residual.score - x.residual.score ||
          x.vendor.name.localeCompare(y.vendor.name),
      )
      .slice(0, 6),
    evidenceGaps: live.reduce((s, a) => s + a.controls.evidenceGaps.length, 0),
    offboarding: live.filter((a) => a.vendor.status === 'offboarding'),
  };
}

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** The front-page headline: the single most important thing in the portfolio today. */
export function headline(p: Portfolio): { title: string; deck: string } {
  const gaps = p.baaGaps.length;
  if (gaps > 0) {
    const names = p.baaGaps.map((a) => a.vendor.name);
    const who =
      gaps === 1
        ? `${names[0]} needs`
        : gaps === 2
          ? `${names[0]} and ${names[1]} need`
          : `${names[0]}, ${names[1]} and ${gaps - 2} more need`;
    const upcoming = p.alerts.filter((a) => a.band !== 'lapsed').length;
    return {
      title: `${countWord(gaps)} vendor${gaps === 1 ? '' : 's'} handle${gaps === 1 ? 's' : ''} patient data without a signed BAA`,
      deck: `${who} a business associate agreement before any more PHI is shared. ${p.overdue.length} review${p.overdue.length === 1 ? ' is' : 's are'} overdue and ${upcoming} renewal date${upcoming === 1 ? ' falls' : 's fall'} in the next 90 days.`,
    };
  }
  if (p.overdue.length > 0) {
    return {
      title: `${countWord(p.overdue.length)} vendor review${p.overdue.length === 1 ? ' is' : 's are'} overdue`,
      deck: `Every vendor that handles PHI has a signed BAA. The next job is catching up on reassessments, starting with ${p.overdue[0]?.vendor.name}.`,
    };
  }
  return {
    title: 'Every PHI vendor is under a signed BAA and every review is on time',
    deck: `${p.alerts.length} renewal date${p.alerts.length === 1 ? ' falls' : 's fall'} in the next 90 days.`,
  };
}
