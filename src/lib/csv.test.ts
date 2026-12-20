import { describe, expect, it } from 'vitest'
import { emptyBudgetData, emptyImportBatch } from '../domain/models'
import { CSV_HEADERS, findDuplicateIssues, parseAmountCents, parseCsvText, serializeCsv } from './csv'

describe('CSV data validation', () => {
  it('converts positive decimal amounts to exact integer cents', () => {
    expect(parseAmountCents('12500.05')).toBe(1_250_005)
    expect(parseAmountCents('12')).toBe(1_200)
    expect(parseAmountCents('-4.25')).toBeNull()
    expect(parseAmountCents('4.256')).toBeNull()
  })

  it('parses a valid expense using the expected headers', () => {
    const csv = [CSV_HEADERS.expenses.join(','), 'exp-1,2026-12-17,Market,Groceries,45.90,Card,,'].join('\n')
    const result = parseCsvText(csv, 'expenses.csv')

    expect(result.issues).toEqual([])
    expect(result.batch.expenses[0]).toMatchObject({ expenseId: 'exp-1', amountCents: 4590, date: '2026-12-17' })
  })

  it('rejects invalid dates, negative amounts, and repeated IDs', () => {
    const header = CSV_HEADERS.expenses.join(',')
    const csv = [header, 'exp-1,2026-02-30,Market,Groceries,-12,Card,,', 'exp-1,2026-12-17,Market,Groceries,12,Card,,'].join('\n')
    const result = parseCsvText(csv, 'expenses.csv')

    expect(result.issues.map((issue) => issue.message)).toEqual(expect.arrayContaining([
      '"2026-02-30" is not a valid calendar date.',
      '"amount" must be a positive amount with no more than two decimal places.',
      'Duplicate ID "exp-1" within this file.',
    ]))
  })

  it('rejects unsupported column structures', () => {
    const result = parseCsvText('id,amount\n1,100', 'wrong.csv')
    expect(result.kind).toBeUndefined()
    expect(result.issues[0].message).toContain('CSV columns do not match a supported template')
  })

  it('rejects monthly payment due dates other than 1 or 20', () => {
    const csv = [
      CSV_HEADERS.monthlyPayments.join(','),
      '15,Rent,Housing,1000.00',
    ].join('\n')
    const result = parseCsvText(csv, 'monthly_payments.csv')

    expect(result.batch.monthlyPayments).toEqual([])
    expect(result.issues.map((issue) => issue.message)).toContain('"date" must be 1 or 20.')
  })

  it('parses simplified monthly payments as unpaid by default', () => {
    const csv = [
      CSV_HEADERS.monthlyPayments.join(','),
      '1,Bond,House,300.00',
      '20,Electricity,Utilities,220.00',
    ].join('\n')
    const result = parseCsvText(csv, 'monthly_payments.csv')

    expect(result.issues).toEqual([])
    expect(result.batch.monthlyPayments).toEqual([
      expect.objectContaining({ description: 'Bond', category: 'House', dueDay: 1, expectedAmountCents: 30000, status: 'Outstanding', active: true }),
      expect.objectContaining({ description: 'Electricity', category: 'Utilities', dueDay: 20, expectedAmountCents: 22000, status: 'Outstanding', active: true }),
    ])
  })

  it('detects existing IDs and duplicate transactions across expense files', () => {
    const existing = emptyBudgetData()
    existing.expenses.push({ expenseId: 'exp-1', date: '2026-12-17', description: 'Market', category: 'Groceries', amountCents: 4590, paymentMethod: 'Card', notes: '', paymentId: null })
    const incoming = emptyImportBatch()
    incoming.historicalExpenses.push({ recordId: 'hist-1', date: '2026-12-17', description: 'market', category: 'groceries', amountCents: 4590, paymentMethod: 'Card', paymentId: null, notes: '' })

    expect(findDuplicateIssues(incoming, existing)).toHaveLength(1)
    expect(findDuplicateIssues(incoming, existing)[0].message).toContain('same date, description')
  })

  it('exports stored records using the documented columns and exact decimal amounts', () => {
    const data = emptyBudgetData()
    data.expenses.push({ expenseId: 'exp-1', date: '2026-12-17', description: 'Market', category: 'Groceries', amountCents: 4590, paymentMethod: 'Card', notes: '', paymentId: null })
    const [header, row] = serializeCsv('expenses', data).split(/\r?\n/)

    expect(header).toBe(CSV_HEADERS.expenses.join(','))
    expect(row).toBe('exp-1,2026-12-17,Market,Groceries,45.90,Card,,')
  })
})