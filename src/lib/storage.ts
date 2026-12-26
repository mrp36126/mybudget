import { openDB, type DBSchema } from 'idb'
import type { BudgetData, CategoryRecord, ExpenseRecord, HistoricalExpenseRecord, ImportBatch, MonthlyPaymentRecord, RewardPurchaseRecord } from '../domain/models'
import { emptyBudgetData } from '../domain/models'
import { findDuplicateIssues, parseCsvText, serializeCsv, type CsvKind } from './csv'
import { supabase } from './supabase'

const useSupabase = typeof window !== 'undefined'

interface BudgetDatabase extends DBSchema {
  expenses: { key: string; value: ExpenseRecord }
  monthlyPayments: { key: string; value: MonthlyPaymentRecord }
  categories: { key: string; value: CategoryRecord }
  historicalExpenses: { key: string; value: HistoricalExpenseRecord }
  rewardPurchases: { key: string; value: RewardPurchaseRecord }
  monthlyPaymentChecks: { key: string; value: MonthlyPaymentCheck }
  meta: { key: string; value: boolean }
}

export interface MonthlyPaymentCheck {
  key: string
  monthKey: string
  paymentId: string
  paid: boolean
}

const databaseName = 'mybudget-local'
const databaseVersion = 3

function openBudgetDatabase() {
  return openDB<BudgetDatabase>(databaseName, databaseVersion, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('expenses')) database.createObjectStore('expenses', { keyPath: 'expenseId' })
      if (!database.objectStoreNames.contains('monthlyPayments')) database.createObjectStore('monthlyPayments', { keyPath: 'paymentId' })
      if (!database.objectStoreNames.contains('categories')) database.createObjectStore('categories', { keyPath: 'categoryId' })
      if (!database.objectStoreNames.contains('historicalExpenses')) database.createObjectStore('historicalExpenses', { keyPath: 'recordId' })
      if (!database.objectStoreNames.contains('rewardPurchases')) database.createObjectStore('rewardPurchases', { keyPath: 'purchaseId' })
      if (!database.objectStoreNames.contains('monthlyPaymentChecks')) database.createObjectStore('monthlyPaymentChecks', { keyPath: 'key' })
      if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta')
    },
  })
}

export class ImportValidationError extends Error {
  readonly issues: Array<{ fileName: string; row?: number; message: string }>

  constructor(issues: Array<{ fileName: string; row?: number; message: string }>) {
    super('Import was not applied. Review the errors and try again.')
    this.name = 'ImportValidationError'
    this.issues = issues
  }
}

export async function loadBudgetData(): Promise<BudgetData> {
  if (useSupabase && supabase) {
    const [expenses, monthlyPayments, categories, historicalExpenses, meta] = await Promise.all([
      supabase.from('expenses').select('*'),
      supabase.from('monthly_payments').select('*'),
      supabase.from('categories').select('*'),
      supabase.from('historical_expenses').select('*'),
      supabase.from('app_meta').select('initialized').maybeSingle(),
    ])
    for (const result of [expenses, monthlyPayments, categories, historicalExpenses, meta]) {
      if (result.error) throw result.error
    }
    return {
      expenses: (expenses.data ?? []) as ExpenseRecord[],
      monthlyPayments: (monthlyPayments.data ?? []) as MonthlyPaymentRecord[],
      categories: (categories.data ?? []) as CategoryRecord[],
      historicalExpenses: (historicalExpenses.data ?? []) as HistoricalExpenseRecord[],
      initialized: meta.data?.initialized === true,
    }
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction(['expenses', 'monthlyPayments', 'categories', 'historicalExpenses', 'meta'], 'readonly')
    const [expenses, monthlyPayments, categories, historicalExpenses, initialized] = await Promise.all([
      transaction.objectStore('expenses').getAll(),
      transaction.objectStore('monthlyPayments').getAll(),
      transaction.objectStore('categories').getAll(),
      transaction.objectStore('historicalExpenses').getAll(),
      transaction.objectStore('meta').get('initialized'),
    ])
    await transaction.done
    return { expenses, monthlyPayments, categories, historicalExpenses, initialized: initialized === true }
  } finally {
    database.close()
  }
}

