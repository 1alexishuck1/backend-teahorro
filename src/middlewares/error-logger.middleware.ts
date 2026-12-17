import { NextFunction, Request, Response } from 'express';

export interface AppError extends Error {
  status?: number;
}

export function errorLoggerMiddleware(
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const status = err.status || 500;
  console.error(`[Error] ${req.method} ${req.originalUrl} -> ${status}:`, err.message);
  if (status >= 500 && process.env.NODE_ENV === 'development') {
    console.error(err.stack);
  }
  res.status(status).json({
    success: false,
    message: err.message || 'Error interno del servidor',
  });
}
