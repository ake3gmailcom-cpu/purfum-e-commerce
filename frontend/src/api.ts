export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new ApiError('The AUREL service is unavailable. Try again when the API is online.', 0)
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json')
    ? await response.json() as { error?: string } & T
    : undefined
  if (!response.ok) {
    throw new ApiError(
      payload?.error ??
        (response.status >= 500
          ? 'The AUREL API is unavailable. Try again when the service is restored.'
          : `The request failed (${response.status}).`),
      response.status,
    )
  }
  return payload as T
}
