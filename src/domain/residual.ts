/**
 * Residual risk: what is left of the inherent risk once the vendor's controls are counted.
 *
 *   reduction = questionnaire score / 100 x 0.7   (controls can remove at most 70% of the risk)
 *   residual  = inherent score x (1 - reduction)
 *
 * A must-have control answered "no" caps the reduction at 0.2. An unassessed vendor gets no reduction.
 * A required BAA that is missing or expired holds residual risk at High or above, whatever the controls,
 * because the contract gap is itself a compliance finding.
 */
import type { QuestionnaireScore } from './questionnaire';

export type ResidualLevel = 'critical' | 'high' | 'medium' | 'low';

export const MAX_REDUCTION = 0.7;
export const KNOCKOUT_REDUCTION = 0.2;

export const RESIDUAL_FLOOR: Record<ResidualLevel, number> = { critical: 60, high: 40, medium: 20, low: 0 };
export const RESIDUAL_LABEL: Record<ResidualLevel, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const RANK: Record<ResidualLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export function levelForScore(score: number): ResidualLevel {
  if (score >= RESIDUAL_FLOOR.critical) return 'critical';
  if (score >= RESIDUAL_FLOOR.high) return 'high';
  if (score >= RESIDUAL_FLOOR.medium) return 'medium';
  return 'low';
}

export const atLeast = (a: ResidualLevel, b: ResidualLevel): ResidualLevel => (RANK[a] >= RANK[b] ? a : b);
export const residualRank = (l: ResidualLevel) => RANK[l];

export interface ResidualRisk {
  score: number;
  level: ResidualLevel;
  reduction: number;
  /** Why the level is higher than the score alone gives. */
  floors: string[];
}

export function residualRisk(
  inherentScore: number,
  controls: Pick<QuestionnaireScore, 'score' | 'rating' | 'mustHaveFailures'>,
  opts: { baaGap: boolean },
): ResidualRisk {
  let reduction = controls.rating === 'not-assessed' ? 0 : (controls.score / 100) * MAX_REDUCTION;
  if (controls.mustHaveFailures.length > 0) reduction = Math.min(reduction, KNOCKOUT_REDUCTION);
  reduction = Math.round(reduction * 1000) / 1000;
  const score = Math.round(inherentScore * (1 - reduction));
  let level = levelForScore(score);
  const floors: string[] = [];
  if (opts.baaGap && RANK[level] < RANK.high) {
    level = 'high';
    floors.push('A required BAA is missing or expired, so residual risk is at least High.');
  }
  return { score, level, reduction, floors };
}
