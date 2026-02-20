'use client'

import React, { useState, useCallback, useRef, useEffect } from 'react'
import { callAIAgent, uploadFiles } from '@/lib/aiAgent'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  FiUploadCloud,
  FiFile,
  FiCheckCircle,
  FiAlertTriangle,
  FiXCircle,
  FiClock,
  FiDatabase,
  FiSettings,
  FiHome,
  FiList,
  FiEdit,
  FiSearch,
  FiRefreshCw,
  FiArrowRight,
  FiChevronRight,
} from 'react-icons/fi'
import { HiOutlineDocumentText } from 'react-icons/hi'
import { BsFileEarmarkPdf, BsImage } from 'react-icons/bs'

// ─── Agent IDs ───
const IMPORT_COORDINATOR_ID = '699853cb3c9685c27823bc96'
const OCR_CORRECTION_ID = '699853cb207b94508982e5db'

// ─── Agents Info ───
const AGENTS = [
  {
    id: IMPORT_COORDINATOR_ID,
    name: 'Import Coordinator Manager',
    description: 'Detects file type, routes to parser, aggregates results',
  },
  {
    id: OCR_CORRECTION_ID,
    name: 'OCR Correction Agent',
    description: 'Reviews and corrects low-confidence OCR records',
  },
  {
    id: '699853a4dad6f4a9e9c2e06b',
    name: 'Ledger Parser Agent',
    description: 'Parses ledger PDFs into transaction records',
  },
  {
    id: '699853a53c9685c27823bc90',
    name: 'Photo Sheet OCR Agent',
    description: 'Extracts data from handwritten Urdu balance sheets',
  },
]

// ─── Types ───
interface ImportSummary {
  total_processed: number
  inserted: number
  skipped_duplicate: number
  skipped_old: number
  errors: number
  low_confidence: number
}

interface ImportRecord {
  id: string
  name: string
  date: string
  amount: number
  type: string
  status: string
  confidence: number
  skip_reason: string
}

interface CorrectionSummary {
  total_reviewed: number
  corrected: number
  approved_as_is: number
  rejected: number
}

interface CorrectedRecord {
  shop_id: string
  shop_name: string
  shop_name_urdu: string
  city: string
  date: string
  balance: number
  confidence: number
  status: string
  original_values: {
    shop_name: string
    balance: number
    date: string
  }
}

interface LogEntry {
  id: string
  name: string
  status: string
  message: string
  timestamp: string
}

// ─── Sample Data ───
const SAMPLE_IMPORT_RESULT = {
  file_type: 'PDF',
  file_name: 'Lahore_Ledger_Jan2025.pdf',
  processing_status: 'completed',
  import_summary: {
    total_processed: 47,
    inserted: 38,
    skipped_duplicate: 4,
    skipped_old: 2,
    errors: 2,
    low_confidence: 1,
  },
  needs_review: true,
  review_items_count: 3,
  records: [
    { id: 'TXN-001', name: 'Karachi Traders', date: '2025-01-15', amount: 45000, type: 'due', status: 'inserted', confidence: 97, skip_reason: '' },
    { id: 'TXN-002', name: 'Lahore Sanitary House', date: '2025-01-14', amount: 32500, type: 'collection', status: 'inserted', confidence: 95, skip_reason: '' },
    { id: 'TXN-003', name: 'Faisalabad Ceramics', date: '2025-01-13', amount: 18700, type: 'due', status: 'inserted', confidence: 92, skip_reason: '' },
    { id: 'TXN-004', name: 'Multan Hardware', date: '2025-01-12', amount: 55000, type: 'return', status: 'skipped_duplicate', confidence: 88, skip_reason: 'Record already exists' },
    { id: 'TXN-005', name: 'Rawalpindi Store', date: '2024-06-10', amount: 12000, type: 'due', status: 'skipped_old', confidence: 90, skip_reason: 'Date older than cutoff' },
    { id: 'TXN-006', name: 'Peshawar Distributors', date: '2025-01-10', amount: 27800, type: 'collection', status: 'error', confidence: 45, skip_reason: 'Unable to parse amount' },
    { id: 'TXN-007', name: 'Islamabad Fixtures', date: '2025-01-09', amount: 63200, type: 'due', status: 'inserted', confidence: 94, skip_reason: '' },
    { id: 'TXN-008', name: 'Quetta Tiles Co.', date: '2025-01-08', amount: 41500, type: 'collection', status: 'low_confidence', confidence: 62, skip_reason: 'OCR uncertain' },
  ],
  next_steps: [
    'Review 3 flagged records in the OCR Correction view',
    'Verify Peshawar Distributors amount manually',
    'Re-import corrected records after review',
  ],
  message: 'Import completed with 38 records inserted. 3 items need manual review.',
}

