import { describe, expect, it } from 'vitest'
import type { ExpenseRecord } from '../../domain/models'
import { compareMonthAcrossYears, getPeriodTotal } from './reportData'

const expense = (expenseId: string, date: string, amountCents: number): ExpenseRecord => ({
  expenseId,
  date,
  description: 'Sample record',
  category: 'Housing',
  amountCents,
  paymentMethod: 'Debit order',
  notes: '',
  paymentId: 'bond',
})

describe('historical report calculations', () => {
  it('distinguishes a missing period from a recorded zero', () => {
    const missing = getPeriodTotal([], '2025-12')
    const recorded = getPeriodTotal([expense('zero', '2025-12-01', 100)], '2025-12')

    expect(missing).toEqual({ hasRecord: false, amountCents: null, recordCount: 0 })
    expect(recorded).toEqual({ hasRecord: true, amountCents: 100, recordCount: 1 })
  })

  it('compares periods across years without treating missing records as zero', () => {
    const records = [
      expense('a', '2024-12-01', 10000),
      expense('b', '2026-12-01', 8000),
    ]
    const result = compareMonthAcrossYears(records, new Date(2026, 11, 1))

    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ year: 2024, hasRecord: true, amountCents: 10000 })
    expect(result[1]).toMatchObject({ year: 2025, hasRecord: false, amountCents: null, differenceCents: null })
    expect(result[2]).toMatchObject({ year: 2026, hasRecord: true, amountCents: 8000, differenceCents: null, percentageChange: null })
  })

  it('computes a reduction only when both adjacent years have records', () => {
    const records = [expense('a', '2024-12-01', 10000), expense('b', '2025-12-01', 8000)]
    const result = compareMonthAcrossYears(records, new Date(2025, 11, 1))

    expect(result[1].differenceCents).toBe(-2000)
    expect(result[1].percentageChange).toBe(-20)
  })
})