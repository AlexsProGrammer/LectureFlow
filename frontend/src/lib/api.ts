import axios from 'axios'

// The login travels in an HttpOnly cookie, which the browser adds by itself.
const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
})

let onUnauthorized = () => {}

/** The auth store registers itself here, which avoids an import cycle. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) onUnauthorized()
    return Promise.reject(error)
  },
)

export default api
