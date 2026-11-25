import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { fetchImageRecords, uploadImageAndWait } from './services/api.js'
import ImageUploadDialog from './components/ImageUploadDialog.jsx'

const FILTERS = [
  { value: 'ALL', label: 'All images' },
  { value: 'SUCCESS', label: 'Successful' },
  { value: 'OCR_FAILED', label: 'OCR failed' },
  { value: 'OTHER', label: 'Other status' },
]

const PIPELINE_STEPS = [
  { title: 'Image upload', service: 'Amazon S3', number: '01' },
  { title: 'Event trigger', service: 'AWS Lambda', number: '02' },
  { title: 'Thumbnail', service: 'Pillow', number: '03' },
  { title: 'Text extraction', service: 'Tesseract OCR', number: '04' },
  { title: 'Record storage', service: 'Amazon DynamoDB', number: '05' },
  { title: 'Records API', service: 'Amazon API Gateway', number: '06' },
  { title: 'Dashboard', service: 'React', number: '07' },
]

function getFilename(imageKey) {
  return imageKey.split('/').filter(Boolean).pop() || 'Untitled image'
}

function formatTimestamp(value) {
  if (!value) return 'Timestamp unavailable'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Timestamp unavailable'

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function StatCard({ label, value, detail, icon: Icon, tone }) {
  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#111827] p-5 shadow-lg shadow-black/10">
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-400">{label}</p>
        <span className={`rounded-xl p-2.5 ${tone}`}>
          <Icon size={19} aria-hidden="true" />
        </span>
      </div>
      <p className="text-3xl font-semibold tracking-tight text-white">{value}</p>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
    </article>
  )
}

