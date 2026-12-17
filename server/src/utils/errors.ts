export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly exposeDetails: boolean;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
    exposeDetails = false
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.exposeDetails = exposeDetails;
  }
}

export function badRequest(message: string, code = 'BAD_REQUEST', details?: unknown) {
  return new AppError(400, code, message, details, true);
}

export function unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
  return new AppError(401, code, message);
}

export function forbidden(message = 'You do not have permission to perform this action', code = 'FORBIDDEN') {
  return new AppError(403, code, message);
}

export function notFound(message = 'Resource not found', code = 'NOT_FOUND') {
  return new AppError(404, code, message);
}

export function conflict(message: string, code = 'CONFLICT', details?: unknown) {
  return new AppError(409, code, message, details, true);
}

export function unprocessable(message: string, code = 'VALIDATION_ERROR', details?: unknown) {
  return new AppError(422, code, message, details, true);
}

export function serviceUnavailable(message: string, code = 'SERVICE_UNAVAILABLE', details?: unknown) {
  return new AppError(503, code, message, details, true);
}

export function rateLimited(message: string, code = 'RATE_LIMITED', details?: unknown) {
  return new AppError(429, code, message, details, true);
}
