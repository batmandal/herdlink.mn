import { describe, expect, it } from 'vitest';
import { levelFor, phoneSchema, registerInput } from '../src/index';

describe('levelFor', () => {
  it('uses defaults', () => {
    expect(levelFor('water_level', 50)).toBe('ok');
    expect(levelFor('water_level', 30)).toBe('warn');
    expect(levelFor('water_level', 10)).toBe('alarm');
  });
  it('threshold boundaries are not alerts', () => {
    expect(levelFor('water_level', 35)).toBe('ok');
    expect(levelFor('water_level', 12)).toBe('warn');
  });
  it('honours farm thresholds', () => {
    expect(levelFor('water_level', 50, { water_level: { warn: 60, alarm: 20 } })).toBe('warn');
  });
});

describe('phone', () => {
  it('normalises spaces and +976', () => {
    expect(phoneSchema.parse('+976 9911-2233')).toBe('99112233');
  });
  it('rejects short numbers', () => {
    expect(phoneSchema.safeParse('12345').success).toBe(false);
  });
  it('register needs 8+ char password', () => {
    expect(registerInput.safeParse({ name: 'a', phone: '99112233', password: 'short', farmName: 'f' }).success).toBe(false);
  });
});
