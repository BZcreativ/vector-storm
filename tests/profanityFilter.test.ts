import { describe, expect, it } from 'vitest';
import * as filterModule from '../src/utils/profanityFilter';

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('booth initials profanity filter', () => {
  it('accepts valid 3-character uppercase alphanumeric tags and rejects invalid lengths/symbols', () => {
    const isAllowedInitials = getFunction(filterModule, 'isAllowedInitials') as (value: string) => boolean;
    expect(isAllowedInitials('C9X')).toBe(true);
    expect(isAllowedInitials('ACE')).toBe(true);
    expect(isAllowedInitials('A12')).toBe(true);
    expect(isAllowedInitials('ab')).toBe(false);
    expect(isAllowedInitials('ABCD')).toBe(false);
    expect(isAllowedInitials('A-1')).toBe(false);
    expect(isAllowedInitials('???')).toBe(false);
  });

  it('blocks banned 3-letter combinations case-insensitively and handles leetspeak', () => {
    const isAllowedInitials = getFunction(filterModule, 'isAllowedInitials') as (value: string) => boolean;
    expect(isAllowedInitials('ASS')).toBe(false);
    expect(isAllowedInitials('fuk')).toBe(false);
    expect(isAllowedInitials('F4G')).toBe(false);
    expect(isAllowedInitials('KKK')).toBe(false);
  });
});