export async function importCsvFiles(files: readonly File[]): Promise<ImportBatch> {
  if (!files.length) throw new Error('Choose at least one CSV file to import.')

  const parsedFiles = await Promise.all(files.map(async (file) => parseCsvText(await file.text(), file.name)))
  const issues = parsedFiles.flatMap((file) => file.issues)
  const kinds = new Set<string>()
  for (const file of parsedFiles) {
    if (!file.kind) continue
    if (kinds.has(file.kind)) issues.push({ fileName: file.fileName, message: `Only one ${file.kind} file can be imported at a time.` })
    kinds.add(file.kind)
  }

  const batch: ImportBatch = {
    expenses: parsedFiles.flatMap((file) => file.batch.expenses),
    monthlyPayments: parsedFiles.flatMap((file) => file.batch.monthlyPayments),
    categories: parsedFiles.flatMap((file) => file.batch.categories),
    historicalExpenses: parsedFiles.flatMap((file) => file.batch.historicalExpenses),
  }
  if (issues.length) throw new ImportValidationError(issues)

  return commitImportBatch(batch)
}

async function commitImportBatch(batch: ImportBatch): Promise<ImportBatch> {
  const current = await loadBudgetData()
  const duplicates = findDuplicateIssues(batch, current)
  if (duplicates.length) throw new ImportValidationError(duplicates)
  if (useSupabase && supabase) {
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (!userId) throw new Error('Your session has expired. Sign in again.')
    const owned = <T extends object>(records: readonly T[]) => records.map((record) => ({ ...record, user_id: userId }))
    const writes = [
      batch.expenses.length ? supabase.from('expenses').insert(owned(batch.expenses)) : Promise.resolve({ error: null }),
      batch.monthlyPayments.length ? supabase.from('monthly_payments').insert(owned(batch.monthlyPayments)) : Promise.resolve({ error: null }),
      batch.categories.length ? supabase.from('categories').insert(owned(batch.categories)) : Promise.resolve({ error: null }),
      batch.historicalExpenses.length ? supabase.from('historical_expenses').insert(owned(batch.historicalExpenses)) : Promise.resolve({ error: null }),
    ]
    const results = await Promise.all(writes)
    const error = results.find((result) => result.error)?.error
    if (error) throw error
    const meta = await supabase.from('app_meta').upsert({ user_id: userId, initialized: true })
    if (meta.error) throw meta.error
    return batch
  }

  const database = await openBudgetDatabase()
  const transaction = database.transaction(['expenses', 'monthlyPayments', 'categories', 'historicalExpenses', 'meta'], 'readwrite')
  const writes: Promise<unknown>[] = []
  for (const record of batch.expenses) writes.push(transaction.objectStore('expenses').add(record))
  for (const record of batch.monthlyPayments) writes.push(transaction.objectStore('monthlyPayments').add(record))
  for (const record of batch.categories) writes.push(transaction.objectStore('categories').add(record))
  for (const record of batch.historicalExpenses) writes.push(transaction.objectStore('historicalExpenses').add(record))
  writes.push(transaction.objectStore('meta').put(true, 'initialized'))

  try {
    await Promise.all([...writes, transaction.done])
  } catch {
    database.close()
    throw new Error('Import or restore could not be saved because a record already exists or local storage is unavailable. No existing records were overwritten.')
  }
  database.close()
  return batch
}

export function exportBackupJson(data: BudgetData): string {
  return JSON.stringify({
    format: 'MyBudget backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      expenses: data.expenses,
      monthlyPayments: data.monthlyPayments,
      categories: data.categories,
      historicalExpenses: data.historicalExpenses,
    },
  }, null, 2)
}

