import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from './helpers';
import { authService } from '@/services/authService';

describe('Login dosen @unpad.ac.id lewat PAuS (DB asli)', () => {
  beforeAll(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('login pertama membuat akun DOSEN, login berikutnya memakai akun yang sama', async () => {
    const profile = { npm: null, name: 'Dr. Dosen Otomatis', email: 'dosen.otomatis@unpad.ac.id' };

    const first = await authService.loginWithPaus(profile);
    expect(first.user).toMatchObject({ role: 'LECTURER', isVerified: true, email: 'dosen.otomatis@unpad.ac.id' });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: first.user.id }, include: { lecturerProfile: true } });
    expect(stored.lecturerProfile).toMatchObject({ fullName: 'Dr. Dosen Otomatis', faculty: 'FMIPA', employeeId: null });

    const second = await authService.loginWithPaus(profile);
    expect(second.user.id).toBe(first.user.id);
    expect(await prisma.user.count({ where: { email: profile.email } })).toBe(1);
  });

  it('beberapa dosen baru tanpa NIP bisa dibuat (employee_id NULL tidak bentrok unik)', async () => {
    await authService.loginWithPaus({ npm: null, name: 'Dosen A', email: 'dosen.a@unpad.ac.id' });
    await authService.loginWithPaus({ npm: null, name: 'Dosen B', email: 'dosen.b@unpad.ac.id' });
    expect(await prisma.lecturerProfile.count({ where: { employeeId: null } })).toBe(3);
  });

  it('dua login bersamaan untuk email yang sama hanya membuat satu akun', async () => {
    const profile = { npm: null, name: 'Dosen Paralel', email: 'dosen.paralel@unpad.ac.id' };
    const sessions = await Promise.all([authService.loginWithPaus(profile), authService.loginWithPaus(profile)]);
    expect(sessions[0].user.id).toBe(sessions[1].user.id);
    expect(await prisma.user.count({ where: { email: profile.email } })).toBe(1);
  });

  it('email mahasiswa dan email luar Unpad tanpa NPM tetap ditolak', async () => {
    for (const email of ['mhs@mail.unpad.ac.id', 'orang@gmail.com']) {
      await expect(authService.loginWithPaus({ npm: null, name: 'X', email })).rejects.toMatchObject({ code: 'not_registered' });
    }
  });
});
