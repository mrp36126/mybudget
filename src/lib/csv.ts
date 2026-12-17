import Papa from 'papaparse'
import type {
  BudgetData,
  CategoryRecord,
  CsvIssue,
  ExpenseRecord,
  HistoricalExpenseRecord,
  ImportBatch,
  MonthlyPaymentRecord,
} from '../domain/models'
import { emptyImportBatch } from '../domain/models'

export const CSV_HEADERS = {
  expenses: ['expense_id', 'date', 'description', 'category', 'amount', 'payment_method', 'notes', 'payment_id'],
  monthlyPayments: ['payment_id', 'description', 'category', 'expected_amount', 'due_day', 'status', 'active', 'notes'],
  categories: ['category_id', 'category_name', 'description', 'active'],
  historicalExpenses: ['record_id', 'date', 'description', 'category', 'amount', 'payment_method', 'payment_id', 'notes'],
} as const

export type CsvKind = keyof typeof CSV_HEADERS

export interface ParsedCsvFile {
  fileName: string
  kind?: CsvKind
  batch: ImportBatch
  issues: CsvIssue[]
}

type CsvRow = Record<string, string>

export function parseAmountCents(value: string): number | null {
  const normalized = value.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.split('.')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}

export function amountToCsv(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

export function parseCsvText(text: string, fileName: string): ParsedCsvFile {
  const batch = emptyImportBatch()
  const issues: CsvIssue[] = []
  const result = Papa.parse<CsvRow>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
    transform: (value) => value.trim(),
  })

  for (const error of result.errors) {
    issues.push({ fileName, row: error.row === undefined ? undefined : error.row + 2, message: error.message })
  }

  const kind = detectKind(result.meta.fields ?? [])
  if (!kind) {
    issues.push({ fileName, message: `CSV columns do not match a supported template. Expected: ${Object.values(CSV_HEADERS).map((headers) => headers.join(', ')).join(' OR ')}.` })
    return { fileName, batch, issues }
  }

  const seenIds = new Set<string>()
  const idField = {
    expenses: 'expense_id',
    monthlyPayments: 'payment_id',
    categories: 'category_id',
    historicalExpenses: 'record_id',
  }[kind]
  result.data.forEach((row, index) => {
    const rowNumber = index + 2
    const id = row[idField]?.trim() ?? ''
    const isDuplicate = Boolean(id && seenIds.has(id))
    if (id) seenIds.add(id)
    const record = parseRow(kind, row, fileName, rowNumber, issues)
    if (isDuplicate) {
      issues.push({ fileName, row: rowNumber, message: `Duplicate ID "${id}" within this file.` })
      return
    }
    if (!record) return
    appendRecord(batch, kind, record)
  })

  return { fileName, kind, batch, issues }
}

export function findDuplicateIssues(batch: ImportBatch, existing: BudgetData, fileName = 'Selected files'): CsvIssue[] {
  const issues: CsvIssue[] = []
  checkIds(batch.expenses, existing.expenses, (item) => item.expenseId, 'expense_id', fileName, issues)
  checkIds(batch.monthlyPayments, existing.monthlyPayments, (item) => item.paymentId, 'payment_id', fileName, issues)
  checkIds(batch.categories, existing.categories, (item) => item.categoryId, 'category_id', fileName, issues)
  checkIds(batch.historicalExpenses, existing.historicalExpenses, (item) => item.recordId, 'record_id', fileName, issues)

  const transactionKeys = new Set([
    ...existing.expenses.map(transactionKey),
    ...existing.historicalExpenses.map(transactionKey),
  ])
  for (const record of [...batch.expenses, ...batch.historicalExpenses]) {
    const key = transactionKey(record)
    if (transactionKeys.has(key)) {
      issues.push({ fileName, message: `A transaction with the same date, description, category, amount, and payment reference already exists: ${record.date} ${record.description}.` })
    }
    transactionKeys.add(key)
  }
  return issues
}

export function serializeCsv(kind: CsvKind, data: BudgetData): string {
  const rows = rowsForKind(kind, data)
  return Papa.unparse({ fields: [...CSV_HEADERS[kind]], data: rows })
}

function detectKind(fields: string[]): CsvKind | undefined {
  const sortedFields = [...fields].sort()
  return (Object.keys(CSV_HEADERS) as CsvKind[]).find((kind) => {
    const expected = [...CSV_HEADERS[kind]].sort()
    return expected.length === sortedFields.length && expected.every((field, index) => field === sortedFields[index])
  })
}

