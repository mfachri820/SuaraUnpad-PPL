import { z } from 'zod';
import { booleanFlag, optionalUuid, paginationSchema } from '@/lib/http';
import { ANNOUNCEMENT_PIN_DAYS } from '@/services/postService';
import { CLOSE_REASON_MAX, CLOSE_REASON_MIN, FLAG_NOTE_MAX } from '@/services/moderationService';
import { FMIPA_MAJORS } from '@/lib/fmipa';
import { uploadedKeyFrom } from '@/lib/storage';

type PinDays = (typeof ANNOUNCEMENT_PIN_DAYS)[number];
const PIN_DAYS_MESSAGE = `Durasi pin harus salah satu dari ${ANNOUNCEMENT_PIN_DAYS.join('/')} hari.`;

export const TITLE_MAX = 150;
export const POST_CONTENT_MAX = 5000;
export const COMMENT_CONTENT_MAX = 1000;

// Menerima key / URL hasil /api/uploads (boleh yang bertanda tangan), output = object key untuk disimpan.
export const storageImageUrl = z
  .string({ message: 'URL gambar tidak valid.' })
  .transform((value, ctx) => {
    const key = uploadedKeyFrom(value);
    if (!key) {
      ctx.addIssue({ code: 'custom', message: 'Gambar harus diunggah lewat fitur upload aplikasi.' });
      return z.NEVER;
    }
    return key;
  });

const trimmed = (max: number, label: string) =>
  z.string({ message: `${label} wajib diisi.` }).trim().max(max, `${label} maksimal ${max} karakter.`);

export const createPostSchema = z
  .object({
    title: trimmed(TITLE_MAX, 'Judul').optional().default(''),
    content: trimmed(POST_CONTENT_MAX, 'Isi postingan').optional().default(''),
    imageUrl: storageImageUrl.optional(),
    policyId: optionalUuid,
    kind: z.enum(['ASPIRASI', 'ANNOUNCEMENT']).optional().default('ASPIRASI'),
    pinDays: z
      .number({ message: PIN_DAYS_MESSAGE })
      .refine((days) => (ANNOUNCEMENT_PIN_DAYS as readonly number[]).includes(days), PIN_DAYS_MESSAGE)
      .transform((days) => days as PinDays)
      .optional()
  })
  .superRefine((data, ctx) => {
    if (!data.content && !data.imageUrl) {
      ctx.addIssue({ code: 'custom', path: ['content'], message: 'Isi postingan atau gambar wajib diisi.' });
    }
    if (data.kind === 'ANNOUNCEMENT' && data.title.length < 5) {
      ctx.addIssue({ code: 'custom', path: ['title'], message: 'Judul pengumuman wajib diisi (minimal 5 karakter).' });
    }
    if (data.kind === 'ANNOUNCEMENT' && !data.content) {
      ctx.addIssue({ code: 'custom', path: ['content'], message: 'Isi pengumuman wajib diisi.' });
    }
  })
  .transform((data) => ({
    ...data,
    title: data.title || data.content.split(/\s+/).slice(0, 5).join(' ') || 'Aspirasi Baru'
  }));

export const updatePostSchema = z
  .object({
    title: trimmed(TITLE_MAX, 'Judul').min(1, 'Judul tidak boleh kosong.').optional(),
    content: trimmed(POST_CONTENT_MAX, 'Isi postingan').min(1, 'Isi postingan tidak boleh kosong.').optional()
  })
  .refine((data) => data.title !== undefined || data.content !== undefined, {
    message: 'Tidak ada data yang diubah. Kirimkan title atau content.'
  });

export const listPostsQuerySchema = paginationSchema.extend({
  policyId: optionalUuid,
  authorId: optionalUuid,
  kind: z.enum(['ASPIRASI', 'ANNOUNCEMENT']).optional(),
  pinned: booleanFlag,
  excludePinned: booleanFlag
});

export const createCommentSchema = z.object({
  content: trimmed(COMMENT_CONTENT_MAX, 'Isi komentar').min(1, 'Isi komentar tidak boleh kosong.'),
  postId: optionalUuid,
  policyId: optionalUuid,
  parentId: optionalUuid
});

export const updateCommentSchema = z.object({
  content: trimmed(COMMENT_CONTENT_MAX, 'Isi komentar').min(1, 'Isi komentar tidak boleh kosong.')
});

export const listCommentsQuerySchema = paginationSchema.extend({
  postId: optionalUuid,
  policyId: optionalUuid
});

const flagTarget = {
  postId: optionalUuid,
  commentId: optionalUuid
};

function exactlyOneTarget(data: { postId?: string; commentId?: string }) {
  return Boolean(data.postId) !== Boolean(data.commentId);
}

export const createFlagSchema = z
  .object({
    ...flagTarget,
    reason: z.enum(['SPAM', 'UJARAN_KEBENCIAN', 'PELECEHAN', 'HOAKS', 'TIDAK_RELEVAN', 'LAINNYA'], {
      message: 'Alasan laporan tidak valid.'
    }),
    note: z.string().trim().max(FLAG_NOTE_MAX, `Catatan maksimal ${FLAG_NOTE_MAX} karakter.`).optional()
  })
  .refine(exactlyOneTarget, { message: 'Pilih tepat satu konten yang dilaporkan (postId atau commentId).' });

export const flagTargetSchema = z
  .object(flagTarget)
  .refine(exactlyOneTarget, { message: 'Pilih tepat satu konten (postId atau commentId).' });

export const flagQueueQuerySchema = z.object({
  type: z.enum(['post', 'comment']).default('comment')
});

export const REPORT_STATUSES = ['SUBMITTED', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED'] as const;

export const REPORT_CATEGORY_VALUES = ['POTHOLE', 'CRACK', 'CORROSION', 'SAMPAH', 'OTHER'] as const;

export const adminReportQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES, { message: 'Status laporan tidak valid.' }).default('SUBMITTED'),
  // Kosong = semua kategori
  category: z.enum(REPORT_CATEGORY_VALUES, { message: 'Kategori laporan tidak valid.' }).optional()
});

// uas
const tanggal = (label: string) =>
  z.iso.date({ message: `${label} harus berformat YYYY-MM-DD.` }).optional();

const reportFilterShape = {
  status: z.enum(REPORT_STATUSES, { message: 'Status laporan tidak valid.' }).optional(),
  category: z.enum(REPORT_CATEGORY_VALUES, { message: 'Kategori laporan tidak valid.' }).optional(),
  dari: tanggal('Tanggal dari'),
  sampai: tanggal('Tanggal sampai')
};

const dariSebelumSampai = (data: { dari?: string; sampai?: string }) =>
  !data.dari || !data.sampai || data.dari <= data.sampai;
const dariSampaiError = { path: ['dari'], message: 'Tanggal dari tidak boleh setelah tanggal sampai.' };

export const listReportsQuerySchema = paginationSchema
  .extend(reportFilterShape)
  .refine(dariSebelumSampai, dariSampaiError);

export const exportReportsQuerySchema = z
  .object(reportFilterShape)
  .refine(dariSebelumSampai, dariSampaiError);

export const majorSchema = z.enum(FMIPA_MAJORS, {
  message: 'Program studi tidak valid. Pilih salah satu program studi FMIPA.'
});

export const closePostSchema = z.object({
  reason: z
    .string({ message: 'Alasan penutupan wajib diisi.' })
    .trim()
    .min(CLOSE_REASON_MIN, `Alasan penutupan minimal ${CLOSE_REASON_MIN} karakter.`)
    .max(CLOSE_REASON_MAX, `Alasan penutupan maksimal ${CLOSE_REASON_MAX} karakter.`)
});
