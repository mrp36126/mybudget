export interface ExpenseRecord {
  expenseId: string
  date: string
  description: string
  category: string
  amountCents: number
  paymentMethod: string
  notes: string
  paymentId: string | null
}

export interface MonthlyPaymentRecord {
  paymentId: string
  description: string
  category: string
  iconKey?: string
  iconDataUrl?: string
  expectedAmountCents: number
  dueDay: number
  status: 'Paid' | 'Partially paid' | 'Outstanding'
  active: boolean
  notes: string
}

export interface CategoryRecord {
  categoryId: string
  categoryName: string
  description: string
  active: boolean
}

export interface HistoricalExpenseRecord {
  recordId: string
  date: string
  description: string
  category: string
  amountCents: number
  paymentMethod: string
  paymentId: string | null
  notes: string
}

export interface RewardPurchaseRecord {
  purchaseId: string
  date: string
  category: 'Groceries' | 'Fuel' | 'Clicks'
  amountCents: number
  notes: string
}

export interface ImportBatch {
  expenses: ExpenseRecord[]
  monthlyPayments: MonthlyPaymentRecord[]
  categories: CategoryRecord[]
  historicalExpenses: HistoricalExpenseRecord[]
}

export interface BudgetData extends ImportBatch {
  initialized: boolean
}

export interface CsvIssue {
  fileName: string
  row?: number
  message: string
}

export const emptyImportBatch = (): ImportBatch => ({
  expenses: [],
  monthlyPayments: [],
  categories: [],
  historicalExpenses: [],
})

export const emptyBudgetData = (): BudgetData => ({
  ...emptyImportBatch(),
  initialized: false,
})