import {db} from '@/lib/db';
export async function GET() {
  try { await db.$queryRaw`SELECT 1`; return Response.json({status:'ready'}); }
  catch { return Response.json({status:'unavailable'},{status:503}); }
}
