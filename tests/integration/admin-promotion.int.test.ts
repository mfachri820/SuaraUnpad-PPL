import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from './helpers';
import { authService } from '@/services/authService';

const NPM = '140810230041';

describe('Admin dari ADMIN_IDENTIFIERS untuk akun yang sudah ada (DB asli)', () => {
  const originalAdmins = process.env.ADMIN_IDENTIFIERS;

  beforeAll(async () => {
    await resetDatabase();
  });

  afterEach(() => {
    if (originalAdmins === undefined) delete process.env.ADMIN_IDENTIFIERS;
    else process.env.ADMIN_IDENTIFIERS = originalAdmins;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('mahasiswa yang sudah login lalu dimasukkan ke ADMIN_IDENTIFIERS jadi ADMIN di login berikutnya', async () => {
    const profile = { npm: NPM, name: 'Mahasiswa Calon Admin', email: 'calon.admin@mail.unpad.ac.id' };

    const first = await authService.loginWithPaus(profile);
    expect(first.user.role).toBe('STUDENT');

    process.env.ADMIN_IDENTIFIERS = NPM;
    const second = await authService.loginWithPaus(profile);
    expect(second.user).toMatchObject({ id: first.user.id, role: 'ADMIN' });

    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: first.user.id },
      include: { adminProfile: true, studentProfile: true }
    });
    expect(stored.role).toBe('ADMIN');
    expect(stored.adminProfile).toMatchObject({ fullName: 'Mahasiswa Calon Admin', department: 'FMIPA' });
    expect(stored.studentProfile?.studentId).toBe(NPM);

    // Login ketiga tidak gagal karena profil admin sudah ada.
    const third = await authService.loginWithPaus(profile);
    expect(third.user).toMatchObject({ id: first.user.id, role: 'ADMIN' });
    expect(await prisma.adminProfile.count({ where: { userId: first.user.id } })).toBe(1);
  });
});
