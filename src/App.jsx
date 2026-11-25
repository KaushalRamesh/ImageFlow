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
import './App.css'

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
    <article className="stat-card">
      <div className="stat-card-top">
        <p className="stat-label">{label}</p>
        <span className={`stat-icon ${tone}`}>
          <Icon size={19} aria-hidden="true" />
        </span>
      </div>
      <p className="stat-value">{value}</p>
      <p className="stat-detail">{detail}</p>
    </article>
  )
}

function PipelineOverview() {
  return (
    <section className="pipeline-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">System map</p>
          <h2>Processing pipeline</h2>
          <p>From S3 upload to searchable OCR results.</p>
        </div>
        <span className="workflow-status"><span />Existing AWS pipeline</span>
      </div>

      <ol className="process-steps">
        {PIPELINE_STEPS.map((step, index) => (
          <li key={step.number} className="process-step">
            <div className="process-step-top">
              <span className="process-step-number">{step.number}</span>
              {index < PIPELINE_STEPS.length - 1 && (
                <ArrowRight className="process-step-arrow" size={14} aria-hidden="true" />
              )}
            </div>
            <h3>{step.title}</h3>
            <p>{step.service}</p>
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
      <div className="image-thumbnail-fallback">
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
      className="image-thumbnail"
    />
  )
}

function ImageCard({ record, onInspect }) {
  const filename = getFilename(record.image_key)
  const status = record.status.trim().toUpperCase()
  const isSuccess = status === 'SUCCESS'
  const isFailed = status === 'OCR_FAILED'
  const statusStyle = isSuccess ? 'status-success' : isFailed ? 'status-failed' : 'status-other'
  const preview = record.extracted_text.trim()

  return (
    <article className="image-card">
      <ImageThumbnail src={record.thumbnail_url} filename={filename} />
      <div className="image-card-body">
        <div className="image-card-heading">
          <h3 title={filename}>
            {filename}
          </h3>
          <span className={`image-status ${statusStyle}`}>
            {status || 'UNKNOWN'}
          </span>
        </div>
        <p className="image-processed-at">{formatTimestamp(record.processed_at)}</p>
        <div className="image-card-ocr">
          <p className="image-card-ocr-label">Extracted text</p>
          <p className="image-card-ocr-text">
            {preview || 'No text was extracted for this image.'}
          </p>
          <button
            type="button"
            onClick={() => onInspect(record)}
            className="inspect-text-button"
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
    <div className="imageflow-shell min-h-screen">
      <aside className="dashboard-sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <ImageIcon size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="brand-name">ImageFlow</p>
            <p className="brand-caption">IMAGE PROCESSING</p>
          </div>
        </div>

        <p className="nav-caption">Workspace</p>
        <nav aria-label="Main navigation" className="sidebar-nav">
          <a
            href="#overview"
            className="sidebar-link active"
            aria-current="page"
          >
            <LayoutDashboard size={18} aria-hidden="true" />
            Dashboard
          </a>
          <a href="#processed-images" className="sidebar-link">
            <ImageIcon size={18} aria-hidden="true" />
            Processed images
          </a>
          <a href="#pipeline" className="sidebar-link">
            <FileText size={18} aria-hidden="true" />
            Pipeline
          </a>
        </nav>

        <div className="sidebar-connection">
          <div className="sidebar-connection-title">
            {error
              ? <AlertCircle size={16} className="text-rose-400" aria-hidden="true" />
              : <Activity size={16} className={loading ? 'text-amber-300' : 'text-emerald-400'} aria-hidden="true" />}
            <span>{connectionLabel}</span>
          </div>
          <p>
            Records are loaded from your deployed API in ap-south-1.
          </p>
        </div>
      </aside>

      <main id="overview" className="dashboard-main">
        <header className="page-header">
          <div>
            <p className="page-kicker">Workspace <span>/</span> Overview</p>
            <h1>Image processing</h1>
            <p className="page-subtitle">A clear view of your image and OCR pipeline.</p>
          </div>
          <div className="page-actions">
            <button
              type="button"
              onClick={() => setUploadDialogOpen(true)}
              className="primary-action"
            >
              <CloudUpload size={17} aria-hidden="true" />
              Upload image
            </button>
            <p>JPG, PNG · Processed in AWS</p>
          </div>
        </header>

        {error && (
          <div role="alert" className="dashboard-alert">
            <AlertCircle className="mt-0.5 shrink-0 text-rose-400" size={17} aria-hidden="true" />
            <div>
              <p className="font-medium">Could not refresh image records</p>
              <p>{error}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadRecords()}
              className="alert-retry"
            >
              Try again
            </button>
          </div>
        )}

        <section aria-label="Image processing statistics" className="stat-grid">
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

        <section id="pipeline" className="pipeline-section">
          <PipelineOverview />
        </section>

        <section id="processed-images" className="records-panel">
          <div className="records-heading">
            <div>
              <p className="eyebrow">Library</p>
              <h2>Processed images</h2>
              <p>Images and OCR results returned by your AWS backend.</p>
              {lastUpdated && (
                <p className="last-updated">
                  Last updated {formatTimestamp(lastUpdated.toISOString())}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadRecords()}
              disabled={loading}
              className="refresh-action"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              {loading ? 'Refreshing' : 'Refresh'}
            </button>
          </div>

          <div className="records-toolbar">
            <div role="group" aria-label="Filter images by processing status" className="filter-tabs">
              {FILTERS.map((filter) => (
                <button
                  type="button"
                  key={filter.value}
                  aria-pressed={statusFilter === filter.value}
                  onClick={() => setStatusFilter(filter.value)}
                  className={`filter-tab ${
                    statusFilter === filter.value
                      ? 'selected'
                      : ''
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <label className="search-control">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search filenames..."
                aria-label="Search image filenames"
                className="search-input"
              />
            </label>
          </div>

          {loading && records.length === 0 ? (
            <div role="status" className="records-empty">
              <RefreshCw size={24} className="animate-spin text-blue-400" aria-hidden="true" />
              <p>Loading image records</p>
              <span>Connecting to the deployed images API.</span>
            </div>
          ) : error && records.length === 0 ? (
            <div className="records-empty">
              <AlertCircle size={25} className="text-rose-400" aria-hidden="true" />
              <h3>Records could not be loaded</h3>
              <p>
                Check the API connection and try refreshing. No sample records are displayed.
              </p>
            </div>
          ) : records.length === 0 ? (
            <div className="records-empty">
              <ImageIcon size={28} className="text-slate-600" aria-hidden="true" />
              <h3>No processed images yet</h3>
              <p>
                When images are processed by your existing S3 and Lambda workflow, their records will appear here.
              </p>
            </div>
          ) : visibleRecords.length === 0 ? (
            <div className="records-empty compact">
              <Search size={24} className="text-slate-600" aria-hidden="true" />
              <h3>No matching images</h3>
              <p>Try another filename or processing status filter.</p>
            </div>
          ) : (
            <div className="image-grid">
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

        <footer className="dashboard-footer">
          <span>ImageFlow <i>·</i> Serverless image processing &amp; OCR</span>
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
