import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => void | Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function mapSqliteError(err: Error): ApiError | null {
  const msg = err.message ?? '';

  if (msg.includes('UNIQUE constraint failed')) {
    return new ApiError(
      409,
      'UNIQUE_CONSTRAINT',
      'Registro duplicado: ja existe um item com este identificador unico.'
    );
  }
  if (msg.includes('FOREIGN KEY constraint failed')) {
    return new ApiError(
      409,
      'FOREIGN_KEY_CONSTRAINT',
      'Integridade referencial violada: registro vinculado inexistente ou em uso.'
    );
  }
  if (msg.includes('CHECK constraint failed')) {
    return new ApiError(
      422,
      'CHECK_CONSTRAINT',
      'Valor invalido para as regras de integridade do banco de dados.'
    );
  }
  if (msg.includes('RULE_VERSION_LOCKED')) {
    return new ApiError(
      409,
      'RULE_VERSION_LOCKED',
      'Esta versao de regras esta travada e nao pode ser editada. Crie uma nova versao referenciando supersedes_version_id.'
    );
  }
  if (msg.includes('POSITION_MODALITY_MISMATCH')) {
    return new ApiError(
      422,
      'POSITION_MODALITY_MISMATCH',
      'A posicao informada nao pertence a modalidade deste elenco.'
    );
  }
  if (msg.includes('MATCH_MODALITY_MISMATCH')) {
    return new ApiError(
      422,
      'MATCH_MODALITY_MISMATCH',
      'A modalidade da partida precisa ser identica a modalidade da competicao.'
    );
  }
  if (msg.includes('AUDIT_LOG_IMMUTABLE')) {
    return new ApiError(403, 'AUDIT_LOG_IMMUTABLE', 'O historico de auditoria e imutavel.');
  }
  return null;
}

export function errorMiddleware(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err && typeof err === 'object') {
    const e = err as { type?: string; status?: number; statusCode?: number };
    if (e.type === 'entity.too.large' || e.status === 413 || e.statusCode === 413) {
      res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'O corpo da requisicao excede o limite maximo permitido.',
        },
      });
      return;
    }
    if (e.type === 'entity.parse.failed' || (err instanceof SyntaxError && e.status === 400)) {
      res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Corpo JSON invalido ou malformado.',
        },
      });
      return;
    }
  }

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Os dados enviados nao passaram na validacao.',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof Error) {
    const mapped = mapSqliteError(err);
    if (mapped) {
      res.status(mapped.statusCode).json({
        error: {
          code: mapped.code,
          message: mapped.message,
        },
      });
      return;
    }
    console.error('[KnightLeagueCore] Unexpected error:', err.name);
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Erro interno no servidor Knight League Core.',
    },
  });
}
