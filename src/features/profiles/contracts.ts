import { z } from 'zod';
import { AVATARS, maskDisplayName } from './identity';

/** The real name is only used to build the masked form ("M**** O****"); it is never stored. */
export const profileInput = z.strictObject({
  displayName: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\p{N} .’'*-]+$/u).transform(maskDisplayName),
  departmentId: z.string().min(1).max(128).nullable().optional(),
  avatar: z.enum(AVATARS).optional(),
});
export const profilePatch = profileInput.partial().refine(data => Object.keys(data).length > 0);
