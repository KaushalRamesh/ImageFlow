import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  FileImage,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react'

const ACCEPTED_EXTENSIONS = /\.(jpe?g|png)$/i
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png'])

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function validateImage(file) {
  if (!ACCEPTED_EXTENSIONS.test(file.name)) {
    return 'Choose a JPG, JPEG, or PNG image.'
  }

  if (file.type && !ACCEPTED_TYPES.has(file.type)) {
    return 'The selected file type does not match a supported image format.'
  }

  return ''
}

function ImageUploadDialog({ onClose, onRefresh, onUpload }) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [validationError, setValidationError] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [uploadState, setUploadState] = useState('idle')
  const [progress, setProgress] = useState(0)
  const [uploadPhase, setUploadPhase] = useState('')
  const [imageKey, setImageKey] = useState('')
  const [processingRecord, setProcessingRecord] = useState(null)
  const [pollingError, setPollingError] = useState('')
  const [refreshingResult, setRefreshingResult] = useState(false)
  const uploadLock = useRef(false)
  const uploadBusy = uploadState === 'uploading' || uploadState === 'processing'

  useEffect(() => {
    if (!previewUrl) return undefined
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !uploadBusy) onClose()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, uploadBusy])

  function chooseFile(file) {
    if (uploadLock.current) return

    setValidationError('')
    setUploadError('')
    setUploadState('idle')
    setProgress(0)

    if (!file) return

    const error = validateImage(file)
    if (error) {
      setSelectedFile(null)
      setPreviewUrl('')
      setValidationError(error)
      return
    }

    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragging(false)
    const [file] = event.dataTransfer.files
    chooseFile(file)
  }

  function clearSelection() {
    if (uploadLock.current) return

    setSelectedFile(null)
    setPreviewUrl('')
    setValidationError('')
    setUploadError('')
    setUploadState('idle')
    setProgress(0)
  }

  async function handleUpload() {
    if (!selectedFile || !onUpload || uploadLock.current) return

    uploadLock.current = true
    setUploadState('uploading')
    setUploadError('')
    setProgress(0)
    setUploadPhase('Requesting a secure upload URL')
    setImageKey('')
    setProcessingRecord(null)
    setPollingError('')

    try {
      const result = await onUpload(
        selectedFile,
        setProgress,
        (uploadedImageKey) => {
          setImageKey(uploadedImageKey)
          setProgress(100)
          setUploadState('processing')
        },
        setPollingError,
        setUploadPhase,
      )

      if (result.record) {
        setProcessingRecord(result.record)
        setUploadState('processed')
      } else {
        setUploadState('pending')
      }
    } catch (error) {
      setUploadState('error')
      setUploadError(error instanceof Error ? error.message : 'The image could not be uploaded.')
    } finally {
      uploadLock.current = false
    }
  }

  async function handleRefreshResult() {
    if (!imageKey || !onRefresh || refreshingResult) return

    setRefreshingResult(true)
    setPollingError('')
    try {
      const record = await onRefresh(imageKey)
      if (record) {
        setProcessingRecord(record)
        setUploadState('processed')
      } else {
        setUploadState('pending')
      }
    } catch (error) {
      setPollingError(error instanceof Error ? error.message : 'Could not refresh the processing result.')
    } finally {
      setRefreshingResult(false)
    }
  }

  return (
    <div
      className="upload-dialog-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && uploadState !== 'uploading') onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-dialog-title"
        className="upload-dialog my-auto w-full max-w-2xl rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-blue-400">Add to your pipeline</p>
            <h2 id="upload-dialog-title" className="mt-2 text-xl font-semibold text-white">
              Upload an image
            </h2>
            <p className="mt-1 text-sm text-slate-400">Choose a JPG, JPEG, or PNG image from your device.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploadState === 'uploading'}
            aria-label="Close upload dialog"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <label
          htmlFor="image-upload-input"
          onDragOver={(event) => {
            event.preventDefault()
            if (!uploadBusy) setDragging(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false)
          }}
          onDrop={handleDrop}
          className={`upload-dropzone mt-6 flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed px-5 py-7 text-center transition ${
            uploadBusy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
          } ${
            dragging
              ? 'border-blue-400 bg-blue-400/[0.08]'
              : 'border-white/[0.13] bg-[#0b1120] hover:border-blue-400/50 hover:bg-blue-400/[0.03]'
          }`}
        >
          <span className="rounded-xl bg-blue-400/10 p-3 text-blue-300">
            <CloudUpload size={23} aria-hidden="true" />
          </span>
          <span className="mt-3 text-sm font-medium text-slate-200">
            Drop an image here or <span className="text-blue-300">browse files</span>
          </span>
          <span className="mt-1.5 text-xs text-slate-500">JPG, JPEG, or PNG</span>
          <input
            id="image-upload-input"
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            disabled={uploadBusy}
            className="sr-only"
            onChange={(event) => {
              chooseFile(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </label>

        {validationError && (
          <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-rose-300">
            <AlertCircle size={16} aria-hidden="true" />
            {validationError}
          </p>
        )}

        {selectedFile && (
          <div className="selected-upload-file mt-4 flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0d1423] p-3 sm:flex-row sm:items-center">
            <div className="flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#080d17] sm:h-20 sm:w-28">
              {previewUrl
                ? <img src={previewUrl} alt={`Preview of ${selectedFile.name}`} className="h-full w-full object-contain" />
                : <ImageIcon size={24} className="text-slate-600" aria-hidden="true" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-all text-sm font-medium text-slate-200">{selectedFile.name}</p>
              <p className="mt-1 text-xs text-slate-500">{formatFileSize(selectedFile.size)}</p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 size={14} aria-hidden="true" />
                Image selected
              </p>
            </div>
            <button
              type="button"
              onClick={clearSelection}
              disabled={uploadBusy}
              aria-label="Remove selected image"
              className="self-end rounded-lg p-2 text-slate-500 transition hover:bg-white/[0.06] hover:text-rose-300 disabled:opacity-40 sm:self-center"
            >
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        )}

        {uploadState === 'uploading' && (
          <div className="mt-4" role="status" aria-live="polite">
            <div className="mb-2 flex justify-between text-xs text-slate-400">
              <span>{uploadPhase}</span>
              {uploadPhase === 'Uploading image to S3' && <span>{progress}%</span>}
            </div>
            {uploadPhase === 'Uploading image to S3' && (
              <div
                className="h-2 overflow-hidden rounded-full bg-white/[0.08]"
                role="progressbar"
                aria-label="Image upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
              >
                <div className="h-full rounded-full bg-blue-500 transition-[width]" style={{ width: `${progress}%` }} />
              </div>
            )}
          </div>
        )}

        {(uploadState === 'processing' || uploadState === 'processed' || uploadState === 'pending') && (
          <div role="status" className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] p-3.5 text-sm text-emerald-200">
            {uploadState === 'processing'
              ? <RefreshCw size={17} className="mt-0.5 shrink-0 animate-spin" aria-hidden="true" />
              : <CheckCircle2 size={17} className="mt-0.5 shrink-0" aria-hidden="true" />}
            <div>
              <p className="font-medium">
                {uploadState === 'processing'
                  ? 'Upload successful — processing image'
                  : uploadState === 'processed'
                    ? 'Processing result received'
                    : 'Image uploaded, but processing is still pending.'}
              </p>
              {imageKey && <p className="mt-1 break-all font-mono text-xs text-emerald-200/60">{imageKey}</p>}
              {uploadState === 'processing' && (
                <p className="mt-1 text-xs text-emerald-200/70">{uploadPhase}.</p>
              )}
              {uploadState === 'pending' && (
                <p className="mt-1 text-xs text-emerald-200/70">The image was uploaded to S3, but no matching record appeared before polling timed out. Check again later.</p>
              )}
            </div>
          </div>
        )}

        {processingRecord && (
          <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0d1423]">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">AWS processing result</p>
                <p className="mt-1 break-all text-xs text-slate-400">{processingRecord.image_key}</p>
              </div>
              <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide ${
                processingRecord.status.trim().toUpperCase() === 'SUCCESS'
                  ? 'border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-300'
                  : processingRecord.status.trim().toUpperCase() === 'OCR_FAILED'
                    ? 'border-rose-400/20 bg-rose-400/[0.08] text-rose-300'
                    : 'border-slate-400/15 bg-slate-400/[0.06] text-slate-300'
              }`}>
                {processingRecord.status || 'UNKNOWN'}
              </span>
            </div>
            {processingRecord.thumbnail_url && (
              <img
                src={processingRecord.thumbnail_url}
                alt="Generated thumbnail for uploaded image"
                referrerPolicy="no-referrer"
                className="max-h-56 w-full bg-[#080d17] object-contain"
              />
            )}
            <div className="p-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Extracted OCR text</p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-300">
                {processingRecord.extracted_text || 'No OCR text was returned for this image.'}
              </pre>
              {processingRecord.status.trim().toUpperCase() === 'OCR_FAILED' && (
                <p className="mt-3 text-xs text-rose-300">OCR processing failed for this image. The record above is the status returned by AWS.</p>
              )}
            </div>
          </div>
        )}

        {pollingError && (
          <p role="alert" className="mt-3 text-xs leading-relaxed text-amber-300">
            Could not check processing status: {pollingError}
          </p>
        )}

        {uploadError && (
          <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-3.5 text-sm text-rose-200">
            <AlertCircle size={17} className="mt-0.5 shrink-0 text-rose-300" aria-hidden="true" />
            <span>{uploadError}</span>
          </p>
        )}

        <div className="mt-5 flex flex-col-reverse gap-3 border-t border-white/[0.07] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="inline-flex items-center gap-2 text-xs text-slate-500">
            <FileImage size={15} aria-hidden="true" />
            Uploads go to the existing <code className="text-slate-400">uploads/</code> pipeline.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {(uploadState === 'processed' || uploadState === 'pending') && (
              <button
                type="button"
                onClick={handleRefreshResult}
                disabled={refreshingResult}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/[0.05] disabled:opacity-50"
              >
                <RefreshCw size={15} className={refreshingResult ? 'animate-spin' : ''} aria-hidden="true" />
                {refreshingResult ? 'Checking...' : 'Refresh result'}
              </button>
            )}
            <button
              type="button"
              onClick={handleUpload}
              disabled={!selectedFile || uploadBusy || uploadState === 'processed' || uploadState === 'pending'}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {uploadBusy && <RefreshCw size={15} className="animate-spin" aria-hidden="true" />}
              {uploadState === 'pending' || uploadState === 'processed'
                ? 'Image uploaded'
                : uploadState === 'error'
                  ? 'Try again'
                  : 'Upload image'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

export default ImageUploadDialog
