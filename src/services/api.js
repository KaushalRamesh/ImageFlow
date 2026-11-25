const API_BASE_URL = 'https://u1bqxbku35.execute-api.ap-south-1.amazonaws.com'
const IMAGES_ENDPOINT = `${API_BASE_URL}/images`
const UPLOAD_URL_ENDPOINT = `${API_BASE_URL}/upload-url`
const POLL_INTERVAL_MS = 3000
const PROCESSING_TIMEOUT_MS = 120000

let pendingRequest

function getImageContentType(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  const expectedType = extension === 'png'
    ? 'image/png'
    : extension === 'jpg' || extension === 'jpeg'
      ? 'image/jpeg'
      : ''

  if (!expectedType || (file.type && file.type !== expectedType)) {
    throw new Error('Choose a JPG, JPEG, or PNG image with a matching file type.')
  }

  return file.type || expectedType
}

export function fetchImageRecords() {
  if (!pendingRequest) {
    pendingRequest = fetch(IMAGES_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`The images API responded with status ${response.status}.`)
        }

        let records
        try {
          records = await response.json()
        } catch {
          throw new Error('The images API returned an invalid response.')
        }

        if (!Array.isArray(records)) {
          throw new Error('The images API returned an unexpected response.')
        }

        return records.map((record, index) => {
          if (!record || typeof record !== 'object' || Array.isArray(record)) {
            throw new Error(`Image record ${index + 1} has an invalid format.`)
          }

          return {
            image_key: typeof record.image_key === 'string' ? record.image_key : '',
            thumbnail_key: typeof record.thumbnail_key === 'string' ? record.thumbnail_key : '',
            thumbnail_url: typeof record.thumbnail_url === 'string' ? record.thumbnail_url : '',
            extracted_text: typeof record.extracted_text === 'string' ? record.extracted_text : '',
            status: typeof record.status === 'string' ? record.status : '',
            processed_at: typeof record.processed_at === 'string' ? record.processed_at : '',
            bucket_name: typeof record.bucket_name === 'string' ? record.bucket_name : '',
          }
        })
      })
      .finally(() => {
        pendingRequest = undefined
      })
  }

  return pendingRequest
}

async function requestPresignedUpload(file, contentType) {
  let response
  try {
    response = await fetch(UPLOAD_URL_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: file.name,
        content_type: contentType,
      }),
    })
  } catch {
    throw new Error('Could not reach the upload URL service. Check the connection and try again.')
  }

  if (!response.ok) {
    throw new Error(`The upload URL service responded with status ${response.status}.`)
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('The upload URL service returned an invalid response.')
  }

  if (
    !result
    || typeof result.upload_url !== 'string'
    || typeof result.image_key !== 'string'
    || !result.image_key.startsWith('uploads/')
  ) {
    throw new Error('The upload URL service returned incomplete upload details.')
  }

  let uploadUrl
  try {
    uploadUrl = new URL(result.upload_url)
  } catch {
    throw new Error('The upload URL service returned an invalid upload URL.')
  }

  if (uploadUrl.protocol !== 'https:') {
    throw new Error('The upload URL service returned an insecure upload URL.')
  }

  return { uploadUrl: result.upload_url, imageKey: result.image_key }
}

function putFileToS3(uploadUrl, file, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', uploadUrl)
    request.setRequestHeader('Content-Type', contentType)

    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
      }
    })

    request.addEventListener('load', () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100)
        resolve()
      } else if (request.status === 403) {
        reject(new Error('S3 rejected the upload. The pre-signed URL may have expired; try uploading again for a fresh URL.'))
      } else {
        reject(new Error(`S3 upload failed with status ${request.status}. Please try again.`))
      }
    })

    request.addEventListener('error', () => {
      reject(new Error('The connection to S3 failed. Check the bucket CORS settings and try again.'))
    })

    request.addEventListener('abort', () => {
      reject(new Error('The upload was cancelled before it completed.'))
    })

    request.send(file)
  })
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function waitForProcessedRecord(imageKey, onRecords, onPollingError) {
  const deadline = Date.now() + PROCESSING_TIMEOUT_MS
  let lastError = ''

  while (Date.now() < deadline) {
    try {
      const records = await fetchImageRecords()
      onRecords(records)
      onPollingError('')
      const record = records.find((item) => item.image_key === imageKey)
      if (record) return { record, timedOut: false, lastError: '' }
      lastError = ''
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'The processed records API could not be reached.'
      onPollingError(lastError)
    }

    const remaining = deadline - Date.now()
    if (remaining > 0) await wait(Math.min(POLL_INTERVAL_MS, remaining))
  }

  return { record: null, timedOut: true, lastError }
}

export async function uploadImageAndWait(file, onProgress, onUploaded, onRecords, onPollingError, onPhase) {
  const contentType = getImageContentType(file)
  onPhase('Requesting a secure upload URL')
  const { uploadUrl, imageKey } = await requestPresignedUpload(file, contentType)
  onPhase('Uploading image to S3')
  await putFileToS3(uploadUrl, file, contentType, onProgress)

  onUploaded(imageKey)
  onPhase('Waiting for Lambda and OCR processing')

  const processing = await waitForProcessedRecord(imageKey, onRecords, onPollingError)
  return { imageKey, ...processing }
}
