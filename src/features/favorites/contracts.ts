import { z } from 'zod';

export const setFavoriteSchema = z.strictObject({ favorite: z.boolean() });
