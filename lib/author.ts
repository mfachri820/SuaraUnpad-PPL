import type { Prisma } from '@prisma/client';

export const authorSelect = {
  id: true,
  role: true,
  avatarUrl: true,
  studentProfile: { select: { fullName: true } },
  lecturerProfile: { select: { fullName: true } },
  adminProfile: { select: { fullName: true } }
} satisfies Prisma.UserSelect;

export type AuthorRecord = Prisma.UserGetPayload<{ select: typeof authorSelect }>;

export function getDisplayName(author: Partial<AuthorRecord> | null | undefined) {
  return (
    author?.studentProfile?.fullName ||
    author?.lecturerProfile?.fullName ||
    author?.adminProfile?.fullName ||
    'Pengguna'
  );
}

export function toPublicAuthor<T extends Partial<AuthorRecord>>(author: T) {
  return { ...author, displayName: getDisplayName(author) };
}

// --- Kontak pelapor: HANYA untuk endpoint admin. Jangan dipakai di respons publik
// (email & nomor HP adalah data pribadi). ---

export const reporterContactSelect = {
  ...authorSelect,
  email: true,
  phone: true,
  studentProfile: { select: { fullName: true, studentId: true, major: true } },
  lecturerProfile: { select: { fullName: true, faculty: true } },
  adminProfile: { select: { fullName: true, department: true } }
} satisfies Prisma.UserSelect;

type ReporterContactRecord = Prisma.UserGetPayload<{ select: typeof reporterContactSelect }>;

export interface ReporterContact {
  name: string;
  role: ReporterContactRecord['role'];
  /** Program studi (mahasiswa), fakultas (dosen), atau unit (admin). */
  program: string | null;
  studentId: string | null;
  email: string;
  phone: string | null;
}

export function toReporterContact(user: ReporterContactRecord): ReporterContact {
  return {
    name: getDisplayName(user),
    role: user.role,
    program: user.studentProfile?.major ?? user.lecturerProfile?.faculty ?? user.adminProfile?.department ?? null,
    studentId: user.studentProfile?.studentId ?? null,
    email: user.email,
    phone: user.phone
  };
}
