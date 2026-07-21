import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
    public readonly code = "BAD_REQUEST",
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toErrorResponse(error: unknown) {
  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    const first = details[0]?.message;
    return Response.json(
      {
        error: first ? `提交的数据不符合要求：${first}` : "提交的数据不符合要求",
        code: "VALIDATION_ERROR",
        details,
      },
      { status: 400 },
    );
  }

  if (error instanceof AppError) {
    return Response.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.status },
    );
  }

  return Response.json(
    { error: "服务器暂时无法处理该请求", code: "INTERNAL_ERROR" },
    { status: 500 },
  );
}

export function hasErrorCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}
