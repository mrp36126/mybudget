import { addMonths, format, startOfMonth } from 'date-fns'

export function getPaymentCycleMonthKeys(selectedMonth: Date): { currentMonthKey: string; nextMonthKey: string } {
  const start = startOfMonth(selectedMonth)
  return {
    currentMonthKey: format(start, 'yyyy-MM'),
    nextMonthKey: format(addMonths(start, 1), 'yyyy-MM'),
  }
}

export function getPaymentCycleExpenseDate(selectedMonth: Date, dueDay: number): string {
  const { currentMonthKey, nextMonthKey } = getPaymentCycleMonthKeys(selectedMonth)
  return `${dueDay === 1 ? nextMonthKey : currentMonthKey}-${String(dueDay).padStart(2, '0')}`
}

export function isExpenseInPaymentCycle(expenseDate: string, selectedMonth: Date): boolean {
  const { currentMonthKey, nextMonthKey } = getPaymentCycleMonthKeys(selectedMonth)
  return expenseDate === `${currentMonthKey}-20` || expenseDate === `${nextMonthKey}-01`
}
