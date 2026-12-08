import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { formatMoney, parseMoney } from './money'

describe('parseMoney', () => {
  it.each([
    ['100.50', 10050],
    ['100', 10000],
    ['0.5', 50],
    ['0.05', 5],
    ['  42.1 ', 4210],
    ['1,00,000.25', 10000025],
    ['1,000', 100000],
    ['-12.34', -1234],
    ['-0', 0],
    ['0', 0],
  ])('parses %j as %i', (input, expected) => {
    expect(parseMoney(input)).toBe(expected)
  })

  it('never returns negative zero', () => {
    expect(Object.is(parseMoney('-0.00'), 0)).toBe(true)
  })

  it.each(['', '   ', 'abc', '1.234', '.5', '5.', '1e5', '--1', '1.2.3', 'NaN', '₹100', '+5'])(
    'rejects %j',
    (input) => {
      expect(() => parseMoney(input)).toThrow(/Invalid amount/)
    },
  )

  it('rejects amounts beyond the safe integer range', () => {
    expect(() => parseMoney('90071992547409.92')).toThrow(/too large/)
    expect(parseMoney('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('round-trips any integer paise value written as rupees', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e12, max: 1e12 }), (paise) => {
        const abs = Math.abs(paise)
        const text = `${paise < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
        expect(parseMoney(text)).toBe(paise === 0 ? 0 : paise)
      }),
      { numRuns: 1000 },
    )
  })
})

describe('formatMoney', () => {
  it('formats INR with Indian grouping by default', () => {
    expect(formatMoney(10000025)).toBe('₹1,00,000.25')
  })

  it('formats other currencies', () => {
    expect(formatMoney(123456, 'USD')).toBe('$1,234.56')
    expect(formatMoney(-1234, 'USD', 'en-US')).toBe('-$12.34')
  })

  it('rejects non-integer minor units', () => {
    expect(() => formatMoney(1.5)).toThrow(/integer/)
  })
})
