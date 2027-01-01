import { useEffect, useState, type ReactNode } from 'react'
import { addMonths, format, parseISO, startOfMonth } from 'date-fns'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CreditCard,
  FileChartColumnIncreasing,
  Gift,
  House,
  LayoutDashboard,
  Menu,
  MoreHorizontal,
  PiggyBank,
  ShieldCheck,
  ShoppingBasket,
  WalletCards,
  X,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  demoAnnualTotals,
  demoCategories,
  demoExpenses,
  demoPayments,
} from './features/dashboard/demoData'
import { CsvWorkspace } from './features/data-management/CsvWorkspace'
import { MonthlyChecklist } from './features/payments/MonthlyChecklist'
import { ReportCenter } from './features/reports/ReportCenter'
import { Rewards } from './features/rewards/Rewards'
import type { BudgetData, ExpenseRecord, MonthlyPaymentRecord } from './domain/models'
import { emptyBudgetData } from './domain/models'
import { loadBudgetData } from './lib/storage'
import { isExpenseInPaymentCycle } from './lib/paymentCycle'
import { Savings } from './features/savings/Savings'
import { MoneyOwed } from './features/debts/MoneyOwed'
import { MoneyHeldByMe } from './features/held-money/MoneyHeldByMe'
import './Dashboard.css'

const amountFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const money = (cents: number) => `R ${amountFormat.format(cents / 100)}`
const sum = (items: readonly { amountCents: number }[]) =>
  items.reduce((total, item) => total + item.amountCents, 0)

