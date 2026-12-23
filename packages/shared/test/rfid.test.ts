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

  // UHF EPC Gen2 (fixed gate readers, some handhelds): 96-bit EPC = 24 hex characters
  it.each([
    ['000000000000000000000214', '000000000000000000000214'], // all digits, but no country code: EPC, not FDX-B 000000000000214
    ['000000000000000000000B28', '000000000000000000000B28'],
    ['000000000000000000002bfc\r\n', '000000000000000000002BFC'],
    ['E280 1170 0000 0208 0C6B 1D53', 'E2801170000002080C6B1D53'],
    ['EPC:E2801170000002080C6B1D53', 'E2801170000002080C6B1D53'],
    ['E2801170000002080C6B1D53AABBCCDD', 'E2801170000002080C6B1D53AABBCCDD'], // 128-bit
    ['000000000496000012345678', '496000012345678'],          // FDX-B reader padding to 24 digits stays FDX-B
  ])('UHF %j → %s', (raw, want) => expect(parseEid(raw)).toBe(want));
  it.each([['0000000000000000000000000000000B28'], ['00000000000000000000B28'], ['000000000000000']])('rejects broken read %j', (raw) => expect(parseEid(raw)).toBeNull());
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