const SAMPLE_ERROR_RECORDS: CorrectedRecord[] = [
  {
    shop_id: 'SHP-006',
    shop_name: 'Peshawar Distributors',
    shop_name_urdu: '',
    city: 'Peshawar',
    date: '2025-01-10',
    balance: 27800,
    confidence: 45,
    status: 'error',
    original_values: { shop_name: 'Peshwr Distr.', balance: 27800, date: '10/01/25' },
  },
  {
    shop_id: 'SHP-008',
    shop_name: 'Quetta Tiles Co.',
    shop_name_urdu: '',
    city: 'Quetta',
    date: '2025-01-08',
    balance: 41500,
    confidence: 62,
    status: 'low_confidence',
    original_values: { shop_name: 'Queta Tils', balance: 41500, date: '08/01/25' },
  },
  {
    shop_id: 'SHP-011',
    shop_name: 'Sialkot Plumbing',
    shop_name_urdu: '',
    city: 'Sialkot',
    date: '2025-01-07',
    balance: 19400,
    confidence: 55,
    status: 'low_confidence',
    original_values: { shop_name: 'Sialkot Plmbng', balance: 19400, date: '07/01/25' },
  },
]

// ─── Markdown Renderer ───
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ─── Error Boundary ───
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Helper: Status Badge ───
function StatusBadge({ status }: { status: string }) {
  const s = (status ?? '').toLowerCase()
  if (s === 'inserted' || s === 'corrected' || s === 'approved_as_is') {
    return (
      <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100 text-xs">
        <FiCheckCircle className="mr-1 h-3 w-3" />
        {status}
      </Badge>
    )
  }
  if (s.includes('skipped') || s === 'skipped_duplicate' || s === 'skipped_old') {
    return (
      <Badge className="bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-100 text-xs">
        <FiClock className="mr-1 h-3 w-3" />
        {status}
      </Badge>
    )
  }
  if (s === 'error' || s === 'rejected') {
    return (
      <Badge className="bg-red-100 text-red-700 border-red-200 hover:bg-red-100 text-xs">
        <FiXCircle className="mr-1 h-3 w-3" />
        {status}
      </Badge>
    )
  }
  if (s === 'low_confidence') {
    return (
      <Badge className="bg-amber-100 text-amber-700 border-amber-200 hover:bg-amber-100 text-xs">
        <FiAlertTriangle className="mr-1 h-3 w-3" />
        {status}
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="text-xs">
      {status}
    </Badge>
  )
}

// ─── Helper: Confidence Badge ───
function ConfidenceBadge({ confidence }: { confidence: number }) {
  const c = confidence ?? 0
  if (c >= 90) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
        {c}%
      </span>
    )
  }
  if (c >= 60) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
        {c}%
      </span>
    )
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
      {c}%
    </span>
  )
}

