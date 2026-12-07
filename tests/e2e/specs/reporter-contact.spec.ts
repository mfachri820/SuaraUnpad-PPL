// Black-box: kontak pelapor di antrean admin & nomor HP di profil.
// Semua pemeriksaan lewat browser dan HTTP API. Satu-satunya akses langsung ke database adalah
// menyiapkan laporan fasilitas (membuat laporan lewat API butuh unggahan ke MinIO).
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { test, expect, api, screenshot, type Actor } from '../support/fixtures';
import { resolveTestDatabase } from '../../qa/environment.cjs';

const IMAGE = 'https://storage.test/suara-mipa-test/suara-mipa/reports/kontak.jpg';
const RUN = Date.now().toString(36);
const REPORT_WITH_PHONE = `Kontak pelapor (dengan HP) ${RUN}`;
const REPORT_WITHOUT_PHONE = `Kontak pelapor (tanpa HP) ${RUN}`;

test.beforeAll(async () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: resolveTestDatabase().url }) });
  try {
    const reporter = await prisma.user.findUniqueOrThrow({ where: { email: 'reporter@sprint4.test' } });
    const lecturer = await prisma.user.findUniqueOrThrow({ where: { email: 'lecturer@sprint4.test' } });
    const base = { description: 'Laporan uji kontak pelapor.', category: 'OTHER' as const, location: 'Gedung D', imageUrl: IMAGE };
    await prisma.report.createMany({
      data: [
        { ...base, authorId: reporter.id, title: REPORT_WITH_PHONE },
        { ...base, authorId: lecturer.id, title: REPORT_WITHOUT_PHONE }
      ]
    });
  } finally {
    await prisma.$disconnect();
  }
});

const setPhone = (actor: Actor, phone: unknown) => api(actor, 'PATCH', '/api/auth/me', { phone });

test('E2E-KONTAK-01 profil: validasi nomor HP di form (kelas ekuivalen & nilai batas)', async ({ actors }, info) => {
  const { page } = actors.reporter;
  await setPhone(actors.reporter, null);
  await page.goto('/profil');

  const openForm = async () => {
    await page.getByRole('button', { name: 'Edit Profil' }).click();
    return page.getByLabel('Nomor HP / WhatsApp');
  };

  // Tidak valid: 8 digit (di bawah batas), 14 digit (di atas batas), telepon rumah, huruf.
  let input = await openForm();
  for (const invalid of ['08123456', '08123456789012', '0221234567', '0812abc4567']) {
    await input.fill(invalid);
    await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
    await expect(page.locator('#profil-phone-hint'), invalid).toHaveText('Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
  }
  await screenshot(page, info, 'kontak-01-hp-tidak-valid', page.locator('form'));

  // Valid dengan pemisah & awalan +62 -> disimpan, lalu tampil kembali dalam format 08xx-xxxx-xxxx.
  await input.fill('+62 812 3456 7890');
  const saved = page.waitForResponse(res => res.url().endsWith('/api/auth/me') && res.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText('Profil berhasil diperbarui!')).toBeVisible();

  input = await openForm();
  await expect(input).toHaveValue('0812-3456-7890');
});

test('E2E-KONTAK-02 API PATCH /api/auth/me: nilai batas & masukan tidak valid', async ({ actors }) => {
  const cases: [unknown, number][] = [
    ['081234567', 200], // 9 digit: batas bawah
    ['08123456', 400], // 8 digit
    ['0812345678901', 200], // 13 digit: batas atas
    ['08123456789012', 400], // 14 digit
    ['6281234567890', 200],
    ['+1 555 123 4567', 400],
    ['<script>alert(1)</script>', 400],
    [81234567890, 400], // bukan string
    ['', 200], // kosong = hapus
    [null, 200]
  ];
  for (const [phone, expected] of cases) {
    expect((await setPhone(actors.reporter, phone)).status(), JSON.stringify(phone)).toBe(expected);
  }

  await setPhone(actors.reporter, '0812-3456-7890');
  const me = await (await api(actors.reporter, 'GET', '/api/auth/me')).json();
  expect(me.data.phone).toBe('6281234567890');
});

test('E2E-KONTAK-03 admin melihat kontak pelapor di antrean laporan', async ({ actors }, info) => {
  await setPhone(actors.reporter, '081234567890');
  await setPhone(actors.lecturer, null);

  const { page } = actors.admin;
  await page.goto('/admin/reports');

  const withPhone = page.getByRole('region', { name: `Kontak pelapor ${actors.reporter.name}` }).first();
  await expect(withPhone).toContainText(actors.reporter.name);
  await expect(withPhone).toContainText('Mahasiswa · Matematika');
  await expect(withPhone.getByRole('link', { name: actors.reporter.email })).toHaveAttribute('href', `mailto:${actors.reporter.email}`);
  await expect(withPhone.getByRole('link', { name: '0812-3456-7890' })).toHaveAttribute('href', 'tel:+6281234567890');
  await expect(withPhone.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/6281234567890');
  await screenshot(page, info, 'kontak-03-dengan-hp', page.getByRole('listitem').filter({ hasText: REPORT_WITH_PHONE }));

  const withoutPhone = page.getByRole('region', { name: `Kontak pelapor ${actors.lecturer.name}` }).first();
  await expect(withoutPhone).toContainText('Dosen');
  await expect(withoutPhone).toContainText('Belum mengisi nomor HP');
  await expect(withoutPhone.getByRole('link', { name: 'WhatsApp' })).toHaveCount(0);
  await screenshot(page, info, 'kontak-03-tanpa-hp', page.getByRole('listitem').filter({ hasText: REPORT_WITHOUT_PHONE }));
});

test('E2E-KONTAK-04 hak akses: kontak pelapor hanya untuk admin', async ({ actors, request }) => {
  await setPhone(actors.reporter, '081234567890');

  const admin = await api(actors.admin, 'GET', '/api/admin/reports?status=SUBMITTED');
  expect(admin.status()).toBe(200);
  const item = (await admin.json()).data.find((r: { title: string }) => r.title === REPORT_WITH_PHONE);
  expect(item.reporter).toMatchObject({ email: actors.reporter.email, phone: '6281234567890', program: 'Matematika' });
  expect(item.author).not.toHaveProperty('email');
  expect(item.author).not.toHaveProperty('phone');

  expect((await api(actors.author, 'GET', '/api/admin/reports')).status()).toBe(403);
  expect((await api(actors.lecturer, 'GET', '/api/admin/reports')).status()).toBe(403);
  expect((await request.get('/api/admin/reports')).status()).toBe(401);

  // Daftar laporan publik tidak boleh membocorkan email / nomor HP pelapor.
  const publicList = await api(actors.author, 'GET', '/api/reports');
  expect(publicList.status()).toBe(200);
  const body = JSON.stringify(await publicList.json());
  expect(body).not.toContain(actors.reporter.email);
  expect(body).not.toContain('6281234567890');
  expect(body).not.toContain('"reporter"');
});
