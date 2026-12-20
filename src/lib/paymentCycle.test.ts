import { describe, expect, it } from 'vitest'
import { getPaymentCycleExpenseDate, getPaymentCycleMonthKeys, isExpenseInPaymentCycle } from './paymentCycle'

describe('monthly payment cycle', () => {
  it('groups December 20th with January 1st', () => {
    const month = new Date(2026, 11, 1)

    expect(getPaymentCycleMonthKeys(month)).toEqual({
      currentMonthKey: '2026-12',
      nextMonthKey: '2027-01',
    })
    expect(getPaymentCycleExpenseDate(month, 20)).toBe('2026-12-20')
    expect(getPaymentCycleExpenseDate(month, 1)).toBe('2027-01-01')
  })

  it('includes only 20th and the following 1st in the cycle', () => {
    const month = new Date(2026, 11, 1)

    expect(isExpenseInPaymentCycle('2026-12-20', month)).toBe(true)
    expect(isExpenseInPaymentCycle('2027-01-01', month)).toBe(true)
    expect(isExpenseInPaymentCycle('2026-12-01', month)).toBe(false)
    expect(isExpenseInPaymentCycle('2027-01-20', month)).toBe(false)
  })
})