export function parseBackupText(text: string, fileName = 'backup.json'): ImportBatch {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new ImportValidationError([{ fileName, message: 'File is not valid JSON.' }])
  }

  if (!isObject(parsed) || parsed.format !== 'MyBudget backup' || parsed.version !== 1 || !isObject(parsed.data)) {
    throw new ImportValidationError([{ fileName, message: 'Backup format or version is not supported.' }])
  }

  const { data } = parsed
  const issues: Array<{ fileName: string; row?: number; message: string }> = []
  const arrays = ['expenses', 'monthlyPayments', 'categories', 'historicalExpenses'] as const
  for (const key of arrays) {
    if (!Array.isArray(data[key])) issues.push({ fileName, message: `Backup section "${key}" must be an array.` })
  }
  if (issues.length) throw new ImportValidationError(issues)

  const batch: ImportBatch = {
    expenses: data.expenses as ExpenseRecord[],
    monthlyPayments: data.monthlyPayments as MonthlyPaymentRecord[],
    categories: data.categories as CategoryRecord[],
    historicalExpenses: data.historicalExpenses as HistoricalExpenseRecord[],
  }
  const recordChecks: Array<[keyof ImportBatch, (value: unknown) => boolean]> = [
    ['expenses', isExpenseRecord],
    ['monthlyPayments', isMonthlyPaymentRecord],
    ['categories', isCategoryRecord],
    ['historicalExpenses', isHistoricalExpenseRecord],
  ]
  for (const [section, isValidRecord] of recordChecks) {
    batch[section].forEach((record, index) => {
      if (!isValidRecord(record)) issues.push({ fileName, row: index + 1, message: `Invalid record in "${section}".` })
    })
  }
  issues.push(...findDuplicateIssues(batch, emptyBudgetData(), fileName))
  if (issues.length) throw new ImportValidationError(issues)
  return batch
}

export async function restoreBackupFile(file: File): Promise<ImportBatch> {
  return commitImportBatch(parseBackupText(await file.text(), file.name))
}

export async function downloadBackupJson() {
  const data = await loadBudgetData()
  const blob = new Blob([exportBackupJson(data)], { type: 'application/json;charset=utf-8' })
  triggerDownload(blob, `mybudget-backup-${new Date().toISOString().slice(0, 10)}.json`)
}

export async function saveExpense(record: ExpenseRecord, mode: 'create' | 'update') {
  if (useSupabase && supabase) {
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (!userId) throw new Error('Your session has expired. Sign in again.')
    if (mode === 'update') {
      const existing = await supabase.from('expenses').select('expenseId').eq('expenseId', record.expenseId).maybeSingle()
      if (existing.error) throw existing.error
      if (!existing.data) throw new Error('This expense no longer exists. Reload the page and try again.')
    }
    const result = mode === 'create'
      ? await supabase.from('expenses').insert({ ...record, user_id: userId })
      : await supabase.from('expenses').update(record).eq('expenseId', record.expenseId)
    if (result.error) throw result.error
    await supabase.from('app_meta').upsert({ user_id: userId, initialized: true })
    return
  }
  const database = await openBudgetDatabase()
  const transaction = database.transaction(['expenses', 'meta'], 'readwrite')
  try {
    const store = transaction.objectStore('expenses')
    if (mode === 'update' && !(await store.get(record.expenseId))) {
      await transaction.done
      throw new Error('This expense no longer exists. Reload the page and try again.')
    }
    const write = mode === 'create' ? store.add(record) : store.put(record)
    await Promise.all([write, transaction.objectStore('meta').put(true, 'initialized'), transaction.done])
  } finally {
    database.close()
  }
}

export async function deleteExpense(expenseId: string) {
  if (useSupabase && supabase) {
    const result = await supabase.from('expenses').delete().eq('expenseId', expenseId)
    if (result.error) throw result.error
    return
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction('expenses', 'readwrite')
    await transaction.objectStore('expenses').delete(expenseId)
    await transaction.done
  } finally {
    database.close()
  }
}

