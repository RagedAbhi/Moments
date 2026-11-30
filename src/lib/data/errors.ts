export type DataErrorCode =
  | "USERNAME_TAKEN"
  | "USERNAME_UNAVAILABLE"
  | "INVALID_FULL_NAME"
  | "INVALID_USERNAME"
  | "INVALID_DISPLAY_NAME"
  | "INVALID_PASSWORD"
  | "INVALID_CREDENTIALS"
  | "THROTTLED"
  | "INVALID_MOMENT"
  | "MOMENT_EXISTS"
  | "MOMENT_EMPTY"
  | "INVALID_KEEPSAKE"
  | "MISSING_OBJECT"
  | "INVALID_CURSOR"
  | "NOT_A_FRIEND"
  | "ALREADY_FRIENDS"
  | "NO_SUCH_REQUEST"
  | "INVALID_ECHO"
  | "INVALID_MENTION"
  | "NOT_COMPANION"
  | "CANNOT_ADD_ECHO"
  | "CANNOT_LIKE"
  | "ECHO_LIMIT"
  | "ECHO_EXISTS"
  | "WRONG_PASSWORD"
  | "INVALID_EMAIL"
  | "EMAIL_TAKEN"
  | "TOKEN_INVALID"
  | "TOKEN_EXPIRED"
  | "INVITE_INVALID"
  | "INVITE_USED"
  | "INVITE_CANCELLED"
  | "INVITE_EXPIRED"
  | "TOO_MANY_SIGNUPS"
  | "INVITE_LIMIT"
  | "INVITE_EMAIL_LIMIT"
  | "INVITE_ALREADY_SENT"
  | "INVITE_EMAIL_EXISTS"
  | "INVITE_MAIL_FAILED"
  | "BAD_RESERVATION"
  | "RESERVATION_USER_MISMATCH"
  | "PHOTO_MISSING"
  | "NOT_RESTORABLE"
  | "ALREADY_DELETED"
  | "INVALID_DATE"
  | "INVALID_INPUT"
  | "AUDIT_FAILED"
  | "ALREADY_DONE"
  | "BEING_ERASED"
  | "HOLDS_ACTIVE"
  | "LIMIT_REACHED"
  | "TOO_LARGE"
  | "NOT_FOUND";

/**
 * The one error shape the domain functions throw. Server Actions catch it and map
 * `code` to a message next to the right field; they never show `message` raw.
 */
export class DataError extends Error {
  readonly code: DataErrorCode;

  constructor(code: DataErrorCode, message?: string) {
    super(message ?? code);
    this.name = "DataError";
    this.code = code;
  }
}

export function isDataError(
  error: unknown,
  code?: DataErrorCode,
): error is DataError {
  return (
    error instanceof DataError && (code === undefined || error.code === code)
  );
}
