/**
 * KIIT SocietyDex — Structured JSON Error Formatter & REST Response Helpers
 */

export type HttpErrorStatus = 400 | 401 | 403 | 404 | 405 | 429 | 500;

export interface StructuredErrorPayload {
  error: true;
  message: string;
  code: string;
}

export class ApiError extends Error {
  public readonly status: HttpErrorStatus;
  public readonly code: string;

  constructor(status: HttpErrorStatus, message: string, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  static badRequest(message = 'Invalid request parameters.', code = 'BAD_REQUEST'): ApiError {
    return new ApiError(400, message, code);
  }

  static unauthorized(message = 'Authentication required.', code = 'UNAUTHORIZED'): ApiError {
    return new ApiError(401, message, code);
  }

  static forbidden(message = 'Access denied.', code = 'FORBIDDEN'): ApiError {
    return new ApiError(403, message, code);
  }

  static notFound(message = 'Requested resource was not found.', code = 'NOT_FOUND'): ApiError {
    return new ApiError(404, message, code);
  }

  static methodNotAllowed(
    message = 'HTTP method not allowed on this endpoint.',
    code = 'METHOD_NOT_ALLOWED'
  ): ApiError {
    return new ApiError(405, message, code);
  }

  static tooManyRequests(
    message = 'Rate limit exceeded. Please try again later.',
    code = 'RATE_LIMIT_EXCEEDED'
  ): ApiError {
    return new ApiError(429, message, code);
  }

  static internal(
    message = 'An unexpected internal server error occurred.',
    code = 'INTERNAL_SERVER_ERROR'
  ): ApiError {
    return new ApiError(500, message, code);
  }
}

export function formatErrorResponse(
  err: unknown,
  extraHeaders: Record<string, string> = {}
): Response {
  let status: HttpErrorStatus = 500;
  let payload: StructuredErrorPayload = {
    error: true,
    message: 'An unexpected internal server error occurred.',
    code: 'INTERNAL_SERVER_ERROR',
  };

  if (err instanceof ApiError) {
    status = err.status;
    payload = {
      error: true,
      message: err.message,
      code: err.code,
    };
  } else if (err instanceof SyntaxError) {
    status = 400;
    payload = {
      error: true,
      message: 'Malformed JSON request body.',
      code: 'INVALID_JSON',
    };
  }

  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}