export async function saveMonthlyPayment(record: MonthlyPaymentRecord, mode: 'create' | 'update') {
  if (useSupabase && supabase) {
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (!userId) throw new Error('Your session has expired. Sign in again.')
    if (mode === 'update') {
      const existing = await supabase.from('monthly_payments').select('paymentId').eq('paymentId', record.paymentId).maybeSingle()
      if (existing.error) throw existing.error
      if (!existing.data) throw new Error('This recurring payment no longer exists. Reload the page and try again.')
    }
    const result = mode === 'create'
      ? await supabase.from('monthly_payments').insert({ ...record, user_id: userId })
      : await supabase.from('monthly_payments').update(record).eq('paymentId', record.paymentId)
    if (result.error) throw result.error
    await supabase.from('app_meta').upsert({ user_id: userId, initialized: true })
    return
  }
  const database = await openBudgetDatabase()
  const transaction = database.transaction(['monthlyPayments', 'meta'], 'readwrite')
  try {
    const store = transaction.objectStore('monthlyPayments')
    if (mode === 'update' && !(await store.get(record.paymentId))) {
      await transaction.done
      throw new Error('This recurring payment no longer exists. Reload the page and try again.')
    }
    const write = mode === 'create' ? store.add(record) : store.put(record)
    await Promise.all([write, transaction.objectStore('meta').put(true, 'initialized'), transaction.done])
  } finally {
    database.close()
  }
}

export async function deleteMonthlyPayment(paymentId: string) {
  if (useSupabase && supabase) {
    const result = await supabase.from('monthly_payments').delete().eq('paymentId', paymentId)
    if (result.error) throw result.error
    return
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction('monthlyPayments', 'readwrite')
    await transaction.objectStore('monthlyPayments').delete(paymentId)
    await transaction.done
  } finally {
    database.close()
  }
}

export async function loadRewardPurchases(): Promise<RewardPurchaseRecord[]> {
  if (useSupabase && supabase) {
    const result = await supabase.from('reward_purchases').select('*').order('date', { ascending: false })
    if (result.error) throw result.error
    return (result.data ?? []) as RewardPurchaseRecord[]
  }
  const database = await openBudgetDatabase()
  try {
    return await database.getAll('rewardPurchases')
  } finally {
    database.close()
  }
}

export async function saveRewardPurchase(record: RewardPurchaseRecord) {
  if (useSupabase && supabase) {
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (!userId) throw new Error('Your session has expired. Sign in again.')
    const result = await supabase.from('reward_purchases').upsert({ ...record, user_id: userId })
    if (result.error) throw result.error
    return
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction('rewardPurchases', 'readwrite')
    await transaction.objectStore('rewardPurchases').put(record)
    await transaction.done
  } finally {
    database.close()
  }
}

export async function deleteRewardPurchase(purchaseId: string) {
  if (useSupabase && supabase) {
    const result = await supabase.from('reward_purchases').delete().eq('purchaseId', purchaseId)
    if (result.error) throw result.error
    return
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction('rewardPurchases', 'readwrite')
    await transaction.objectStore('rewardPurchases').delete(purchaseId)
    await transaction.done
  } finally {
    database.close()
  }
}

export async function loadMonthlyPaymentChecks(monthKey: string): Promise<MonthlyPaymentCheck[]> {
  if (useSupabase && supabase) {
    const result = await supabase.from('monthly_payment_checks').select('*').eq('monthKey', monthKey)
    if (result.error) throw result.error
    return (result.data ?? []) as MonthlyPaymentCheck[]
  }
  const database = await openBudgetDatabase()
  try {
    const records = await database.getAll('monthlyPaymentChecks')
    return records.filter((record) => record.monthKey === monthKey)
  } finally {
    database.close()
  }
}

export async function setMonthlyPaymentCheck(monthKey: string, paymentId: string, paid: boolean) {
  if (useSupabase && supabase) {
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (!userId) throw new Error('Your session has expired. Sign in again.')
    const key = `${monthKey}:${paymentId}`
    const result = await supabase.from('monthly_payment_checks').upsert({ key, monthKey, paymentId, paid, user_id: userId })
    if (result.error) throw result.error
    return
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction('monthlyPaymentChecks', 'readwrite')
    await transaction.objectStore('monthlyPaymentChecks').put({
      key: `${monthKey}:${paymentId}`,
      monthKey,
      paymentId,
      paid,
    })
    await transaction.done
  } finally {
    database.close()
  }
}

