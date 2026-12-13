import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    studentProfile: { findUnique: vi.fn(), update: vi.fn() },
    lecturerProfile: { update: vi.fn() },
    adminProfile: { update: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn()
  }
}));

import { prisma } from '@/lib/prisma';
import { authService } from '@/services/authService';
import { isFmipaNpm, majorFromNpm } from '@/lib/fmipa';

const db = vi.mocked(prisma, true);
const FMIPA_NPM = '140810230041';

describe('Suara MIPA: prodi otomatis dari NPM', () => {
  it('hanya NPM 12 digit berkode fakultas 14 yang dianggap FMIPA', () => {
    expect(isFmipaNpm(FMIPA_NPM)).toBe(true);
    expect(isFmipaNpm('180110240011')).toBe(false);
    expect(isFmipaNpm('1408102300')).toBe(false);
  });

  it('memetakan 2 digit setelah 14 ke program studi', () => {
    const cases: Record<string, string> = {
      '140110230001': 'Matematika',
      '140210230001': 'Kimia',
      '140310230001': 'Fisika',
      '140410230001': 'Biologi',
      '140610230001': 'Statistika',
      '140710230001': 'Geofisika',
      '140810230041': 'Teknik Informatika',
      '140910230001': 'Teknik Elektro',
      '141010230001': 'Ilmu Aktuaria'
    };
    for (const [npm, major] of Object.entries(cases)) expect(majorFromNpm(npm), npm).toBe(major);
  });

  it('kode prodi yang tidak dikenal atau NPM non-FMIPA menghasilkan null', () => {
    expect(majorFromNpm('140510230001')).toBeNull();
    expect(majorFromNpm('141110230001')).toBeNull();
    expect(majorFromNpm('180110240011')).toBeNull();
  });
});

describe('Suara MIPA: kunci fakultas & program studi (authService.updateProfile)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('program studi tidak bisa diubah lewat update profil (mengikuti NPM)', async () => {
    await authService.updateProfile('user-1', 'STUDENT', { major: 'Kimia', fullName: 'Nama' } as never);

    expect(db.studentProfile.update).toHaveBeenCalledWith({ where: { userId: 'user-1' }, data: { fullName: 'Nama' } });
  });

  it('foto profil wajib URL storage milik aplikasi', async () => {
    await expect(
      authService.updateProfile('user-1', 'STUDENT', { avatarUrl: 'https://evil.example/track.gif' })
    ).rejects.toThrow('URL foto profil tidak valid');
    expect(db.$transaction).not.toHaveBeenCalled();

    await authService.updateProfile('user-1', 'STUDENT', { avatarUrl: 'https://storage.test/suara-mipa-test/suara-mipa/avatars/a.png' });
    expect(db.$transaction).toHaveBeenCalledOnce();
  });

  it('mengunci faculty ke FMIPA saat diperbarui', async () => {
    await authService.updateProfile('user-1', 'STUDENT', { faculty: 'Fakultas Lain' });

    expect(db.studentProfile.update).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: { faculty: 'FMIPA' }
    });
    expect(db.$transaction).toHaveBeenCalled();
  });
});
