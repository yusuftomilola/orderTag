import { QueryFailedError } from 'typeorm';

export function isUniqueViolation(e: unknown, constraint?: string): boolean {
  if (!(e instanceof QueryFailedError)) return false;
  const error = e.driverError as { code?: string; constraint?: string };
  return error.code === '23505' && (!constraint || error.constraint === constraint);
}