export async function downloadCsv(kind: CsvKind) {
  const data = await loadBudgetData()
  const content = serializeCsv(kind, data)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  triggerDownload(blob, `${kind === 'monthlyPayments' ? 'monthly_payments' : 'historical_expenses'}.csv`)
}

export async function clearLocalData() {
  if (useSupabase && supabase) {
    const tables = ['expenses', 'monthly_payments', 'categories', 'historical_expenses', 'reward_purchases', 'monthly_payment_checks'] as const
    for (const table of tables) {
      const result = await supabase.from(table).delete().neq('user_id', '00000000-0000-0000-0000-000000000000')
      if (result.error) throw result.error
    }
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (userId) {
      await supabase.from('app_meta').upsert({ user_id: userId, initialized: true })
    }
    return
  }
  const database = await openBudgetDatabase()
  try {
    const transaction = database.transaction(
      ['expenses', 'monthlyPayments', 'categories', 'historicalExpenses', 'rewardPurchases', 'monthlyPaymentChecks', 'meta'],
      'readwrite',
    )
    await Promise.all([
      transaction.objectStore('expenses').clear(),
      transaction.objectStore('monthlyPayments').clear(),
      transaction.objectStore('categories').clear(),
      transaction.objectStore('historicalExpenses').clear(),
      transaction.objectStore('rewardPurchases').clear(),
      transaction.objectStore('monthlyPaymentChecks').clear(),
      transaction.objectStore('meta').put(true, 'initialized'),
      transaction.done,
    ])
  } finally {
    database.close()
  }
}

export function emptyDataForUi(): BudgetData {
  return emptyBudgetData()
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRequiredString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isValidBackupDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
}

function isPositiveCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isExpenseRecord(value: unknown): value is ExpenseRecord {
  return isObject(value)
    && isRequiredString(value.expenseId)
    && isValidBackupDate(value.date)
    && isRequiredString(value.description)
    && isRequiredString(value.category)
    && isPositiveCents(value.amountCents)
    && isRequiredString(value.paymentMethod)
    && typeof value.notes === 'string'
    && (value.paymentId === null || isRequiredString(value.paymentId))
}

function isHistoricalExpenseRecord(value: unknown): value is HistoricalExpenseRecord {
  return isObject(value)
    && isRequiredString(value.recordId)
    && isValidBackupDate(value.date)
    && isRequiredString(value.description)
    && isRequiredString(value.category)
    && isPositiveCents(value.amountCents)
    && isRequiredString(value.paymentMethod)
    && (value.paymentId === null || isRequiredString(value.paymentId))
    && typeof value.notes === 'string'
}

function isMonthlyPaymentRecord(value: unknown): value is MonthlyPaymentRecord {
  return isObject(value)
    && isRequiredString(value.paymentId)
    && isRequiredString(value.description)
    && isRequiredString(value.category)
    && isPositiveCents(value.expectedAmountCents)
    && typeof value.dueDay === 'number'
    && Number.isInteger(value.dueDay)
    && (value.dueDay === 1 || value.dueDay === 20)
    && (value.status === 'Paid' || value.status === 'Partially paid' || value.status === 'Outstanding')
    && typeof value.active === 'boolean'
    && typeof value.notes === 'string'
    && (value.iconKey === undefined || typeof value.iconKey === 'string')
    && (value.iconDataUrl === undefined || (typeof value.iconDataUrl === 'string' && value.iconDataUrl.startsWith('data:image/')))
}

function isCategoryRecord(value: unknown): value is CategoryRecord {
  return isObject(value)
    && isRequiredString(value.categoryId)
    && isRequiredString(value.categoryName)
    && typeof value.description === 'string'
    && typeof value.active === 'boolean'
}