function Dashboard() {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [menuOpen, setMenuOpen] = useState(false)
  const [activeView, setActiveView] = useState<'dashboard' | 'checklist' | 'savings' | 'owed' | 'held' | 'rewards' | 'reports'>('dashboard')
  const [budgetData, setBudgetData] = useState<BudgetData>(emptyBudgetData)
  const [storageReady, setStorageReady] = useState(false)

  useEffect(() => {
    void loadBudgetData().then((data) => {
      setBudgetData(data)
      setStorageReady(true)
    }).catch(() => setStorageReady(true))
  }, [])

  async function reloadData() {
    setBudgetData(await loadBudgetData())
  }

  const usingDemo = storageReady && !budgetData.initialized
  const sourceExpenses = usingDemo ? [...demoExpenses] : storageReady ? [
    ...budgetData.expenses,
    ...budgetData.historicalExpenses.map((item) => ({ ...item, expenseId: item.recordId })),
  ] : []
  const sourcePayments = usingDemo ? demoPayments : budgetData.monthlyPayments
  const categoryColors = ['#168b73', '#6f9c5e', '#6883a0', '#d49b50', '#b7797d', '#9584ab']
  const sourceCategories = usingDemo
    ? demoCategories
    : [...new Set([
      ...budgetData.categories.filter((item) => item.active).map((item) => item.categoryName),
      ...sourceExpenses.map((item) => item.category),
    ])].map((name, index) => ({ name, color: categoryColors[index % categoryColors.length] }))
  const expensesForPaymentHistory: ExpenseRecord[] = sourceExpenses.map((item) => ({
    ...item,
    notes: 'notes' in item ? item.notes : '',
  }))
  const paymentsForManagement: MonthlyPaymentRecord[] = usingDemo
    ? demoPayments.map((item) => ({
      ...item,
      category: item.paymentId === 'demo-bond' ? 'Housing' : item.paymentId === 'demo-car' ? 'Transport' : item.paymentId === 'demo-medical' ? 'Health' : 'Utilities',
      status: 'Outstanding',
      notes: '',
    }))
    : budgetData.monthlyPayments
  const monthKey = format(month, 'yyyy-MM')
  const monthExpenses = sourceExpenses.filter((item) => isExpenseInPaymentCycle(item.date, month))
  const previousExpenses = sourceExpenses.filter((item) => isExpenseInPaymentCycle(item.date, addMonths(month, -1)))
  const yearAgoExpenses = sourceExpenses.filter((item) => isExpenseInPaymentCycle(item.date, addMonths(month, -12)))
  const total = sum(monthExpenses)
  const previousTotal = sum(previousExpenses)
  const yearAgoTotal = sum(yearAgoExpenses)

  const payments = sourcePayments.filter((item) => item.active).map((payment) => {
    const paidCents = monthExpenses
      .filter((expense) => expense.paymentId === payment.paymentId)
      .reduce((value, expense) => value + expense.amountCents, 0)
    return {
      ...payment,
      paidCents,
      outstandingCents: Math.max(payment.expectedAmountCents - paidCents, 0),
    }
  })
  const paidRecurring = payments.reduce((value, item) => value + item.paidCents, 0)
  const outstanding = payments.reduce((value, item) => value + item.outstandingCents, 0)
  const recurring = payments.reduce((value, item) => value + item.expectedAmountCents, 0)
  const reminders = payments.filter((item) => item.outstandingCents > 0)
  const categories = sourceCategories
    .map((category) => ({
      ...category,
      amountCents: monthExpenses
        .filter((expense) => expense.category === category.name)
        .reduce((value, expense) => value + expense.amountCents, 0),
    }))
    .filter((category) => category.amountCents > 0)
    .sort((left, right) => right.amountCents - left.amountCents)

  const trend = Array.from({ length: 6 }, (_, index) => {
    const entryMonth = addMonths(month, index - 5)
    return {
      month: format(entryMonth, 'MMM'),
      amountCents: sum(sourceExpenses.filter((item) => isExpenseInPaymentCycle(item.date, entryMonth))),
    }
  })

  const recent = [...monthExpenses]
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, 5)
  const largest = [...monthExpenses]
    .sort((left, right) => right.amountCents - left.amountCents)
    .slice(0, 2)
  const monthChange = getChange(total, previousTotal)
  const annualTotals = usingDemo ? demoAnnualTotals : [...sourceExpenses.reduce((totals, expense) => {
    const year = expense.date.slice(0, 4)
    totals.set(year, (totals.get(year) ?? 0) + expense.amountCents)
    return totals
  }, new Map<string, number>())].sort(([left], [right]) => left.localeCompare(right)).map(([year, amountCents]) => ({ year, amountCents }))

  function moveMonth(amount: number) {
    setMonth((current) => startOfMonth(addMonths(current, amount)))
  }

  function updateMonth(value: string) {
    if (value) setMonth(startOfMonth(parseISO(`${value}-01`)))
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar${menuOpen ? ' sidebar-open' : ''}`}>
        <div className="brand-row">
          <span className="brand-mark"><WalletCards size={20} /></span>
          <strong className="brand-name">MyBudget</strong>
          <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>
            <X size={19} />
          </button>
        </div>
        <div className="workspace-switcher">
          <span className="workspace-avatar">M</span>
          <span className="workspace-copy"><strong>My household</strong><small>Personal workspace</small></span>
          <ChevronDown size={16} />
        </div>
        <nav className="primary-nav" aria-label="Main navigation">
          <p className="nav-caption">WORKSPACE</p>
          <button className={`nav-item${activeView === 'dashboard' ? ' nav-item-active' : ''}`} aria-current={activeView === 'dashboard' ? 'page' : undefined} onClick={() => { setActiveView('dashboard'); setMenuOpen(false) }}><LayoutDashboard size={18} /><span>Dashboard</span></button>
          <button className={`nav-item${activeView === 'checklist' ? ' nav-item-active' : ''}`} aria-current={activeView === 'checklist' ? 'page' : undefined} onClick={() => { setActiveView('checklist'); setMenuOpen(false) }}><Bell size={18} /><span>To pay this month</span></button>
          <button className={`nav-item${activeView === 'savings' ? ' nav-item-active' : ''}`} aria-current={activeView === 'savings' ? 'page' : undefined} onClick={() => { setActiveView('savings'); setMenuOpen(false) }}><PiggyBank size={18} /><span>Savings</span></button>
          <button className={`nav-item${activeView === 'owed' ? ' nav-item-active' : ''}`} aria-current={activeView === 'owed' ? 'page' : undefined} onClick={() => { setActiveView('owed'); setMenuOpen(false) }}><CreditCard size={18} /><span>Money owed to me</span></button>
          <button className={`nav-item${activeView === 'held' ? ' nav-item-active' : ''}`} aria-current={activeView === 'held' ? 'page' : undefined} onClick={() => { setActiveView('held'); setMenuOpen(false) }}><WalletCards size={18} /><span>Money held by me</span></button>
          <button className={`nav-item${activeView === 'rewards' ? ' nav-item-active' : ''}`} aria-current={activeView === 'rewards' ? 'page' : undefined} onClick={() => { setActiveView('rewards'); setMenuOpen(false) }}><Gift size={18} /><span>Rewards</span></button>
          <button className={`nav-item${activeView === 'reports' ? ' nav-item-active' : ''}`} aria-current={activeView === 'reports' ? 'page' : undefined} onClick={() => { setActiveView('reports'); setMenuOpen(false) }}><FileChartColumnIncreasing size={18} /><span>History</span></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note"><ShieldCheck size={17} /><span>Private Supabase storage</span></div>
          <button className="nav-item" disabled><CircleHelp size={18} /><span>Help &amp; support</span></button>
          <div className="profile-row">
            <span className="profile-avatar">M</span>
            <span className="profile-copy"><strong>MyBudget</strong><small>Authenticated account</small></span>
            <MoreHorizontal size={19} />
          </div>
        </div>
      </aside>
      {menuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>Workspace</span><span>/</span><strong>{activeView === 'dashboard' ? 'Dashboard' : activeView === 'checklist' ? 'To pay this month' : activeView === 'savings' ? 'Savings' : activeView === 'owed' ? 'Money owed to me' : activeView === 'held' ? 'Money held by me' : activeView === 'rewards' ? 'Rewards' : 'History'}</strong></div>
          <div className="topbar-actions">
            <span className="offline-indicator"><i className="offline-dot" />Available offline</span>
            <button className="icon-button notification-button" aria-label="Payment reminders" title="Payment reminders">
              <Bell size={18} />{reminders.length > 0 && <i className="notification-dot" />}
            </button>
            <span className="topbar-avatar" aria-label="MyBudget profile">M</span>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <p className="eyebrow">YOUR MONEY, CLEARLY</p>
              <h1>{activeView === 'dashboard' ? 'Dashboard' : activeView === 'checklist' ? 'To pay this month' : activeView === 'savings' ? 'Savings' : activeView === 'owed' ? 'Money owed to me' : activeView === 'held' ? 'Money held by me' : activeView === 'rewards' ? 'Rewards' : 'History'}</h1>
              <p className="page-subtitle">{activeView === 'dashboard' ? 'A thoughtful view of your expenses and upcoming payments.' : activeView === 'checklist' ? 'Your 20th and following 1st grouped as one payment month.' : activeView === 'savings' ? 'Track shared goals and contributions towards them.' : activeView === 'owed' ? 'Capture balances, send invoices, and mark debts as paid.' : activeView === 'held' ? 'Track money you hold and the monthly payments made from it.' : activeView === 'rewards' ? 'Track grocery, fuel, and Clicks rewards for each 16th-to-15th period.' : 'Compare historical spending and export filtered reports.'}</p>
            </div>
            <div className="heading-actions">
              <CsvWorkspace onImported={reloadData} />
              <div className="month-control" aria-label="Choose dashboard month">
                <button className="icon-button month-arrow" aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={19} /></button>
                <label className="month-input-wrap">
                  <CalendarDays size={17} /><span className="sr-only">Selected month</span>
                  <input type="month" value={monthKey} onChange={(event) => updateMonth(event.target.value)} />
                </label>
                <button className="icon-button month-arrow" aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={19} /></button>
              </div>
            </div>
          </section>

          <div className={`demo-notice${usingDemo ? '' : ' local-data-notice'}`} role="note">
            <strong className="demo-indicator">{usingDemo ? 'DEMO DATA' : 'LOCAL DATA'}</strong>
            <p>{usingDemo ? 'Illustrative figures only. These examples are not saved or exported as financial records.' : 'Imported records are stored on this device. Export updated CSV files to keep your repository current.'}</p>
            <span>{storageReady ? format(month, 'MMMM yyyy') : 'Loading local records'}</span>
          </div>

          {activeView === 'dashboard' ? <>
          <section className="summary-grid" aria-label={`${format(month, 'MMMM yyyy')} expense summary`}>
            <Summary label="Total expenses" value={money(total)} detail={monthExpenses.length ? 'Recorded transactions' : 'No records for this month'} tone="green" icon={<WalletCards size={18} />} />
            <Summary label="Recurring monthly" value={money(recurring)} detail={`${payments.length} active payments`} tone="blue" icon={<CalendarDays size={18} />} />
            <Summary label="Outstanding" value={money(outstanding)} detail={`${reminders.length} payment${reminders.length === 1 ? '' : 's'} to review`} tone="orange" icon={<Bell size={18} />} />
            <Summary label="Paid this month" value={money(paidRecurring)} detail="Recurring payments recorded" tone="teal" icon={<ShieldCheck size={18} />} />
            <Summary label="Recorded expenses" value={String(monthExpenses.length)} detail="For selected month" tone="violet" icon={<FileChartColumnIncreasing size={18} />} />
          </section>

          <section className="chart-grid" aria-label="Spending charts">
            <article className="panel trend-panel">
              <PanelTitle title="Monthly spending" subtitle="Expense activity over the last six months" />
              <div className="trend-summary">
                <strong>{money(total)}</strong>
                {monthChange && <span className={`change-pill ${monthChange.up ? 'change-up' : 'change-down'}`}>
                  {monthChange.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {monthChange.value}% <small>vs last month</small>
                </span>}
              </div>
              <div className="chart-wrap trend-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trend} margin={{ top: 8, right: 4, left: -14, bottom: 0 }}>
                    <defs><linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#168b73" stopOpacity={0.2} /><stop offset="95%" stopColor="#168b73" stopOpacity={0.015} /></linearGradient></defs>
                    <CartesianGrid vertical={false} stroke="#e9edf0" strokeDasharray="3 5" />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8a969d', fontSize: 11 }} dy={10} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8a969d', fontSize: 11 }} tickFormatter={axisMoney} />
                    <Tooltip content={<ChartTooltip />} />
                    <Area type="monotone" dataKey="amountCents" name="Expenses" stroke="#168b73" strokeWidth={2.5} fill="url(#spendFill)" activeDot={{ r: 5, fill: '#168b73', stroke: '#fff', strokeWidth: 3 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-footnote"><span><i className="legend-dot legend-green" />Monthly expenses</span><span>Amounts in ZAR</span></div>
            </article>

            <article className="panel category-panel">
              <PanelTitle title="Spending by category" subtitle={`Where your money went in ${format(month, 'MMMM')}`} />
              {categories.length ? <>
                <div className="category-chart-area">
                  <div className="donut-wrap">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart><Pie data={categories} dataKey="amountCents" nameKey="name" innerRadius={60} outerRadius={84} paddingAngle={3} stroke="none">
                        {categories.map((item) => <Cell key={item.name} fill={item.color} />)}
                      </Pie><Tooltip content={<ChartTooltip />} /></PieChart>
                    </ResponsiveContainer>
                    <div className="donut-center"><strong>{categories.length}</strong><span>categories</span></div>
                  </div>
                  <div className="category-legend">{categories.slice(0, 5).map((item) => <div className="category-legend-row" key={item.name}><span><i className="legend-dot" style={{ backgroundColor: item.color }} />{item.name}</span><strong>{money(item.amountCents)}</strong></div>)}</div>
                </div>
                <div className="category-total"><span>Total across categories</span><strong>{money(total)}</strong></div>
              </> : <EmptyState month={format(month, 'MMMM yyyy')} />}
            </article>
          </section>

          <section className="lower-grid" aria-label="Historical comparisons and recent expenses">
            <article className="panel annual-panel">
              <PanelTitle title="Annual comparison" subtitle={usingDemo ? 'Illustrative expense totals by year' : 'Recorded totals for years with data'} />
              <div className="chart-wrap annual-chart"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={annualTotals} margin={{ top: 10, right: 6, left: -14, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#e9edf0" strokeDasharray="3 5" />
                  <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: '#8a969d', fontSize: 11 }} dy={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8a969d', fontSize: 11 }} tickFormatter={axisMoney} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="amountCents" name="Expenses" radius={[5, 5, 0, 0]} maxBarSize={38}>
                    {annualTotals.map((item) => <Cell key={item.year} fill={Number(item.year) === month.getFullYear() ? '#168b73' : '#badbd3'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer></div>
              <div className="comparison-pair">
                <Comparison label="vs previous month" amount={previousTotal} current={total} empty={!previousExpenses.length} />
                <Comparison label="vs same month last year" amount={yearAgoTotal} current={total} empty={!yearAgoExpenses.length} />
              </div>
              <p className="missing-note">A dash means no sample record was provided for that period.</p>
            </article>

            <article className="panel recent-panel">
              <div className="panel-heading"><div><h2>Recent expenses</h2><p>Latest activity for {format(month, 'MMMM')}</p></div><button className="text-action" disabled>View all <ArrowRight size={14} /></button></div>
              {recent.length ? <div className="expense-list">{recent.map((expense) => {
                const category = sourceCategories.find((item) => item.name === expense.category)
                return <div className="expense-row" key={expense.expenseId}>
                  <span className="expense-icon" style={{ color: category?.color, backgroundColor: `${category?.color}18` }}>{categoryIcon(expense.category)}</span>
                  <span className="expense-info"><strong>{expense.description}</strong><small>{format(parseISO(expense.date), 'dd/MM/yyyy')} · {expense.category}</small></span>
                  <strong className="expense-amount">{money(expense.amountCents)}</strong>
                </div>
              })}</div> : <div className="empty-list">No expenses recorded for {format(month, 'MMMM yyyy')}.</div>}
              {largest.length > 0 && <div className="largest-strip"><span className="largest-label">Largest</span>{largest.map((item) => <span className="largest-item" key={item.expenseId}><strong>{item.description}</strong><small>{money(item.amountCents)}</small></span>)}</div>}
            </article>
          </section>

          <section className="panel outstanding-panel" aria-labelledby="reminders-title">
            <div className="panel-heading outstanding-heading">
              <div><div className="heading-with-icon"><span className="alert-icon"><Bell size={16} /></span><h2 id="reminders-title">Payment reminders</h2></div><p>Recurring payments that still need attention this month</p></div>
              <span className="outstanding-total">{money(outstanding)} outstanding</span>
            </div>
            {reminders.length ? <div className="payment-alert-list">{reminders.map((item) => <div className="payment-alert" key={item.paymentId}>
              <span className="payment-alert-main"><strong>{item.description}</strong><small>{item.dueDay === 20 ? `Due 20/${format(month, 'MM/yyyy')}` : `Due 01/${format(addMonths(month, 1), 'MM/yyyy')}`}</small></span>
              <span className="payment-progress-wrap"><i><span style={{ width: `${Math.min(item.paidCents / item.expectedAmountCents * 100, 100)}%` }} /></i><small>{item.paidCents ? 'Partially paid' : 'Outstanding'}</small></span>
              <span className="payment-balance"><small>Remaining</small><strong>{money(item.outstandingCents)}</strong></span>
              <button className="icon-button" disabled aria-label={`More options for ${item.description}`}><MoreHorizontal size={18} /></button>
            </div>)}</div> : <p className="all-clear">All active recurring payments are covered for {format(month, 'MMMM yyyy')}.</p>}
          </section>
          <footer className="page-footer"><span><ShieldCheck size={14} />Your financial data stays on this device.</span><span>{usingDemo ? 'Demo dashboard' : 'Local data'} · South African Rand (ZAR)</span></footer>
          </> : activeView === 'checklist'
            ? <MonthlyChecklist payments={paymentsForManagement} expenses={expensesForPaymentHistory} selectedMonth={month} demoMode={usingDemo} onChanged={reloadData} />
            : activeView === 'savings'
              ? <Savings />
            : activeView === 'owed'
              ? <MoneyOwed />
            : activeView === 'held'
              ? <MoneyHeldByMe />
            : activeView === 'rewards'
              ? <Rewards selectedMonth={month} demoMode={usingDemo} />
              : <ReportCenter expenses={expensesForPaymentHistory} payments={paymentsForManagement} categories={sourceCategories.map((item) => item.name)} selectedMonth={month} />}
        </div>
      </main>
    </div>
  )
}

function Summary({ label, value, detail, tone, icon }: { label: string; value: string; detail: string; tone: string; icon: ReactNode }) {
  return <article className="summary-card"><div className="summary-card-top"><span>{label}</span><i className={`summary-icon summary-icon-${tone}`}>{icon}</i></div><strong className="summary-value">{value}</strong><small>{detail}</small></article>
}

function PanelTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><button className="icon-button panel-menu" aria-label={`${title} options`} title={`${title} options`}><MoreHorizontal size={19} /></button></div>
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value?: number }>; label?: string }) {
  if (!active || !payload?.length) return null
  return <div className="chart-tooltip">{label && <span>{label}</span>}<strong>{money(Number(payload[0].value ?? 0))}</strong></div>
}

function Comparison({ label, amount, current, empty }: { label: string; amount: number; current: number; empty: boolean }) {
  const result = getChange(current, amount)
  return <div className="comparison-item"><span>{label}</span>{empty ? <strong className="comparison-missing">No record</strong> : <div><strong>{money(amount)}</strong>{result && <small className={result.up ? 'change-up-text' : 'change-down-text'}>{result.up ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{result.value}%</small>}</div>}</div>
}

function EmptyState({ month }: { month: string }) {
  return <div className="chart-empty-state"><ShoppingBasket size={22} /><strong>No sample expenses</strong><span>No example records for {month}.</span></div>
}

function categoryIcon(category: string) {
  if (category === 'Housing') return <House size={17} />
  if (category === 'Transport') return <CarFront size={17} />
  if (category === 'Groceries') return <ShoppingBasket size={17} />
  return <CreditCard size={17} />
}

function getChange(current: number, previous: number) {
  if (previous <= 0) return null
  return { up: current > previous, value: Math.abs(Math.round((current - previous) / previous * 100)) }
}

function axisMoney(cents: number) {
  return cents ? `R ${Math.round(cents / 10_000) / 10}k` : 'R 0'
}

export default Dashboard