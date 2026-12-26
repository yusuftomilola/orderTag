import { z } from 'zod';

export const signedSchema = z.object({ signedXdr: z.string().min(1).max(50_000) });
