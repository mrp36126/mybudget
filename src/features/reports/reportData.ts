import type { ExpenseRecord } from '../../domain/models'

export interface PeriodTotal {
  hasRecord: boolean
  amountCents: number | null
  recordCount: number
}

export interface HistoricalComparisonPoint extends PeriodTotal {
  year: number
  differenceCents: number | null
  percentageChange: number | null
}

export function getPeriodTotal(expenses: readonly ExpenseRecord[], periodKey: string): PeriodTotal {
  const records = expenses.filter((expense) => expense.date.startsWith(periodKey))
  return {
    hasRecord: records.length > 0,
    amountCents: records.length ? records.reduce((total, expense) => total + expense.amountCents, 0) : null,
    recordCount: records.length,
  }
}

export function compareMonthAcrossYears(
  expenses: readonly ExpenseRecord[],
  selectedMonth: Date,
  firstYear = 2024,
): HistoricalComparisonPoint[] {
  const selectedYear = selectedMonth.getFullYear()
  const latestRecordYear = expenses.reduce((latest, expense) => Math.max(latest, Number(expense.date.slice(0, 4))), selectedYear)
  const lastYear = Math.max(selectedYear, latestRecordYear)
  const monthNumber = String(selectedMonth.getMonth() + 1).padStart(2, '0')
  const points: HistoricalComparisonPoint[] = []

  for (let year = firstYear; year <= lastYear; year += 1) {
    const total = getPeriodTotal(expenses, `${year}-${monthNumber}`)
    const previous = points.at(-1)
        const previousAmountCents = previous?.hasRecord ? previous.amountCents : null
        const differenceCents = total.amountCents !== null && previousAmountCents !== null
          ? total.amountCents - previousAmountCents
          : null
        const percentageChange = differenceCents !== null && previousAmountCents !== null && previousAmountCents > 0
          ? Math.round((differenceCents / previousAmountCents) * 1000) / 10
      : null

    points.push({ ...total, year, differenceCents, percentageChange })
  }
  return points
}