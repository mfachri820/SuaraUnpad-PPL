import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import { getJwtSecret } from '@/lib/jwt';
import { FMIPA_FACULTY } from '@/lib/fmipa';
import { uploadedKeyFrom } from '@/lib/storage';
import { normalizePhone } from '@/lib/phone';

const SESSION_TTL = '7d';

/** Body PATCH profil tidak divalidasi skema: terima string/null saja. Kosong atau null = hapus nomor HP. */
function parsePhoneInput(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.');
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const phone = normalizePhone(trimmed);
  if (phone === null) throw new Error('Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.');
  return phone;
}

export interface UpdateProfilePayload {
  fullName?: string;
  faculty?: string;
  department?: string;
  avatarUrl?: string | null;
  /** String kosong / null = hapus nomor HP. */
  phone?: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  role: 'STUDENT' | 'LECTURER' | 'ADMIN';
  isVerified: boolean;
}

const sessionSelect = { id: true, email: true, role: true, isVerified: true } as const;

async function issueSessionToken(user: SessionUser) {
  return await new SignJWT({ userId: user.id, role: user.role, isVerified: user.isVerified })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(SESSION_TTL)
    .sign(getJwtSecret());
}

export const authService = {
  /**
   * Login email + password. Role (STUDENT / LECTURER / ADMIN) disimpan di JWT dan dipakai
   * proxy.ts serta lib/http.ts untuk RBAC. Pesan error sengaja sama untuk email tidak terdaftar
   * dan password salah supaya tidak bisa dipakai menebak email yang terdaftar.
   */
  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { ...sessionSelect, passwordHash: true }
    });
    if (!user?.passwordHash) throw new Error('Email atau password salah');

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) throw new Error('Email atau password salah');

    const sessionUser: SessionUser = { id: user.id, email: user.email, role: user.role, isVerified: user.isVerified };
    return { user: sessionUser, token: await issueSessionToken(sessionUser) };
  },

  async updateProfile(userId: string, role: string, data: UpdateProfilePayload) {
    const queries: Prisma.PrismaPromise<unknown>[] = [];

    if (data.avatarUrl !== undefined) {
      // Foto profil wajib hasil /api/uploads (objek storage milik aplikasi); null = hapus foto.
      const avatarKey = data.avatarUrl === null ? null : uploadedKeyFrom(data.avatarUrl);
      if (data.avatarUrl !== null && avatarKey === null) {
        throw new Error('URL foto profil tidak valid. Unggah lewat fitur upload aplikasi.');
      }
      queries.push(
        prisma.user.update({
          where: { id: userId },
          data: { avatarUrl: avatarKey }
        })
      );
    }

    if (data.phone !== undefined) {
      queries.push(prisma.user.update({ where: { id: userId }, data: { phone: parsePhoneInput(data.phone) } }));
    }

    // NPM dan program studi sengaja tidak bisa diubah lewat profil (prodi mengikuti kode di NPM).
    // Fakultas selalu dikunci ke FMIPA.
    const profileUpdateData = {
      ...(data.fullName !== undefined && { fullName: data.fullName }),
      ...(data.faculty !== undefined && { faculty: FMIPA_FACULTY }),
      ...(data.department !== undefined && { department: data.department })
    };

    if (Object.keys(profileUpdateData).length > 0) {
      if (role === 'STUDENT') {
        queries.push(prisma.studentProfile.update({ where: { userId }, data: profileUpdateData }));
      } else if (role === 'LECTURER') {
        queries.push(prisma.lecturerProfile.update({ where: { userId }, data: profileUpdateData }));
      } else if (role === 'ADMIN') {
        queries.push(prisma.adminProfile.update({ where: { userId }, data: profileUpdateData }));
      } else {
        throw new Error('Role tidak valid');
      }
    }

    if (queries.length > 0) {
      await prisma.$transaction(queries);
    }

    return { message: 'Profil berhasil diperbarui' };
  }
};