// ─── Helper: Metric Card ───
function MetricCard({
  label,
  value,
  icon,
  colorClass,
}: {
  label: string
  value: number
  icon: React.ReactNode
  colorClass: string
}) {
  return (
    <Card className="border border-border/40">
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">{label}</p>
            <p className={`text-2xl font-semibold mt-1 ${colorClass}`}>{value}</p>
          </div>
          <div className={`p-2.5 rounded-lg ${colorClass} bg-opacity-10`} style={{ backgroundColor: 'hsl(var(--muted))' }}>
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Helper: File Type Icon ───
function FileTypeIcon({ type }: { type: string }) {
  const t = (type ?? '').toLowerCase()
  if (t.includes('pdf')) return <BsFileEarmarkPdf className="h-8 w-8 text-red-600" />
  if (t.includes('image') || t.includes('jpg') || t.includes('png') || t.includes('jpeg'))
    return <BsImage className="h-8 w-8 text-blue-600" />
  return <HiOutlineDocumentText className="h-8 w-8 text-muted-foreground" />
}

// ─── Helper: Sidebar Nav Item ───
function NavItem({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-foreground/70 hover:bg-secondary hover:text-foreground'}`}
    >
      {icon}
      {label}
    </button>
  )
}

// ─── Main Page ───
export default function Page() {
  // Navigation
  const [activeView, setActiveView] = useState<'dashboard' | 'import' | 'history' | 'settings' | 'correction'>('import')

  // File upload
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Processing
  const [isProcessing, setIsProcessing] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [processStep, setProcessStep] = useState('')
  const [importResult, setImportResult] = useState<any>(null)
  const [logEntries, setLogEntries] = useState<LogEntry[]>([])
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)

  // OCR Correction
  const [errorRecords, setErrorRecords] = useState<CorrectedRecord[]>([])
  const [selectedRecordIndex, setSelectedRecordIndex] = useState<number>(0)
  const [editForm, setEditForm] = useState<Partial<CorrectedRecord>>({})
  const [isCorrecting, setIsCorrecting] = useState(false)
  const [correctionResult, setCorrectionResult] = useState<CorrectionSummary | null>(null)
  const [correctionMessage, setCorrectionMessage] = useState('')

  // Active agent tracking
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Sample data toggle
  const [showSampleData, setShowSampleData] = useState(false)

  // History
  const [importHistory, setImportHistory] = useState<Array<{ fileName: string; date: string; inserted: number; errors: number }>>([])

  // ─── Sample Data Effect ───
  useEffect(() => {
    if (showSampleData) {
      setImportResult(SAMPLE_IMPORT_RESULT)
      const records = SAMPLE_IMPORT_RESULT.records
      const logs: LogEntry[] = records.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        message:
          r.status === 'inserted'
            ? `Imported ${r.name} - Rs. ${r.amount.toLocaleString()}`
            : r.status === 'error'
            ? `Error: ${r.skip_reason || 'Parse failure'}`
            : `Skipped: ${r.skip_reason || r.status}`,
        timestamp: r.date,
      }))
      setLogEntries(logs)
      setErrorRecords(SAMPLE_ERROR_RECORDS)
      setUploadedFile(null)
      setImportHistory([
        { fileName: 'Lahore_Ledger_Jan2025.pdf', date: '2025-01-15', inserted: 38, errors: 2 },
        { fileName: 'Karachi_Balance_Sheet.jpg', date: '2025-01-10', inserted: 24, errors: 1 },
        { fileName: 'Faisalabad_Dec2024.pdf', date: '2024-12-28', inserted: 51, errors: 0 },
      ])
    } else {
      setImportResult(null)
      setLogEntries([])
      setErrorRecords([])
      setCorrectionResult(null)
      setCorrectionMessage('')
      setImportHistory([])
    }
  }, [showSampleData])

  // ─── Sync edit form when selection changes ───
  useEffect(() => {
    if (errorRecords.length > 0 && selectedRecordIndex < errorRecords.length) {
      const rec = errorRecords[selectedRecordIndex]
      setEditForm({
        shop_name: rec?.shop_name ?? '',
        shop_name_urdu: rec?.shop_name_urdu ?? '',
        city: rec?.city ?? '',
        date: rec?.date ?? '',
        balance: rec?.balance ?? 0,
      })
    }
  }, [selectedRecordIndex, errorRecords])

  // ─── Drag & Drop handlers ───
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    const files = e.dataTransfer.files
    if (files.length > 0) {
      setUploadedFile(files[0])
      setImportResult(null)
      setLogEntries([])
      setStatusMessage(null)
    }
  }, [])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      setUploadedFile(files[0])
      setImportResult(null)
      setLogEntries([])
      setStatusMessage(null)
    }
  }, [])

  // ─── Import Processing ───
  const handleImport = async () => {
    if (!uploadedFile) return

    setIsProcessing(true)
    setIsUploading(true)
    setStatusMessage({ type: 'info', text: 'Uploading file...' })
    setProcessStep('Uploading file...')
    setActiveAgentId(IMPORT_COORDINATOR_ID)

    try {
      const uploadResult = await uploadFiles(uploadedFile)
      setIsUploading(false)

      if (!uploadResult.success || !uploadResult.asset_ids?.length) {
        setStatusMessage({ type: 'error', text: uploadResult.error || 'File upload failed' })
        setIsProcessing(false)
        setActiveAgentId(null)
        return
      }

      setProcessStep('Processing with Import Coordinator...')
      setStatusMessage({ type: 'info', text: 'Processing file with Import Coordinator Manager...' })

      const result = await callAIAgent(
        `Process this uploaded file: ${uploadedFile.name}. File type: ${uploadedFile.type}. Detect the file type, route to the appropriate parser, and return the import results.`,
        IMPORT_COORDINATOR_ID,
        { assets: uploadResult.asset_ids }
      )

      if (result.success) {
        const data = result?.response?.result
        setImportResult(data)

        // Build log entries from records
        const records: ImportRecord[] = Array.isArray(data?.records) ? data.records : []
        const logs: LogEntry[] = records.map((r: ImportRecord) => ({
          id: r?.id ?? '',
          name: r?.name ?? 'Unknown',
          status: r?.status ?? 'unknown',
          message:
            r?.status === 'inserted'
              ? `Imported ${r?.name ?? ''} - Rs. ${(r?.amount ?? 0).toLocaleString()}`
              : r?.status === 'error'
              ? `Error: ${r?.skip_reason || 'Parse failure'}`
              : `Skipped: ${r?.skip_reason || r?.status}`,
          timestamp: r?.date ?? '',
        }))
        setLogEntries(logs)

        // Extract error records for OCR correction
        const errRecs = records.filter(
          (r: ImportRecord) =>
            r?.status === 'error' || r?.status === 'low_confidence' || (r?.confidence ?? 100) < 80
        )
        if (errRecs.length > 0) {
          const correctionRecords: CorrectedRecord[] = errRecs.map((r: ImportRecord) => ({
            shop_id: r?.id ?? '',
            shop_name: r?.name ?? '',
            shop_name_urdu: '',
            city: '',
            date: r?.date ?? '',
            balance: r?.amount ?? 0,
            confidence: r?.confidence ?? 0,
            status: r?.status ?? '',
            original_values: {
              shop_name: r?.name ?? '',
              balance: r?.amount ?? 0,
              date: r?.date ?? '',
            },
          }))
          setErrorRecords(correctionRecords)
        }

        // Add to history
        const summary = data?.import_summary
        setImportHistory((prev) => [
          {
            fileName: uploadedFile.name,
            date: new Date().toISOString().split('T')[0],
            inserted: summary?.inserted ?? 0,
            errors: summary?.errors ?? 0,
          },
          ...prev,
        ])

        setStatusMessage({
          type: 'success',
          text: data?.message ?? 'Import completed successfully.',
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: result?.error ?? 'Import processing failed.',
        })
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message ?? 'An unexpected error occurred.',
      })
    } finally {
      setIsProcessing(false)
      setProcessStep('')
      setActiveAgentId(null)
    }
  }

  // ─── OCR Correction ───
  const handleApplyCorrection = async (index: number) => {
    if (!errorRecords[index]) return

    setIsCorrecting(true)
    setActiveAgentId(OCR_CORRECTION_ID)
    setCorrectionMessage('')

    try {
      const record = errorRecords[index]
      const corrections = {
        shop_id: record.shop_id,
        shop_name: editForm.shop_name ?? record.shop_name,
        shop_name_urdu: editForm.shop_name_urdu ?? record.shop_name_urdu,
        city: editForm.city ?? record.city,
        date: editForm.date ?? record.date,
        balance: editForm.balance ?? record.balance,
      }

      const result = await callAIAgent(
        JSON.stringify({
          action: 'correct',
          records: [record],
          corrections: [corrections],
        }),
        OCR_CORRECTION_ID
      )

      if (result.success) {
        const data = result?.response?.result
        if (data?.correction_summary) {
          setCorrectionResult(data.correction_summary)
        }
        setCorrectionMessage(data?.message ?? 'Correction applied successfully.')

        // Update local record
        const updated = [...errorRecords]
        updated[index] = {
          ...updated[index],
          shop_name: editForm.shop_name ?? updated[index].shop_name,
          shop_name_urdu: editForm.shop_name_urdu ?? updated[index].shop_name_urdu,
          city: editForm.city ?? updated[index].city,
          date: editForm.date ?? updated[index].date,
          balance: editForm.balance ?? updated[index].balance,
          status: 'corrected',
          confidence: 100,
        }
        setErrorRecords(updated)
      } else {
        setCorrectionMessage(result?.error ?? 'Correction failed.')
      }
    } catch (err: any) {
      setCorrectionMessage(err?.message ?? 'An unexpected error occurred.')
    } finally {
      setIsCorrecting(false)
      setActiveAgentId(null)
    }
  }

  const handleReimportAll = async () => {
    const correctedRecords = errorRecords.filter((r) => r.status === 'corrected')
    if (correctedRecords.length === 0) {
      setCorrectionMessage('No corrected records to re-import.')
      return
    }

    setIsCorrecting(true)
    setActiveAgentId(OCR_CORRECTION_ID)

    try {
      const result = await callAIAgent(
        JSON.stringify({
          action: 'reimport',
          records: correctedRecords,
        }),
        OCR_CORRECTION_ID
      )

      if (result.success) {
        const data = result?.response?.result
        if (data?.correction_summary) {
          setCorrectionResult(data.correction_summary)
        }
        setCorrectionMessage(data?.message ?? 'All corrected records re-imported successfully.')
      } else {
        setCorrectionMessage(result?.error ?? 'Re-import failed.')
      }
    } catch (err: any) {
      setCorrectionMessage(err?.message ?? 'An unexpected error occurred.')
    } finally {
      setIsCorrecting(false)
      setActiveAgentId(null)
    }
  }

  // ─── Get file type badge ───
  const getFileTypeName = (file: File | null): string => {
    if (!file) return ''
    const t = file.type?.toLowerCase() ?? ''
    if (t.includes('pdf')) return 'PDF'
    if (t.includes('jpeg') || t.includes('jpg')) return 'JPEG Image'
    if (t.includes('png')) return 'PNG Image'
    return file.name?.split('.').pop()?.toUpperCase() ?? 'File'
  }

  // ─── Computed Values ───
  const summary: ImportSummary | null = importResult?.import_summary ?? null
  const records: ImportRecord[] = Array.isArray(importResult?.records) ? importResult.records : []
  const nextSteps: string[] = Array.isArray(importResult?.next_steps) ? importResult.next_steps : []
  const needsReview = importResult?.needs_review ?? false
  const reviewItemsCount = importResult?.review_items_count ?? 0

  // ─── Render Sidebar ───
  function renderSidebar() {
    return (
      <div className="w-64 min-h-screen flex flex-col border-r border-border/30 bg-[hsl(35,25%,90%)] p-4">
        {/* Business Name */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <FiDatabase className="h-4 w-4 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-foreground leading-tight">Ch. Abdul Salam</h1>
              <p className="text-xs text-muted-foreground leading-tight">& Sons</p>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground mt-2 uppercase tracking-widest font-medium">Hybrid Import Bot</p>
        </div>

        {/* Navigation */}
        <nav className="space-y-1 flex-1">
          <NavItem
            icon={<FiHome className="h-4 w-4" />}
            label="Dashboard"
            active={activeView === 'dashboard'}
            onClick={() => setActiveView('dashboard')}
          />
          <NavItem
            icon={<FiUploadCloud className="h-4 w-4" />}
            label="Import"
            active={activeView === 'import'}
            onClick={() => setActiveView('import')}
          />
          <NavItem
            icon={<FiEdit className="h-4 w-4" />}
            label="OCR Correction"
            active={activeView === 'correction'}
            onClick={() => setActiveView('correction')}
          />
          <NavItem
            icon={<FiList className="h-4 w-4" />}
            label="History"
            active={activeView === 'history'}
            onClick={() => setActiveView('history')}
          />
          <NavItem
            icon={<FiSettings className="h-4 w-4" />}
            label="Settings"
            active={activeView === 'settings'}
            onClick={() => setActiveView('settings')}
          />
        </nav>

        {/* Agent Status */}
        <div className="mt-auto pt-4 border-t border-border/20">
          <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-medium mb-2">Agent Status</p>
          <div className="space-y-1.5">
            {AGENTS.map((agent) => (
              <div key={agent.id} className="flex items-center gap-2">
                <div
                  className={`w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId === agent.id ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/30'}`}
                />
                <span className="text-[11px] text-muted-foreground truncate" title={agent.description}>
                  {agent.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  // ─── Render Dashboard ───
  function renderDashboard() {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Dashboard</h2>
          <p className="text-sm text-muted-foreground mt-1">Overview of your import operations</p>
        </div>

        {!importResult && !showSampleData ? (
          <Card className="border border-border/30">
            <CardContent className="p-12 text-center">
              <FiDatabase className="h-12 w-12 text-muted-foreground/40 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No Recent Imports</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Upload a ledger PDF or balance sheet image to get started.
              </p>
              <Button onClick={() => setActiveView('import')} className="bg-primary text-primary-foreground hover:bg-primary/90">
                <FiUploadCloud className="mr-2 h-4 w-4" />
                Go to Import
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Summary Metrics */}
            {summary && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  label="Inserted"
                  value={summary.inserted}
                  icon={<FiCheckCircle className="h-5 w-5 text-green-600" />}
                  colorClass="text-green-700"
                />
                <MetricCard
                  label="Skipped (Duplicate)"
                  value={summary.skipped_duplicate}
                  icon={<FiClock className="h-5 w-5 text-gray-500" />}
                  colorClass="text-gray-600"
                />
                <MetricCard
                  label="Skipped (Old)"
                  value={summary.skipped_old}
                  icon={<FiClock className="h-5 w-5 text-gray-500" />}
                  colorClass="text-gray-600"
                />
                <MetricCard
                  label="Errors"
                  value={summary.errors}
                  icon={<FiXCircle className="h-5 w-5 text-red-500" />}
                  colorClass="text-red-600"
                />
              </div>
            )}

            {/* Latest Result */}
            {importResult?.message && (
              <Card className="border border-border/30">
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <FiCheckCircle className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-foreground">Latest Import Result</p>
                      <p className="text-sm text-muted-foreground mt-1">{importResult.message}</p>
                      {importResult?.file_name && (
                        <div className="flex items-center gap-2 mt-2">
                          <Badge variant="outline" className="text-xs">{importResult.file_type ?? 'File'}</Badge>
                          <span className="text-xs text-muted-foreground">{importResult.file_name}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Next Steps */}
            {nextSteps.length > 0 && (
              <Card className="border border-border/30">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">Next Steps</CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <ul className="space-y-2">
                    {nextSteps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <FiChevronRight className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}

            {/* Quick Actions */}
            {needsReview && (
              <Card className="border border-amber-200 bg-amber-50/50">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <FiAlertTriangle className="h-5 w-5 text-amber-600" />
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {reviewItemsCount} record{reviewItemsCount !== 1 ? 's' : ''} need review
                        </p>
                        <p className="text-xs text-muted-foreground">Low confidence or error records detected</p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-amber-300 text-amber-700 hover:bg-amber-100"
                      onClick={() => setActiveView('correction')}
                    >
                      <FiEdit className="mr-1 h-3 w-3" />
                      Review
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    )
  }

  // ─── Render Import View ───
  function renderImportView() {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Import File</h2>
          <p className="text-sm text-muted-foreground mt-1">Upload a ledger PDF or handwritten balance sheet image</p>
        </div>

        {/* Status Message */}
        {statusMessage && (
          <div
            className={`flex items-center gap-2 p-3 rounded-lg text-sm ${statusMessage.type === 'success' ? 'bg-green-50 text-green-800 border border-green-200' : statusMessage.type === 'error' ? 'bg-red-50 text-red-800 border border-red-200' : 'bg-blue-50 text-blue-800 border border-blue-200'}`}
          >
            {statusMessage.type === 'success' && <FiCheckCircle className="h-4 w-4 flex-shrink-0" />}
            {statusMessage.type === 'error' && <FiXCircle className="h-4 w-4 flex-shrink-0" />}
            {statusMessage.type === 'info' && <FiRefreshCw className="h-4 w-4 animate-spin flex-shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* Drop Zone */}
        <Card className="border border-border/30">
          <CardContent className="p-0">
            <div
              onDragOver={handleDragOver}
              onDragEnter={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`relative cursor-pointer rounded-lg border-2 border-dashed transition-all duration-200 p-10 text-center ${isDragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/20 hover:border-primary/40 hover:bg-secondary/30'}`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileSelect}
                className="hidden"
              />
              {!uploadedFile ? (
                <div className="space-y-3">
                  <FiUploadCloud className="h-12 w-12 text-muted-foreground/40 mx-auto" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {isDragging ? 'Drop your file here' : 'Drag & drop a file here, or click to browse'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">Supports PDF, JPG, PNG</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-4 justify-center">
                  <FileTypeIcon type={uploadedFile.type ?? uploadedFile.name} />
                  <div className="text-left">
                    <p className="text-sm font-medium text-foreground">{uploadedFile.name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-xs">{getFileTypeName(uploadedFile)}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {((uploadedFile.size ?? 0) / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation()
                      setUploadedFile(null)
                      setImportResult(null)
                      setLogEntries([])
                      setStatusMessage(null)
                    }}
                  >
                    <FiXCircle className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Action Buttons */}
        <div className="flex items-center gap-3">
          <Button
            onClick={handleImport}
            disabled={!uploadedFile || isProcessing}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {isProcessing ? (
              <>
                <FiRefreshCw className="mr-2 h-4 w-4 animate-spin" />
                {processStep || 'Processing...'}
              </>
            ) : (
              <>
                <FiUploadCloud className="mr-2 h-4 w-4" />
                Import File
              </>
            )}
          </Button>
          {(errorRecords.length > 0 || (summary && (summary.errors > 0 || summary.low_confidence > 0))) && (
            <Button
              variant="outline"
              onClick={() => setActiveView('correction')}
              className="border-amber-300 text-amber-700 hover:bg-amber-50"
            >
              <FiEdit className="mr-2 h-4 w-4" />
              Review Errors ({errorRecords.length})
            </Button>
          )}
        </div>

        {/* Processing Progress */}
        {isProcessing && (
          <Card className="border border-border/30">
            <CardContent className="p-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground">Processing</p>
                  <span className="text-xs text-muted-foreground">{processStep}</span>
                </div>
                <Progress value={isUploading ? 30 : 70} className="h-2" />
              </div>
            </CardContent>
          </Card>
        )}

        {/* Results Section */}
        {importResult && !isProcessing && (
          <>
            {/* Summary Metrics */}
            {summary && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  label="Inserted"
                  value={summary.inserted}
                  icon={<FiCheckCircle className="h-5 w-5 text-green-600" />}
                  colorClass="text-green-700"
                />
                <MetricCard
                  label="Skipped (Duplicate)"
                  value={summary.skipped_duplicate}
                  icon={<FiClock className="h-5 w-5 text-gray-500" />}
                  colorClass="text-gray-600"
                />
                <MetricCard
                  label="Skipped (Old)"
                  value={summary.skipped_old}
                  icon={<FiClock className="h-5 w-5 text-gray-500" />}
                  colorClass="text-gray-600"
                />
                <MetricCard
                  label="Errors"
                  value={summary.errors}
                  icon={<FiXCircle className="h-5 w-5 text-red-500" />}
                  colorClass="text-red-600"
                />
              </div>
            )}

            {/* Processing Info */}
            <div className="flex items-center gap-4 text-sm">
              {importResult?.file_name && (
                <div className="flex items-center gap-2">
                  <FiFile className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">{importResult.file_name}</span>
                  <Badge variant="outline" className="text-xs">{importResult.file_type ?? ''}</Badge>
                </div>
              )}
              {importResult?.processing_status && (
                <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100 text-xs">
                  {importResult.processing_status}
                </Badge>
              )}
              {summary && (
                <span className="text-muted-foreground">Total: {summary.total_processed} records</span>
              )}
            </div>

            {/* Log + Next Steps in two columns */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Processing Log */}
              <Card className="border border-border/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <FiList className="h-4 w-4" />
                    Processing Log
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <ScrollArea className="h-48">
                    <div className="space-y-1.5 pr-3">
                      {logEntries.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-4 text-center">No log entries</p>
                      ) : (
                        logEntries.map((entry, i) => {
                          const s = (entry.status ?? '').toLowerCase()
                          let dotColor = 'bg-gray-400'
                          if (s === 'inserted') dotColor = 'bg-green-500'
                          if (s === 'error') dotColor = 'bg-red-500'
                          if (s === 'low_confidence') dotColor = 'bg-amber-500'
                          return (
                            <div key={`${entry.id}-${i}`} className="flex items-start gap-2 py-1">
                              <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${dotColor}`} />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs text-foreground truncate">{entry.message}</p>
                                <p className="text-[10px] text-muted-foreground">{entry.timestamp}</p>
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>

              {/* Next Steps */}
              <Card className="border border-border/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <FiArrowRight className="h-4 w-4" />
                    Next Steps
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  {nextSteps.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No next steps</p>
                  ) : (
                    <ul className="space-y-3">
                      {nextSteps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                          <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-semibold flex-shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {importResult?.message && (
                    <div className="mt-4 pt-3 border-t border-border/20">
                      {renderMarkdown(importResult.message)}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Records Table */}
            {records.length > 0 && (
              <Card className="border border-border/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <FiDatabase className="h-4 w-4" />
                    Processed Records ({records.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 px-0">
                  <ScrollArea className="w-full">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="text-xs font-semibold pl-6">Name</TableHead>
                          <TableHead className="text-xs font-semibold">Date</TableHead>
                          <TableHead className="text-xs font-semibold text-right">Amount</TableHead>
                          <TableHead className="text-xs font-semibold">Type</TableHead>
                          <TableHead className="text-xs font-semibold">Status</TableHead>
                          <TableHead className="text-xs font-semibold text-center">Confidence</TableHead>
                          <TableHead className="text-xs font-semibold pr-6">Reason</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[...records]
                          .sort((a, b) => {
                            const order: Record<string, number> = { error: 0, low_confidence: 1, inserted: 2, skipped_duplicate: 3, skipped_old: 4 }
                            return (order[a?.status] ?? 5) - (order[b?.status] ?? 5)
                          })
                          .map((rec, i) => (
                            <TableRow key={`${rec?.id}-${i}`} className="hover:bg-secondary/30">
                              <TableCell className="text-xs font-medium pl-6">{rec?.name ?? ''}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{rec?.date ?? ''}</TableCell>
                              <TableCell className="text-xs text-right font-medium">
                                Rs. {(rec?.amount ?? 0).toLocaleString()}
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline" className="text-[10px] capitalize">{rec?.type ?? ''}</Badge>
                              </TableCell>
                              <TableCell>
                                <StatusBadge status={rec?.status ?? ''} />
                              </TableCell>
                              <TableCell className="text-center">
                                <ConfidenceBadge confidence={rec?.confidence ?? 0} />
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground pr-6 max-w-[150px] truncate">
                                {rec?.skip_reason ?? '-'}
                              </TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </ScrollArea>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    )
  }

  // ─── Render OCR Correction View ───
  function renderCorrectionView() {
    const currentRecord = errorRecords.length > 0 ? errorRecords[selectedRecordIndex] : null

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-foreground">OCR Correction Review</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Review and correct flagged records with low confidence
            </p>
          </div>
          {errorRecords.filter((r) => r.status === 'corrected').length > 0 && (
            <Button
              onClick={handleReimportAll}
              disabled={isCorrecting}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isCorrecting ? (
                <FiRefreshCw className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <FiArrowRight className="mr-2 h-4 w-4" />
              )}
              Re-import All Corrected
            </Button>
          )}
        </div>

        {/* Correction Message */}
        {correctionMessage && (
          <div className="flex items-center gap-2 p-3 rounded-lg text-sm bg-blue-50 text-blue-800 border border-blue-200">
            <FiCheckCircle className="h-4 w-4 flex-shrink-0" />
            <span>{correctionMessage}</span>
          </div>
        )}

        {/* Correction Summary */}
        {correctionResult && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Total Reviewed"
              value={correctionResult.total_reviewed}
              icon={<FiSearch className="h-5 w-5 text-blue-600" />}
              colorClass="text-blue-700"
            />
            <MetricCard
              label="Corrected"
              value={correctionResult.corrected}
              icon={<FiCheckCircle className="h-5 w-5 text-green-600" />}
              colorClass="text-green-700"
            />
            <MetricCard
              label="Approved As-Is"
              value={correctionResult.approved_as_is}
              icon={<FiCheckCircle className="h-5 w-5 text-gray-500" />}
              colorClass="text-gray-600"
            />
            <MetricCard
              label="Rejected"
              value={correctionResult.rejected}
              icon={<FiXCircle className="h-5 w-5 text-red-500" />}
              colorClass="text-red-600"
            />
          </div>
        )}

        {errorRecords.length === 0 ? (
          <Card className="border border-border/30">
            <CardContent className="p-12 text-center">
              <FiCheckCircle className="h-12 w-12 text-green-500/40 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No Records to Review</h3>
              <p className="text-sm text-muted-foreground mb-4">
                All records are within acceptable confidence levels. Import a file first to see flagged records.
              </p>
              <Button variant="outline" onClick={() => setActiveView('import')}>
                <FiUploadCloud className="mr-2 h-4 w-4" />
                Go to Import
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Left: Record List */}
            <div className="lg:col-span-2">
              <Card className="border border-border/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">
                    Flagged Records ({errorRecords.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <ScrollArea className="h-[400px]">
                    <div className="space-y-2 pr-2">
                      {errorRecords.map((rec, i) => (
                        <button
                          key={`${rec?.shop_id}-${i}`}
                          onClick={() => setSelectedRecordIndex(i)}
                          className={`w-full text-left p-3 rounded-lg border transition-all duration-150 ${selectedRecordIndex === i ? 'border-primary bg-primary/5 shadow-sm' : 'border-border/20 hover:border-border/40 hover:bg-secondary/20'}`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm font-medium text-foreground truncate pr-2">
                              {rec?.shop_name ?? 'Unknown'}
                            </span>
                            <ConfidenceBadge confidence={rec?.confidence ?? 0} />
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span>{rec?.city ?? ''}</span>
                            {rec?.city && rec?.date && <span>-</span>}
                            <span>{rec?.date ?? ''}</span>
                          </div>
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-xs font-medium">
                              Rs. {(rec?.balance ?? 0).toLocaleString()}
                            </span>
                            <StatusBadge status={rec?.status ?? ''} />
                          </div>
                        </button>
                      ))}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>

            {/* Right: Edit Form */}
            <div className="lg:col-span-3">
              {currentRecord ? (
                <Card className="border border-border/30">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm font-semibold">Edit Record</CardTitle>
                      <Badge variant="outline" className="text-xs">{currentRecord?.shop_id ?? ''}</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Original values shown below for reference
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Original Values Reference */}
                    <div className="bg-secondary/30 rounded-lg p-3 border border-border/20">
                      <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-2">
                        Original (OCR Output)
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-muted-foreground">Name:</span>{' '}
                          <span className="text-foreground">{currentRecord?.original_values?.shop_name ?? '-'}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Balance:</span>{' '}
                          <span className="text-foreground">
                            Rs. {(currentRecord?.original_values?.balance ?? 0).toLocaleString()}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Date:</span>{' '}
                          <span className="text-foreground">{currentRecord?.original_values?.date ?? '-'}</span>
                        </div>
                      </div>
                    </div>

                    <Separator />

                    {/* Editable Fields */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="shop_name" className="text-xs font-medium">Shop Name</Label>
                        <Input
                          id="shop_name"
                          value={editForm.shop_name ?? ''}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, shop_name: e.target.value }))}
                          className="text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="shop_name_urdu" className="text-xs font-medium">Shop Name (Urdu)</Label>
                        <Input
                          id="shop_name_urdu"
                          value={editForm.shop_name_urdu ?? ''}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, shop_name_urdu: e.target.value }))}
                          className="text-sm"
                          dir="rtl"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="city" className="text-xs font-medium">City</Label>
                        <Input
                          id="city"
                          value={editForm.city ?? ''}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, city: e.target.value }))}
                          className="text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="date" className="text-xs font-medium">Date</Label>
                        <Input
                          id="date"
                          type="date"
                          value={editForm.date ?? ''}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, date: e.target.value }))}
                          className="text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="balance" className="text-xs font-medium">Balance (Rs.)</Label>
                        <Input
                          id="balance"
                          type="number"
                          value={editForm.balance ?? 0}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, balance: parseFloat(e.target.value) || 0 }))}
                          className="text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pt-2">
                      <Button
                        onClick={() => handleApplyCorrection(selectedRecordIndex)}
                        disabled={isCorrecting}
                        className="bg-primary text-primary-foreground hover:bg-primary/90"
                      >
                        {isCorrecting ? (
                          <>
                            <FiRefreshCw className="mr-2 h-4 w-4 animate-spin" />
                            Applying...
                          </>
                        ) : (
                          <>
                            <FiCheckCircle className="mr-2 h-4 w-4" />
                            Apply Correction
                          </>
                        )}
                      </Button>
                      {currentRecord.status === 'corrected' && (
                        <span className="text-xs text-green-600 flex items-center gap-1">
                          <FiCheckCircle className="h-3 w-3" />
                          Corrected
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border border-border/30">
                  <CardContent className="p-12 text-center">
                    <FiEdit className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">Select a record from the list to edit</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  // ─── Render History View ───
  function renderHistoryView() {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Import History</h2>
          <p className="text-sm text-muted-foreground mt-1">Previous import sessions</p>
        </div>

        {importHistory.length === 0 ? (
          <Card className="border border-border/30">
            <CardContent className="p-12 text-center">
              <FiList className="h-12 w-12 text-muted-foreground/40 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No Import History</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Your import history will appear here after processing files.
              </p>
              <Button variant="outline" onClick={() => setActiveView('import')}>
                <FiUploadCloud className="mr-2 h-4 w-4" />
                Start Importing
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border/30">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-xs font-semibold pl-6">File Name</TableHead>
                    <TableHead className="text-xs font-semibold">Date</TableHead>
                    <TableHead className="text-xs font-semibold text-right">Inserted</TableHead>
                    <TableHead className="text-xs font-semibold text-right pr-6">Errors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {importHistory.map((entry, i) => (
                    <TableRow key={i} className="hover:bg-secondary/30">
                      <TableCell className="text-sm pl-6 flex items-center gap-2">
                        <FiFile className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                        {entry.fileName}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{entry.date}</TableCell>
                      <TableCell className="text-sm text-right text-green-700 font-medium">{entry.inserted}</TableCell>
                      <TableCell className="text-sm text-right pr-6">
                        {entry.errors > 0 ? (
                          <span className="text-red-600 font-medium">{entry.errors}</span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>
    )
  }

  // ─── Render Settings View ───
  function renderSettingsView() {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Settings</h2>
          <p className="text-sm text-muted-foreground mt-1">Configuration and agent information</p>
        </div>

        <Card className="border border-border/30">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Active Agents</CardTitle>
            <CardDescription className="text-xs">
              The system uses these AI agents to process your documents
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {AGENTS.map((agent) => (
                <div key={agent.id} className="flex items-start gap-3 p-3 rounded-lg bg-secondary/20 border border-border/20">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <FiDatabase className="h-4 w-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{agent.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{agent.description}</p>
                    <p className="text-[10px] text-muted-foreground/60 mt-1 font-mono">{agent.id}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/30">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">About</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                The Hybrid Import Bot processes both ledger PDFs and handwritten Urdu balance sheet photos.
                It detects file types, routes to specialized parsing agents, and presents aggregated import results.
              </p>
              <p>
                Low-confidence OCR extractions are flagged for manual review. After corrections, records can
                be re-imported for accurate data entry.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ─── Main Render ───
  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex font-sans">
        {/* Sidebar */}
        {renderSidebar()}

        {/* Main Content */}
        <div className="flex-1 min-h-screen overflow-y-auto">
          {/* Top Bar */}
          <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border/20 px-6 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium text-foreground capitalize">{activeView}</h2>
                {activeAgentId && (
                  <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100 text-[10px] animate-pulse">
                    Agent Active
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">
                  Sample Data
                </Label>
                <Switch
                  id="sample-toggle"
                  checked={showSampleData}
                  onCheckedChange={setShowSampleData}
                />
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="p-6 max-w-5xl">
            {activeView === 'dashboard' && renderDashboard()}
            {activeView === 'import' && renderImportView()}
            {activeView === 'correction' && renderCorrectionView()}
            {activeView === 'history' && renderHistoryView()}
            {activeView === 'settings' && renderSettingsView()}
          </div>
        </div>
      </div>
    </ErrorBoundary>
  )
}
