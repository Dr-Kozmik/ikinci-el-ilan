import { createProfile, getProfile, updateProfile } from '@/features/profiles/service';
import { api, checkOrigin, jsonBody } from '@/lib/http';

export function GET(request: Request) {
  return api(() => getProfile(request.headers));
}
export function POST(request: Request) {
  return api(async () => {
    checkOrigin(request);
    return createProfile(await jsonBody(request), request.headers);
  });
}
export function PATCH(request: Request) {
  return api(async () => {
    checkOrigin(request);
    return updateProfile(await jsonBody(request), request.headers);
  });
}
