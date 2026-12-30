/**
 * The HTTP API. A few lines of our own instead of a library, which would be a
 * tenth of what a student downloads. XHR, because uploads report their progress.
 */

/** A request that failed. Without `response` the server was not reached. */
export class ApiError extends Error {
  constructor(readonly response?: { status: number; data: unknown }) {
    super(response ? `HTTP ${response.status}` : 'Network error')
  }
}

export const isApiError = (err: unknown): err is ApiError => err instanceof ApiError

interface Options {
  params?: Record<string, string | undefined>
  /** From 0 to 1. */
  onUploadProgress?: (progress: number) => void
}

let onUnauthorized = () => {}

/** The auth store registers itself here, which avoids an import cycle. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text // empty, or the page of a proxy
  }
}

// `any` like the answer of any HTTP client: callers name what they expect.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function request<T = any>(method: string, url: string, body?: unknown, { params, onUploadProgress }: Options = {}) {
  const query = new URLSearchParams(
    Object.entries(params ?? {}).filter((entry): entry is [string, string] => entry[1] !== undefined),
  ).toString()

  return new Promise<{ data: T }>((resolve, reject) => {
    // The login travels in an HttpOnly cookie, which the browser adds by itself.
    const xhr = new XMLHttpRequest()
    xhr.open(method, `/api${url}${query ? `?${query}` : ''}`)
    if (onUploadProgress) {
      xhr.upload.onprogress = (event) => event.lengthComputable && onUploadProgress(event.loaded / event.total)
    }
    xhr.onerror = () => reject(new ApiError())
    xhr.onload = () => {
      const { status } = xhr
      const data = parseBody(xhr.responseText)
      if (status >= 200 && status < 300) return resolve({ data: data as T })
      if (status === 401) onUnauthorized()
      reject(new ApiError({ status, data }))
    }

    if (body === undefined || body instanceof FormData) return xhr.send(body)
    xhr.setRequestHeader('Content-Type', 'application/json')
    xhr.send(JSON.stringify(body))
  })
}

const api = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get: <T = any>(url: string, options?: Options) => request<T>('GET', url, undefined, options),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  post: <T = any>(url: string, body?: unknown, options?: Options) => request<T>('POST', url, body, options),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  put: <T = any>(url: string, body?: unknown) => request<T>('PUT', url, body),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  patch: <T = any>(url: string, body?: unknown) => request<T>('PATCH', url, body),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete: <T = any>(url: string) => request<T>('DELETE', url),
}

export default api
