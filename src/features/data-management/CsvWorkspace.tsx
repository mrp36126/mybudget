import { useState, type FormEvent } from 'react'
import { Download, FileUp, LoaderCircle, RotateCcw, Trash2, X } from 'lucide-react'
import type { CsvIssue } from '../../domain/models'
import { clearLocalData, ImportValidationError, downloadBackupJson, downloadCsv, importCsvFiles, restoreBackupFile } from '../../lib/storage'
import type { CsvKind } from '../../lib/csv'
import './CsvWorkspace.css'

type ExportKind = CsvKind | 'backup'

const exportOptions: Array<{ value: ExportKind; label: string }> = [
  { value: 'monthlyPayments', label: 'Monthly payments' },
  { value: 'historicalExpenses', label: 'Historical expenses' },
  { value: 'backup', label: 'Full backup (JSON)' },
]

export function CsvWorkspace({ onImported }: { onImported: () => Promise<void> }) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [exportKind, setExportKind] = useState<ExportKind>('monthlyPayments')
  const [issues, setIssues] = useState<CsvIssue[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false)
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [restoreIssues, setRestoreIssues] = useState<CsvIssue[]>([])
  const [restoreMessage, setRestoreMessage] = useState('')

  function closeDialog() {
    setDialogOpen(false)
    setFiles([])
    setIssues([])
    setMessage('')
  }

  async function handleImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!files.length) return
    setBusy(true)
    setIssues([])
    setMessage('')
    try {
      const imported = await importCsvFiles(files)
      await onImported()
      const count = Object.values(imported).reduce((total, records) => total + records.length, 0)
      setMessage(`${count} record${count === 1 ? '' : 's'} imported. Existing records were preserved.`)
      setFiles([])
    } catch (error) {
      if (error instanceof ImportValidationError) setIssues(error.issues)
      else setIssues([{ fileName: 'Import', message: error instanceof Error ? error.message : 'The CSV import could not be completed.' }])
    } finally {
      setBusy(false)
    }
  }

  async function handleExport() {
    try {
      if (exportKind === 'backup') {
        await downloadBackupJson()
        setMessage('Full JSON backup downloaded.')
        return
      }
      await downloadCsv(exportKind)
      setMessage(`${exportOptions.find((option) => option.value === exportKind)?.label} CSV downloaded.`)
    } catch {
      setMessage('The CSV could not be downloaded. Check browser download permissions and try again.')
    }
  }

  function closeRestoreDialog() {
    setRestoreDialogOpen(false)
    setBackupFile(null)
    setRestoreIssues([])
    setRestoreMessage('')
  }

  async function handleClear() {
    if (!window.confirm('Clear all app activity, payment status, expenses, and imported records? This cannot be undone.')) return
    setBusy(true)
    setMessage('')
    try {
      await clearLocalData()
      await onImported()
      setMessage('All app activity was cleared. You can now import the latest CSV files.')
    } catch {
      setMessage('The local data could not be cleared.')
    } finally {
      setBusy(false)
    }
  }

  async function handleRestore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!backupFile) return
    setBusy(true)
    setRestoreIssues([])
    setRestoreMessage('')
    try {
      const restored = await restoreBackupFile(backupFile)
      await onImported()
      const count = Object.values(restored).reduce((total, records) => total + records.length, 0)
      setRestoreMessage(`${count} record${count === 1 ? '' : 's'} restored. Existing records were preserved.`)
      setBackupFile(null)
    } catch (error) {
      if (error instanceof ImportValidationError) setRestoreIssues(error.issues)
      else setRestoreIssues([{ fileName: backupFile.name, message: error instanceof Error ? error.message : 'The backup could not be restored.' }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="csv-workspace">
        <button className="csv-import-button" type="button" onClick={() => setDialogOpen(true)}>
          <FileUp size={15} /> Import CSV
        </button>
        <label className="sr-only" htmlFor="csv-export-kind">Choose CSV to export</label>
        <select id="csv-export-kind" value={exportKind} onChange={(event) => setExportKind(event.target.value as ExportKind)}>
          {exportOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <button className="csv-export-button" type="button" onClick={handleExport} title="Download selected CSV">
          <Download size={15} /><span>Export</span>
        </button>
        <button className="csv-export-button csv-restore-trigger" type="button" onClick={() => setRestoreDialogOpen(true)} title="Restore a JSON backup">
          <RotateCcw size={15} /><span>Restore</span>
        </button>
        <button className="csv-export-button" type="button" onClick={() => void handleClear()} disabled={busy} title="Clear all local app activity">
          <Trash2 size={15} /><span>Clear all</span>
        </button>
      </div>
      {message && !dialogOpen && <span className="csv-status" role="status">{message}</span>}

      {dialogOpen && <div className="csv-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) closeDialog() }}>
        <section className="csv-modal" role="dialog" aria-modal="true" aria-labelledby="csv-dialog-title">
          <div className="csv-modal-heading">
            <div><p className="csv-modal-eyebrow">LOCAL DATA</p><h2 id="csv-dialog-title">Import CSV files</h2></div>
            <button className="csv-close-button" type="button" aria-label="Close import dialog" onClick={closeDialog} disabled={busy}><X size={19} /></button>
          </div>
          <p className="csv-modal-copy">Choose one or more MyBudget CSV files. Each file is checked before any records are saved.</p>
          <form onSubmit={handleImport}>
            <label className="csv-file-drop">
              <FileUp size={22} />
              <strong>Select CSV files</strong>
              <span>{files.length ? files.map((file) => file.name).join(', ') : 'Monthly payments or historical expenses'}</span>
              <input type="file" accept=".csv,text/csv" multiple onChange={(event) => { setFiles(Array.from(event.target.files ?? [])); setIssues([]); setMessage('') }} />
            </label>
            <p className="csv-safety-note">Imports with missing columns, invalid values, or duplicate records are rejected as a whole. Nothing is silently overwritten.</p>
            {message && <p className="csv-success" role="status">{message}</p>}
            {issues.length > 0 && <div className="csv-errors" role="alert" aria-live="assertive">
              <strong>Nothing was imported. Review these issues:</strong>
              <ul>{issues.map((issue, index) => <li key={`${issue.fileName}-${issue.row ?? 0}-${index}`}><span>{issue.fileName}{issue.row ? `, row ${issue.row}` : ''}:</span> {issue.message}</li>)}</ul>
            </div>}
            <div className="csv-modal-actions">
              <button className="csv-cancel-button" type="button" onClick={closeDialog} disabled={busy}>Cancel</button>
              <button className="csv-submit-button" type="submit" disabled={!files.length || busy}>
                {busy ? <LoaderCircle className="csv-spinner" size={16} /> : <FileUp size={16} />}
                {busy ? 'Checking files…' : 'Validate and import'}
              </button>
            </div>
          </form>
        </section>
      </div>}

      {restoreDialogOpen && <div className="csv-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) closeRestoreDialog() }}>
        <section className="csv-modal" role="dialog" aria-modal="true" aria-labelledby="restore-dialog-title">
          <div className="csv-modal-heading"><div><p className="csv-modal-eyebrow">LOCAL DATA</p><h2 id="restore-dialog-title">Restore a backup</h2></div><button className="csv-close-button" type="button" aria-label="Close restore dialog" disabled={busy} onClick={closeRestoreDialog}><X size={19} /></button></div>
          <p className="csv-modal-copy">Choose a MyBudget JSON backup created by this app. Restore adds records to this device; it never replaces existing entries.</p>
          <form onSubmit={handleRestore}>
            <label className="csv-file-drop"><RotateCcw size={22} /><strong>Select a backup file</strong><span>{backupFile?.name ?? 'Versioned MyBudget backup (.json)'}</span><input type="file" accept=".json,application/json" onChange={(event) => { setBackupFile(event.target.files?.[0] ?? null); setRestoreIssues([]); setRestoreMessage('') }} /></label>
            <p className="csv-safety-note">If any backup record is invalid or duplicates existing data, the entire restore is rejected.</p>
            {restoreMessage && <p className="csv-success" role="status">{restoreMessage}</p>}
            {restoreIssues.length > 0 && <div className="csv-errors" role="alert" aria-live="assertive"><strong>Nothing was restored. Review these issues:</strong><ul>{restoreIssues.map((issue, index) => <li key={`${issue.fileName}-${issue.row ?? 0}-${index}`}><span>{issue.fileName}{issue.row ? `, row ${issue.row}` : ''}:</span> {issue.message}</li>)}</ul></div>}
            <div className="csv-modal-actions"><button className="csv-cancel-button" type="button" onClick={closeRestoreDialog} disabled={busy}>Cancel</button><button className="csv-submit-button" type="submit" disabled={!backupFile || busy}>{busy ? <LoaderCircle className="csv-spinner" size={16} /> : <RotateCcw size={16} />}{busy ? 'Validating backup…' : 'Validate and restore'}</button></div>
          </form>
        </section>
      </div>}
    </>
  )
}