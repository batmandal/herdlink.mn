import { describe, expect, it } from 'vitest';
import { parseEid, animalInput, animalPatch } from '../src/index';

describe('parseEid: what RFID readers send', () => {
  it.each([
    ['982000123456789', '982000123456789'],
    ['982 000123456789', '982000123456789'],           // Allflex / Gallagher display format
    ['982_000123456789', '982000123456789'],
    ['982-000123456789', '982000123456789'],
    ['982000123456789\r\n', '982000123456789'],          // serial line ending
    ['LA 982 000123456789', '982000123456789'],          // prefix letters
    ['0982000123456789', '982000123456789'],             // zero-padded
    ['A0000000982000123456789', '982000123456789'],
    ['496 001234567890', '496001234567890'],             // Mongolia country code
  ])('%j → %s', (raw, want) => expect(parseEid(raw)).toBe(want));

  it.each([['98200012345678'], ['9820001234567890'], ['abc'], [''], ['1234 5678']])('rejects %j', (raw) => expect(parseEid(raw)).toBeNull());
});

describe('animal input', () => {
  const base = { tag: 'ХН-0001', species: 'хонь', sex: 'эм' } as const;
  it('normalises the EID', () => expect(animalInput.parse({ ...base, eid: '982 000123456789' }).eid).toBe('982000123456789'));
  it('rejects a bad EID', () => expect(animalInput.safeParse({ ...base, eid: '12345' }).success).toBe(false));
  it('accepts an exit and its clearing', () => {
    expect(animalPatch.parse({ exitAt: 1, exitReason: 'Зарсан', exitPrice: 350000 }).exitReason).toBe('Зарсан');
    expect(animalPatch.parse({ exitAt: null }).exitAt).toBeNull();
  });
  it('rejects an unknown exit reason', () => expect(animalPatch.safeParse({ exitReason: 'Бэлэглэсэн' }).success).toBe(false));
});
