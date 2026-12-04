import 'server-only';
import {z} from 'zod';
import {db} from '@/lib/db';
import {AppError} from '@/lib/errors';
type Actor={id:string;userId:string;universityId:string;role:string};
const reportSchema=z.object({listingId:z.string().min(1).optional(),conversationId:z.string().min(1).optional(),reason:z.string().trim().min(10).max(1000)}).refine(v=>Boolean(v.listingId)!==Boolean(v.conversationId),'Tek bir içerik seç.');
export async function createReport(a:Actor,input:unknown){const v=reportSchema.parse(input);if(v.listingId){const l=await db.listing.findFirst({where:{id:v.listingId,universityId:a.universityId,status:{in:['ACTIVE','RESERVED','SOLD']}}});if(!l)throw new AppError('NOT_FOUND','İlan bulunamadı.',404);}else{const c=await db.conversation.findFirst({where:{id:v.conversationId,listing:{universityId:a.universityId},members:{some:{userId:a.userId}}}});if(!c)throw new AppError('NOT_FOUND','Sohbet bulunamadı.',404);}const recent=await db.report.count({where:{reporterId:a.userId,createdAt:{gt:new Date(Date.now()-3600000)}}});if(recent>=10)throw new AppError('RATE_LIMITED','Bir süre sonra tekrar dene.',429);const r=await db.report.create({data:{...v,universityId:a.universityId,reporterId:a.userId}});return {id:r.id,status:r.status};}
export type BlockedUserDTO = { id: string; displayName: string };
export async function listBlocks(a: Actor): Promise<{ items: BlockedUserDTO[] }> {
  const rows = await db.block.findMany({
    where: { blockerId: a.userId, blocked: { profile: { universityId: a.universityId } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 200,
    select: { blockedId: true, blocked: { select: { profile: { select: { displayName: true } } } } },
  });
  return {
    items: rows.map((row) => ({
      id: row.blockedId,
      displayName: row.blocked.profile?.displayName ?? 'Kampüs üyesi',
    })),
  };
}
export async function setBlock(a:Actor,userId:string,blocked:boolean){if(userId===a.userId)throw new AppError('INVALID_BLOCK','Kendini engelleyemezsin.');const target=await db.profile.findFirst({where:{userId,universityId:a.universityId},select:{id:true}});if(!target)throw new AppError('NOT_FOUND','Kullanıcı bulunamadı.',404);if(blocked)await db.block.upsert({where:{blockerId_blockedId:{blockerId:a.userId,blockedId:userId}},create:{blockerId:a.userId,blockedId:userId},update:{}});else await db.block.deleteMany({where:{blockerId:a.userId,blockedId:userId}});return {blocked};}
function moderator(a:Actor){if(a.role!=='MODERATOR')throw new AppError('FORBIDDEN','Moderasyon yetkisi gerekiyor.',403);}
export async function listReports(a:Actor){moderator(a);return {items:await db.report.findMany({where:{universityId:a.universityId},orderBy:{createdAt:'desc'},take:100,select:{id:true,reason:true,status:true,listingId:true,conversationId:true,createdAt:true}})};}
export async function reviewReport(a:Actor,id:string,input:unknown){moderator(a);const v=z.object({action:z.enum(['HIDE_LISTING','RESOLVE_REPORT','DISMISS_REPORT','VIEW_CONVERSATION']),reason:z.string().trim().min(10).max(1000)}).parse(input);return db.$transaction(async tx=>{const r=await tx.report.findFirst({where:{id,universityId:a.universityId}});if(!r)throw new AppError('NOT_FOUND','Bildirim bulunamadı.',404);if(v.action==='HIDE_LISTING'){if(!r.listingId)throw new AppError('INVALID_ACTION','Bu rapor bir ilana ait değil.');await tx.listing.updateMany({where:{id:r.listingId,universityId:a.universityId},data:{status:'HIDDEN'}});}await tx.moderationAction.create({data:{moderatorId:a.userId,reportId:r.id,action:v.action,reason:v.reason}});if(v.action==='VIEW_CONVERSATION'){if(!r.conversationId)throw new AppError('INVALID_ACTION','Bu rapor bir sohbete ait değil.');const messages=await tx.message.findMany({where:{conversationId:r.conversationId},orderBy:{createdAt:'desc'},take:100,select:{id:true,body:true,createdAt:true}});return {messages};}await tx.report.update({where:{id:r.id},data:{status:v.action==='DISMISS_REPORT'?'DISMISSED':'RESOLVED'}});return {ok:true};});}
