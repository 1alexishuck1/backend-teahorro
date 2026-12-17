import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodSchema } from 'zod';
import { sanitizeBodyStrings } from '../utils/sanitize';

export const validate =
  (schema: ZodSchema) => (req: Request, res: Response, next: NextFunction) => {
    try {
      const validData = schema.parse(req.body);
      req.body = sanitizeBodyStrings(validData);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors
          .map((e) => `${e.path.join('.') || 'campo'}: ${e.message}`)
          .join(' | ');
        res.status(400).json({
          success: false,
          message: `Error de validación: ${details}`,
          errors: error.errors,
        });
        return;
      }
      next(error);
    }
  };

export const validateQuery =
  (schema: ZodSchema) => (req: Request, res: Response, next: NextFunction) => {
    try {
      req.query = schema.parse(req.query);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors
          .map((e) => `${e.path.join('.') || 'campo'}: ${e.message}`)
          .join(' | ');
        res.status(400).json({
          success: false,
          message: `Error de validación: ${details}`,
          errors: error.errors,
        });
        return;
      }
      next(error);
    }
  };
