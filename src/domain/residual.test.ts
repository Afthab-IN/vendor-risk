import { describe, expect, it } from 'vitest';
import { QUESTION_BY_ID } from './questionnaire';
import { atLeast, levelForScore, residualRisk } from './residual';

const controls = (
  score: number,
  rating: 'strong' | 'adequate' | 'weak' | 'poor' | 'not-assessed',
  knockout = false,
) => ({
  score,
  rating,
  mustHaveFailures: knockout ? [QUESTION_BY_ID.get('A1')!] : [],
});

describe('residual risk', () => {
  it('reduces inherent risk by up to 70% in proportion to the questionnaire score', () => {
    expect(residualRisk(100, controls(100, 'strong'), { baaGap: false })).toMatchObject({
      reduction: 0.7,
      score: 30,
      level: 'medium',
    });
    expect(residualRisk(80, controls(50, 'weak'), { baaGap: false })).toMatchObject({
      reduction: 0.35,
      score: 52,
    });
  });

  it('gives no reduction to a vendor that has not been assessed', () => {
    expect(residualRisk(72, controls(0, 'not-assessed'), { baaGap: false })).toMatchObject({
      reduction: 0,
      score: 72,
      level: 'critical',
    });
  });

  it('caps the reduction at 20% when a must-have control is missing', () => {
    const r = residualRisk(90, controls(85, 'weak', true), { baaGap: false });
    expect(r.reduction).toBe(0.2);
    expect(r.score).toBe(72);
    expect(r.level).toBe('critical');
  });

  it('holds a required BAA gap at High even with excellent controls', () => {
    const r = residualRisk(50, controls(100, 'strong'), { baaGap: true });
    expect(r.score).toBe(15);
    expect(r.level).toBe('high');
    expect(r.floors).toHaveLength(1);
  });

  it('does not lower a Critical residual because of the BAA floor', () => {
    expect(residualRisk(100, controls(0, 'not-assessed'), { baaGap: true })).toMatchObject({
      level: 'critical',
      floors: [],
    });
  });

  it.each([
    [60, 'critical'],
    [59, 'high'],
    [40, 'high'],
    [39, 'medium'],
    [20, 'medium'],
    [19, 'low'],
  ] as const)('score %i is %s', (score, level) => {
    expect(levelForScore(score)).toBe(level);
  });

  it('atLeast keeps the more severe level', () => {
    expect(atLeast('low', 'high')).toBe('high');
    expect(atLeast('critical', 'medium')).toBe('critical');
  });
});
