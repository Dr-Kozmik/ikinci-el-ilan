import { z } from 'zod';

export const profileInput = z.strictObject({
  displayName: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\p{N} .’'-]+$/u),
  departmentId: z.string().min(1).max(128).nullable().optional(),
});
export const profilePatch = profileInput.partial().refine(data => Object.keys(data).length > 0);
