export interface ApiResponse<T = any> {
  success: boolean;
  message: string;
  data: T;
  error_code?: string;
}

export interface PaginatedData<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

/**
 * Typed domain error thrown by API infrastructure adapters when a response fails
 * business validation (`success === false`). Carries an i18n `fallbackKey` so
 * infrastructure modules remain decoupled from Vue/Pinia/i18n while application
 * layers can localize empty server messages.
 */
export class ApiError extends Error {
  readonly fallbackKey: string;
  readonly hasServerMessage: boolean;
  readonly errorCode?: string;

  constructor(
    serverMessage: string | undefined | null,
    fallbackKey: string = 'common.operation_failed',
    errorCode?: string
  ) {
    const trimmed = typeof serverMessage === 'string' ? serverMessage.trim() : '';
    super(trimmed || fallbackKey);
    this.name = 'ApiError';
    this.fallbackKey = fallbackKey;
    this.hasServerMessage = trimmed.length > 0;
    this.errorCode = errorCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Resolves a user-facing error message from an unknown thrown value.
 * Preserves explicit server messages, translates `ApiError.fallbackKey` when the
 * server omitted a message, and falls back to `t(defaultFallbackKey)` otherwise.
 */
export function resolveApiErrorMessage(
  err: unknown,
  t: (key: string) => string,
  defaultFallbackKey: string = 'common.operation_failed'
): string {
  if (err instanceof ApiError) {
    return err.hasServerMessage ? err.message : t(err.fallbackKey || defaultFallbackKey);
  }
  if (err instanceof Error) {
    const trimmed = err.message.trim();
    if (trimmed) {
      return trimmed;
    }
  } else if (typeof err === 'object' && err !== null && 'message' in err) {
    const rawMessage = (err as { message?: unknown }).message;
    if (typeof rawMessage === 'string') {
      const trimmed = rawMessage.trim();
      if (trimmed) {
        return trimmed;
      }
    }
  }
  return t(defaultFallbackKey);
}