function PipelineOverview() {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#111827] p-5 shadow-lg shadow-black/10 sm:p-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-400">
            Event-driven workflow
          </p>
          <h2 className="mt-2 text-lg font-semibold text-white">Processing pipeline</h2>
          <p className="mt-1 text-sm text-slate-400">
            From an S3 upload to searchable OCR results in this dashboard.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Existing AWS pipeline
        </span>
      </div>

      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {PIPELINE_STEPS.map((step, index) => (
          <li key={step.number} className="relative min-w-0 rounded-xl border border-white/[0.06] bg-[#0b1120] p-3.5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-blue-400">{step.number}</span>
              {index < PIPELINE_STEPS.length - 1 && (
                <ArrowRight className="text-slate-600 xl:hidden" size={14} aria-hidden="true" />
              )}
            </div>
            <h3 className="text-sm font-medium leading-snug text-slate-200">{step.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{step.service}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ImageThumbnail({ src, filename }) {
  const [failedSrc, setFailedSrc] = useState('')
  const failed = !src || failedSrc === src

  if (failed) {
    return (
      <div className="flex aspect-[16/10] items-center justify-center bg-[#0b1120] text-slate-600">
        <div className="flex flex-col items-center gap-2">
          <ImageIcon size={25} aria-hidden="true" />
          <span className="text-xs">Preview unavailable</span>
        </div>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={`Thumbnail of ${filename}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className="aspect-[16/10] w-full bg-[#0b1120] object-cover"
    />
  )
}

function ImageCard({ record, onInspect }) {
  const filename = getFilename(record.image_key)
  const status = record.status.trim().toUpperCase()
  const isSuccess = status === 'SUCCESS'
  const isFailed = status === 'OCR_FAILED'
  const statusStyle = isSuccess
    ? 'border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-300'
    : isFailed
      ? 'border-rose-400/20 bg-rose-400/[0.08] text-rose-300'
      : 'border-slate-400/15 bg-slate-400/[0.06] text-slate-300'
  const preview = record.extracted_text.trim()

  return (
    <article className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0d1423] transition-colors hover:border-white/[0.13]">
      <ImageThumbnail src={record.thumbnail_url} filename={filename} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 break-words text-sm font-medium text-slate-100" title={filename}>
            {filename}
          </h3>
          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide ${statusStyle}`}>
            {status || 'UNKNOWN'}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500">{formatTimestamp(record.processed_at)}</p>
        <div className="mt-4 border-t border-white/[0.06] pt-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Extracted text
          </p>
          <p className="line-clamp-3 min-h-[3.75rem] whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-400">
            {preview || 'No text was extracted for this image.'}
          </p>
          <button
            type="button"
            onClick={() => onInspect(record)}
            className="mt-3 text-xs font-medium text-blue-400 transition hover:text-blue-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            Inspect full OCR text
          </button>
        </div>
      </div>
    </article>
  )
}

function OcrDialog({ record, onClose }) {
  useEffect(() => {
    if (!record) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [record, onClose])

  if (!record) return null

  const filename = getFilename(record.image_key)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ocr-dialog-title"
        className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-blue-400">OCR result</p>
            <h2 id="ocr-dialog-title" className="mt-2 break-words text-lg font-semibold text-white">
              {filename}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close OCR text"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <pre className="mt-5 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/[0.06] bg-[#0b1120] p-4 text-sm leading-relaxed text-slate-300">
          {record.extracted_text || 'No text was extracted for this image.'}
        </pre>
        <p className="mt-3 text-xs text-slate-500">{formatTimestamp(record.processed_at)}</p>
      </section>
    </div>
  )
}

function App() {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lastUpdated, setLastUpdated] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedRecord, setSelectedRecord] = useState(null)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)

  const loadRecords = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const latestRecords = await fetchImageRecords()
      setRecords(latestRecords)
      setLastUpdated(new Date())
      return latestRecords
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load image records.')
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  const handleImageUpload = useCallback(
    (file, onProgress, onUploaded, onPollingError, onPhase) => uploadImageAndWait(
      file,
      onProgress,
      onUploaded,
      (latestRecords) => {
        setRecords(latestRecords)
        setLastUpdated(new Date())
        setError('')
      },
      onPollingError,
      onPhase,
    ),
    [],
  )

  const refreshForImage = useCallback(async (imageKey) => {
    try {
      const latestRecords = await fetchImageRecords()
      setRecords(latestRecords)
      setLastUpdated(new Date())
      setError('')
      return latestRecords.find((record) => record.image_key === imageKey) ?? null
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load image records.')
      throw requestError
    }
  }, [])

  useEffect(() => {
    let active = true

    fetchImageRecords()
      .then((latestRecords) => {
        if (active) {
          setRecords(latestRecords)
          setLastUpdated(new Date())
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : 'Unable to load image records.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const stats = useMemo(() => {
    const successful = records.filter((record) => record.status.trim().toUpperCase() === 'SUCCESS').length
    const failed = records.filter((record) => record.status.trim().toUpperCase() === 'OCR_FAILED').length
    const successRate = records.length ? Math.round((successful / records.length) * 100) : 0

    return { successful, failed, successRate }
  }, [records])

  const visibleRecords = useMemo(() => {
    const query = search.trim().toLowerCase()

    return records.filter((record) => {
      const status = record.status.trim().toUpperCase()
      const matchesSearch = getFilename(record.image_key).toLowerCase().includes(query)
      const matchesStatus = statusFilter === 'ALL'
        || (statusFilter === 'OTHER' && status !== 'SUCCESS' && status !== 'OCR_FAILED')
        || status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [records, search, statusFilter])

  const connectionLabel = loading
    ? 'Syncing records'
    : error
      ? 'API unavailable'
      : 'API connected'

  return (
    <div className="min-h-screen bg-[#090d18] text-white">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-white/[0.07] bg-[#0b101d] p-6 md:flex">
        <div className="mb-12 flex items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2.5 text-white shadow-lg shadow-blue-900/30">
            <ImageIcon size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">ImageFlow</p>
            <p className="text-xs text-slate-500">Processing platform</p>
          </div>
        </div>

        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">
          Workspace
        </p>
        <nav aria-label="Main navigation" className="space-y-1.5">
          <a
            href="#overview"
            className="flex items-center gap-3 rounded-xl bg-blue-500/10 px-3 py-3 text-sm font-medium text-blue-300"
            aria-current="page"
          >
            <LayoutDashboard size={18} aria-hidden="true" />
            Dashboard
          </a>
          <a href="#processed-images" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-400 transition hover:bg-white/[0.04] hover:text-white">
            <ImageIcon size={18} aria-hidden="true" />
            Processed images
          </a>
          <a href="#pipeline" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-400 transition hover:bg-white/[0.04] hover:text-white">
            <FileText size={18} aria-hidden="true" />
            Pipeline
          </a>
        </nav>

        <div className="mt-auto rounded-2xl border border-white/[0.07] bg-[#111827] p-4">
          <div className="flex items-center gap-2.5">
            {error
              ? <AlertCircle size={16} className="text-rose-400" aria-hidden="true" />
              : <Activity size={16} className={loading ? 'text-amber-300' : 'text-emerald-400'} aria-hidden="true" />}
            <span className="text-sm font-medium text-slate-200">{connectionLabel}</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Records are loaded from your deployed API in ap-south-1.
          </p>
        </div>
      </aside>

      <main id="overview" className="min-w-0 px-4 py-6 sm:px-6 lg:px-9 lg:py-9 md:ml-64">
        <header className="mb-8 flex flex-col gap-5 border-b border-white/[0.07] pb-7 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-500">Workspace <span className="px-1.5 text-slate-700">/</span> Overview</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Image processing dashboard
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
              Monitor processed images, OCR outcomes, and your serverless workflow.
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <button
              type="button"
              onClick={() => setUploadDialogOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-950/30 transition hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              <CloudUpload size={17} aria-hidden="true" />
              Upload image
            </button>
            <p className="max-w-xs text-xs text-slate-600 sm:text-right">
              Upload directly to S3 and track the processing result.
            </p>
          </div>
        </header>

        {error && (
          <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 shrink-0 text-rose-400" size={17} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">Could not refresh image records</p>
              <p className="mt-1 break-words text-xs leading-relaxed text-rose-200/70">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadRecords()}
              className="shrink-0 text-xs font-semibold text-rose-200 underline underline-offset-4 hover:text-white"
            >
              Try again
            </button>
          </div>
        )}

        <section aria-label="Image processing statistics" className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total images processed"
            value={records.length.toLocaleString()}
            detail="Records returned by the images API"
            icon={ImageIcon}
            tone="bg-blue-400/10 text-blue-300"
          />
          <StatCard
            label="Successful OCR"
            value={stats.successful.toLocaleString()}
            detail="Records with SUCCESS status"
            icon={CheckCircle2}
            tone="bg-emerald-400/10 text-emerald-300"
          />
          <StatCard
            label="Failed OCR"
            value={stats.failed.toLocaleString()}
            detail="Records with OCR_FAILED status"
            icon={Activity}
            tone="bg-rose-400/10 text-rose-300"
          />
          <StatCard
            label="Success rate"
            value={`${stats.successRate}%`}
            detail="Successful records divided by all records"
            icon={CheckCircle2}
            tone="bg-violet-400/10 text-violet-300"
          />
        </section>

        <section id="pipeline" className="mb-7">
          <PipelineOverview />
        </section>

        <section id="processed-images" className="rounded-2xl border border-white/[0.07] bg-[#111827] p-4 shadow-lg shadow-black/10 sm:p-6">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">Processed images</h2>
              <p className="mt-1 text-sm text-slate-500">
                Thumbnails and OCR results returned by your AWS backend.
              </p>
              {lastUpdated && (
                <p className="mt-2 text-xs text-slate-600">
                  Last updated {formatTimestamp(lastUpdated.toISOString())}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadRecords()}
              disabled={loading}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:border-white/[0.15] hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              {loading ? 'Refreshing' : 'Refresh'}
            </button>
          </div>

          <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div role="group" aria-label="Filter images by processing status" className="flex flex-wrap gap-2">
              {FILTERS.map((filter) => (
                <button
                  type="button"
                  key={filter.value}
                  aria-pressed={statusFilter === filter.value}
                  onClick={() => setStatusFilter(filter.value)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                    statusFilter === filter.value
                      ? 'bg-blue-500/15 text-blue-300 ring-1 ring-inset ring-blue-400/20'
                      : 'bg-[#0b1120] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <label className="flex w-full items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#0b1120] px-3 py-2.5 text-slate-500 focus-within:border-blue-400/40 lg:max-w-xs">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search filenames..."
                aria-label="Search image filenames"
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"
              />
            </label>
          </div>

          {loading && records.length === 0 ? (
            <div role="status" className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] text-center">
              <RefreshCw size={24} className="animate-spin text-blue-400" aria-hidden="true" />
              <p className="mt-4 text-sm font-medium text-slate-300">Loading image records</p>
              <p className="mt-1 text-xs text-slate-500">Connecting to the deployed images API.</p>
            </div>
          ) : error && records.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-rose-400/15 px-5 text-center">
              <AlertCircle size={25} className="text-rose-400" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-medium text-slate-200">Records could not be loaded</h3>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                Check the API connection and try refreshing. No sample records are displayed.
              </p>
            </div>
          ) : records.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-5 text-center">
              <ImageIcon size={28} className="text-slate-600" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-medium text-slate-300">No processed images yet</h3>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                When images are processed by your existing S3 and Lambda workflow, their records will appear here.
              </p>
            </div>
          ) : visibleRecords.length === 0 ? (
            <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-5 text-center">
              <Search size={24} className="text-slate-600" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-medium text-slate-300">No matching images</h3>
              <p className="mt-1 text-xs text-slate-500">Try another filename or processing status filter.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {visibleRecords.map((record, index) => (
                <ImageCard
                  key={`${record.image_key}-${record.processed_at}-${index}`}
                  record={record}
                  onInspect={setSelectedRecord}
                />
              ))}
            </div>
          )}
        </section>

        <footer className="flex flex-col items-center justify-between gap-2 py-7 text-center text-xs text-slate-600 sm:flex-row sm:text-left">
          <span>ImageFlow · Serverless image processing &amp; OCR</span>
          <span>{connectionLabel}</span>
        </footer>
      </main>

      <OcrDialog record={selectedRecord} onClose={() => setSelectedRecord(null)} />
      {uploadDialogOpen && (
        <ImageUploadDialog
          onClose={() => setUploadDialogOpen(false)}
          onRefresh={refreshForImage}
          onUpload={handleImageUpload}
        />
      )}
    </div>
  )
}

export default App
