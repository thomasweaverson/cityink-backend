import type { FastifyInstance } from "fastify";
import { AppError } from "../../shared/errors/app-error.js";

function getStatusCode(error: unknown): number {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const statusCode = (error as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === "number") {
      return statusCode;
    }
  }
  return 500;
}

function getClientError(statusCode: number): { code: string; message: string } {
  switch (statusCode) {
    case 400:
      return { code: "BAD_REQUEST", message: "Invalid request" };
    case 404:
      return { code: "NOT_FOUND", message: "Resource not found" };
    case 413:
      return { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" };
    case 415:
      return { code: "UNSUPPORTED_MEDIA_TYPE", message: "Unsupported content type" };
    default:
      return { code: "REQUEST_ERROR", message: "Request could not be processed" };
  }
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      const payload: {
        error: { code: string; message: string; details?: unknown };
      } = {
        error: {
          code: error.code,
          message: error.message,
        },
      };

      if (error.details !== undefined) {
        payload.error.details = error.details;
      }

      return reply.code(error.statusCode).send(payload);
    }

    const statusCode = getStatusCode(error);

    if (statusCode >= 400 && statusCode < 500) {
      const clientError = getClientError(statusCode);
      return reply.code(statusCode).send({
        error: { code: clientError.code, message: clientError.message },
      });
    }

    request.log.error({ err: error }, "Unhandled server error");
    return reply.code(500).send({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
  });
}
