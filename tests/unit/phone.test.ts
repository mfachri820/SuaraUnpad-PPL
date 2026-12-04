import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { update: vi.fn() },
    studentProfile: { update: vi.fn() },
    lecturerProfile: { update: vi.fn() },
    adminProfile: { update: vi.fn() },
    $transaction: vi.fn()
  }
}));

import { prisma } from '@/lib/prisma';
import { authService } from '@/services/authService';
import { formatPhone, normalizePhone, whatsappUrl } from '@/lib/phone';

const db = vi.mocked(prisma, true);

describe('normalizePhone', () => {
  it.each([
    ['081234567890', '6281234567890'],
    ['0812-3456-7890', '6281234567890'],
    ['+62 812 3456 7890', '6281234567890'],
    ['6281234567890', '6281234567890'],
    ['81234567890', '6281234567890'],
    ['(0812) 345.678', '62812345678']
  ])('menerima %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', '0221234567', '0812', '08123456789012345', '+1 555 123 4567', '0812abc4567', '<script>'])(
    'menolak %s',
    (input) => {
      expect(normalizePhone(input)).toBeNull();
    }
  );

  it('format tampilan dan tautan WhatsApp', () => {
    expect(formatPhone('6281234567890')).toBe('0812-3456-7890');
    expect(formatPhone('62812345678')).toBe('0812-3456-78');
    expect(whatsappUrl('6281234567890')).toBe('https://wa.me/6281234567890');
  });
});

describe('authService.updateProfile: nomor HP', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menyimpan nomor HP dalam bentuk ternormalisasi', async () => {
    await authService.updateProfile('user-1', 'STUDENT', { phone: '0812-3456-7890' });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { phone: '6281234567890' } });
    expect(db.$transaction).toHaveBeenCalledOnce();
  });

  it('string kosong atau null menghapus nomor HP', async () => {
    await authService.updateProfile('user-1', 'STUDENT', { phone: '  ' });
    await authService.updateProfile('user-1', 'STUDENT', { phone: null });
    expect(db.user.update).toHaveBeenNthCalledWith(1, { where: { id: 'user-1' }, data: { phone: null } });
    expect(db.user.update).toHaveBeenNthCalledWith(2, { where: { id: 'user-1' }, data: { phone: null } });
  });

  it('menolak nomor tidak valid dan tipe non-string tanpa menyentuh database', async () => {
    await expect(authService.updateProfile('user-1', 'STUDENT', { phone: '12345' })).rejects.toThrow('Nomor HP tidak valid');
    await expect(
      authService.updateProfile('user-1', 'STUDENT', { phone: 81234567890 } as never)
    ).rejects.toThrow('Nomor HP tidak valid');
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('tidak mengubah nomor HP bila field tidak dikirim', async () => {
    await authService.updateProfile('user-1', 'STUDENT', { fullName: 'Nama' });
    expect(db.user.update).not.toHaveBeenCalled();
  });
});
