/** Every rule violation a caller can cause. Each code maps to one HTTP status. */
const STATUS = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  NAME_TAKEN: 409,
  ALLERGEN_CONFLICT: 422,
  DIET_CONFLICT: 422,
  RESTAURANT_CLOSED: 422,
  CART_RESTAURANT_CONFLICT: 409,
  CART_EMPTY: 422,
  OUT_OF_DELIVERY_AREA: 422,
  CONFIRMATION_INVALID: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_USED: 409,
  CART_CHANGED: 409,
  CANNOT_CANCEL: 409,
  TOO_MANY_ATTEMPTS: 429,
  MODEL_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof STATUS;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }

  get status(): number {
    return STATUS[this.code];
  }
}

/** The error as something the caller can act on, or null if it is a bug of ours. */
export function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  // Postgres cannot store the character U+0000, which people who test inputs like to send.
  if ((error as { code?: unknown } | null)?.code === "22021") {
    return new AppError("INVALID_INPUT", "The text contains a character that cannot be stored.");
  }
  return null;
}