function parseRow(kind: CsvKind, row: CsvRow, fileName: string, rowNumber: number, issues: CsvIssue[]): ExpenseRecord | MonthlyPaymentRecord | CategoryRecord | HistoricalExpenseRecord | null {
  const before = issues.length
  const required = (field: string) => {
    const value = row[field]?.trim() ?? ''
    if (!value) issues.push({ fileName, row: rowNumber, message: `"${field}" is required.` })
    return value
  }
  const date = () => {
    const value = required('date')
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      issues.push({ fileName, row: rowNumber, message: 'Date must use ISO format YYYY-MM-DD.' })
    } else if (value) {
      const parsed = new Date(`${value}T00:00:00Z`)
      if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) {
        issues.push({ fileName, row: rowNumber, message: `"${value}" is not a valid calendar date.` })
      }
    }
    return value
  }
  const amount = (field: string) => {
    const value = required(field)
    const cents = parseAmountCents(value)
    if (value && cents === null) issues.push({ fileName, row: rowNumber, message: `"${field}" must be a positive amount with no more than two decimal places.` })
    return cents
  }
  const optional = (field: string) => row[field]?.trim() ?? ''
  let record: ExpenseRecord | MonthlyPaymentRecord | CategoryRecord | HistoricalExpenseRecord | null = null

  if (kind === 'expenses') {
    const expenseId = required('expense_id')
    const expenseDate = date()
    const description = required('description')
    const category = required('category')
    const amountCents = amount('amount')
    const paymentMethod = required('payment_method')
    if (issues.length === before && amountCents !== null) {
      record = { expenseId, date: expenseDate, description, category, amountCents, paymentMethod, notes: optional('notes'), paymentId: optional('payment_id') || null }
    }
  } else if (kind === 'monthlyPayments') {
    const paymentId = required('payment_id')
    const description = required('description')
    const category = required('category')
    const expectedAmountCents = amount('expected_amount')
    const dueDayValue = required('due_day')
    const dueDay = Number(dueDayValue)
    if (dueDayValue && (!/^\d{1,2}$/.test(dueDayValue) || dueDay < 1 || dueDay > 31)) issues.push({ fileName, row: rowNumber, message: '"due_day" must be a whole number from 1 to 31.' })
    const statusValue = required('status').toLowerCase()
    const statuses = { paid: 'Paid', 'partially paid': 'Partially paid', outstanding: 'Outstanding' } as const
    if (statusValue && !(statusValue in statuses)) issues.push({ fileName, row: rowNumber, message: '"status" must be Paid, Partially paid, or Outstanding.' })
    const activeValue = required('active').toLowerCase()
    if (activeValue && activeValue !== 'true' && activeValue !== 'false') issues.push({ fileName, row: rowNumber, message: '"active" must be true or false.' })
    if (issues.length === before && expectedAmountCents !== null) {
      record = { paymentId, description, category, expectedAmountCents, dueDay, status: statuses[statusValue as keyof typeof statuses], active: activeValue === 'true', notes: optional('notes') }
    }
  } else if (kind === 'categories') {
    const categoryId = required('category_id')
    const categoryName = required('category_name')
    const activeValue = required('active').toLowerCase()
    if (activeValue && activeValue !== 'true' && activeValue !== 'false') issues.push({ fileName, row: rowNumber, message: '"active" must be true or false.' })
    if (issues.length === before) record = { categoryId, categoryName, description: optional('description'), active: activeValue === 'true' }
  } else {
    const recordId = required('record_id')
    const recordDate = date()
    const description = required('description')
    const category = required('category')
    const amountCents = amount('amount')
    const paymentMethod = required('payment_method')
    if (issues.length === before && amountCents !== null) {
      record = { recordId, date: recordDate, description, category, amountCents, paymentMethod, paymentId: optional('payment_id') || null, notes: optional('notes') }
    }
  }
  return record
}

function appendRecord(batch: ImportBatch, kind: CsvKind, record: ExpenseRecord | MonthlyPaymentRecord | CategoryRecord | HistoricalExpenseRecord) {
  if (kind === 'expenses') batch.expenses.push(record as ExpenseRecord)
  else if (kind === 'monthlyPayments') batch.monthlyPayments.push(record as MonthlyPaymentRecord)
  else if (kind === 'categories') batch.categories.push(record as CategoryRecord)
  else batch.historicalExpenses.push(record as HistoricalExpenseRecord)
}

function checkIds<T>(incoming: T[], existing: T[], getId: (record: T) => string, field: string, fileName: string, issues: CsvIssue[]) {
  const existingIds = new Set(existing.map(getId))
  for (const record of incoming) {
    const id = getId(record)
    if (existingIds.has(id)) issues.push({ fileName, message: `Duplicate ${field} "${id}" already exists. Existing records were not changed.` })
    existingIds.add(id)
  }
}

function transactionKey(record: Pick<ExpenseRecord, 'date' | 'description' | 'category' | 'amountCents' | 'paymentId'> | Pick<HistoricalExpenseRecord, 'date' | 'description' | 'category' | 'amountCents' | 'paymentId'>) {
  return [record.date, record.description.trim().toLowerCase(), record.category.trim().toLowerCase(), record.amountCents, record.paymentId?.trim().toLowerCase() ?? ''].join('|')
}

function rowsForKind(kind: CsvKind, data: BudgetData): string[][] {
  if (kind === 'expenses') return data.expenses.map((item) => [item.expenseId, item.date, item.description, item.category, amountToCsv(item.amountCents), item.paymentMethod, item.notes, item.paymentId ?? ''])
  if (kind === 'monthlyPayments') return data.monthlyPayments.map((item) => [item.paymentId, item.description, item.category, amountToCsv(item.expectedAmountCents), String(item.dueDay), item.status, String(item.active), item.notes])
  if (kind === 'categories') return data.categories.map((item) => [item.categoryId, item.categoryName, item.description, String(item.active)])
  return data.historicalExpenses.map((item) => [item.recordId, item.date, item.description, item.category, amountToCsv(item.amountCents), item.paymentMethod, item.paymentId ?? '', item.notes])
}