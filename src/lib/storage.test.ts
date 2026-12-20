import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { deleteDB } from 'idb'
import { CSV_HEADERS } from './csv'
import { clearLocalData, deleteExpense, deleteMonthlyPayment, deleteRewardPurchase, exportBackupJson, ImportValidationError, importCsvFiles, loadBudgetData, loadRewardPurchases, parseBackupText, restoreBackupFile, saveExpense, saveMonthlyPayment, saveRewardPurchase } from './storage'

const databaseName = 'mybudget-local'

function csvFile(headers: readonly string[], row: string, fileName: string) {
  return new File([[headers.join(','), row].join('\n')], fileName, { type: 'text/csv' })
}

describe('local CSV persistence', () => {
  beforeEach(async () => {
    await deleteDB(databaseName)
  })

  it('stores a simplified historical expense in IndexedDB without changing its amount', async () => {
    const file = csvFile(CSV_HEADERS.historicalExpenses, '2026-12-17,Market,Groceries,45.90', 'historical_expenses.csv')

    await importCsvFiles([file])
    const data = await loadBudgetData()

    expect(data.initialized).toBe(true)
    expect(data.historicalExpenses).toHaveLength(1)
    expect(data.historicalExpenses[0].amountCents).toBe(4590)
  })

  it('preserves existing records when an imported ID is duplicated', async () => {
    const first = csvFile(CSV_HEADERS.historicalExpenses, '2026-12-17,Market,Groceries,45.90', 'first_historical_expenses.csv')
    await importCsvFiles([first])
    const duplicate = csvFile(CSV_HEADERS.historicalExpenses, '2026-12-17,Market,Groceries,45.90', 'duplicate_historical_expenses.csv')

    await expect(importCsvFiles([duplicate])).rejects.toBeInstanceOf(ImportValidationError)
    const data = await loadBudgetData()
    expect(data.historicalExpenses).toHaveLength(1)
    expect(data.historicalExpenses[0].description).toBe('Market')
  })

  it('rejects a multi-file batch before writing any valid file when one file is invalid', async () => {
    const historical = csvFile(CSV_HEADERS.historicalExpenses, '2026-12-17,Market,Groceries,45.90', 'historical_expenses.csv')
    const invalid = new File(['category,active\nFood,true'], 'unsupported.csv', { type: 'text/csv' })

    await expect(importCsvFiles([historical, invalid])).rejects.toBeInstanceOf(ImportValidationError)
    const data = await loadBudgetData()
    expect(data.historicalExpenses).toHaveLength(0)
    expect(data.initialized).toBe(false)
  })

  it('creates, edits, and deletes an expense without rounding its amount', async () => {
    const expense = { expenseId: 'exp-1', date: '2026-12-17', description: 'Market', category: 'Groceries', amountCents: 4590, paymentMethod: 'Card', notes: '', paymentId: null }
    await saveExpense(expense, 'create')
    await saveExpense({ ...expense, description: 'Updated market', amountCents: 4500 }, 'update')

    expect((await loadBudgetData()).expenses[0]).toMatchObject({ description: 'Updated market', amountCents: 4500 })
    await deleteExpense(expense.expenseId)
    expect((await loadBudgetData()).expenses).toHaveLength(0)
  })

  it('creates, updates, and deletes a recurring payment', async () => {
    const payment = { paymentId: 'pay-1', description: 'Internet', category: 'Utilities', expectedAmountCents: 89900, dueDay: 1, status: 'Outstanding' as const, active: true, notes: '' }
    await saveMonthlyPayment(payment, 'create')
    await saveMonthlyPayment({ ...payment, expectedAmountCents: 99900 }, 'update')

    expect((await loadBudgetData()).monthlyPayments[0].expectedAmountCents).toBe(99900)
    await deleteMonthlyPayment(payment.paymentId)
    expect((await loadBudgetData()).monthlyPayments).toHaveLength(0)
  })

  it('restores a validated backup without overwriting existing records', async () => {
    const backupData = await loadBudgetData()
    backupData.expenses.push({ expenseId: 'backup-expense', date: '2026-12-17', description: 'Backup record', category: 'Housing', amountCents: 4590, paymentMethod: 'Card', notes: '', paymentId: null })
    const backup = exportBackupJson(backupData)
    expect(parseBackupText(backup).expenses[0].expenseId).toBe('backup-expense')

    await restoreBackupFile(new File([backup], 'mybudget-backup.json', { type: 'application/json' }))
    await expect(restoreBackupFile(new File([backup], 'duplicate-backup.json', { type: 'application/json' }))).rejects.toBeInstanceOf(ImportValidationError)
    const restored = await loadBudgetData()
    expect(restored.expenses).toHaveLength(1)
    expect(restored.expenses[0].description).toBe('Backup record')
  })

  it('saves and deletes a rewards purchase', async () => {
    await saveRewardPurchase({
      purchaseId: 'reward-1',
      date: '2026-12-20',
      category: 'Groceries',
      amountCents: 12550,
      notes: 'Checkers',
    })

    expect(await loadRewardPurchases()).toEqual([
      expect.objectContaining({ purchaseId: 'reward-1', amountCents: 12550 }),
    ])

    await deleteRewardPurchase('reward-1')
    expect(await loadRewardPurchases()).toEqual([])
  })

  it('clears all stored app activity', async () => {
    await saveMonthlyPayment({
      paymentId: 'pay-1',
      description: 'Internet',
      category: 'Utilities',
      expectedAmountCents: 89900,
      dueDay: 1,
      status: 'Outstanding',
      active: true,
      notes: '',
    }, 'create')

    await clearLocalData()

    const cleared = await loadBudgetData()
    expect(cleared.initialized).toBe(true)
    expect(cleared.expenses).toEqual([])
    expect(cleared.monthlyPayments).toEqual([])
    expect(cleared.categories).toEqual([])
    expect(cleared.historicalExpenses).toEqual([])
  })

  it('rejects a corrupt backup before saving any records', async () => {
    const corruptBackup = JSON.stringify({
      format: 'MyBudget backup',
      version: 1,
      data: {
        expenses: [{ expenseId: 'bad', date: '2026-12-17', description: 'Bad amount', category: 'Housing', amountCents: -1, paymentMethod: 'Card', notes: '', paymentId: null }],
        monthlyPayments: [],
        categories: [],
        historicalExpenses: [],
      },
    })

    await expect(restoreBackupFile(new File([corruptBackup], 'corrupt.json', { type: 'application/json' }))).rejects.toBeInstanceOf(ImportValidationError)
    expect((await loadBudgetData()).expenses).toHaveLength(0)
  })
})