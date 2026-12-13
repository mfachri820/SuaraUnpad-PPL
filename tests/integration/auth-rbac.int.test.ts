import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiRequest, createUser, prisma, readJson, resetDatabase, type TestUser } from './helpers';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as adminStats } from '@/app/api/admin/stats/route';
import { GET as listUsers } from '@/app/api/users/route';
import { POST as createPost } from '@/app/api/posts/route';
import { proxy } from '@/proxy';

const PASSWORD = 'Rahasia-Demo-123';

// Login email + password ke DB asli, lalu token dilewatkan ke proxy.ts asli (tanpa mock jose).
describe('Login email + password dan RBAC (DB asli)', () => {
  let admin: TestUser;
  let student: TestUser;
  let lecturer: TestUser;
  let unverified: TestUser;

  const loginAs = async (email: string, password = PASSWORD) =>
    readJson(await login(apiRequest('POST', '/api/auth/login', { body: { email, password } })));

  const tokenFor = async (user: TestUser) => (await loginAs(user.email)).body.data.token as string;

  const throughProxy = (path: string, token?: string, init: { cookie?: boolean } = {}) =>
    proxy(
      new NextRequest(`http://localhost${path}`, {
        headers: token ? (init.cookie ? { cookie: `token=${token}` } : { authorization: `Bearer ${token}` }) : {}
      })
    );

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser('ADMIN');
    student = await createUser('STUDENT');
    lecturer = await createUser('LECTURER');
    unverified = await createUser('STUDENT', { isVerified: false });
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    await prisma.user.updateMany({ data: { passwordHash } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('POST /api/auth/login', () => {
    it('password benar -> token berisi role yang sesuai', async () => {
      for (const user of [admin, student, lecturer]) {
        const { status, body } = await loginAs(user.email);
        expect(status).toBe(200);
        expect(body.data.user).toMatchObject({ id: user.id, role: user.role });
        expect(body.data.token.split('.')).toHaveLength(3);
      }
    });

    it('email tidak peka huruf besar/kecil dan spasi', async () => {
      const { status } = await loginAs(`  ${student.email.toUpperCase()} `);
      expect(status).toBe(200);
    });

    it('password salah dan email tidak terdaftar memberi pesan yang sama (401)', async () => {
      const wrong = await loginAs(student.email, 'salah');
      const unknown = await loginAs('tidak.ada@mail.unpad.ac.id');
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body.message).toBe(unknown.body.message);
    });

    it('email atau password kosong -> 400', async () => {
      expect((await loginAs('', PASSWORD)).status).toBe(400);
      expect((await loginAs(student.email, '')).status).toBe(400);
    });

    it('endpoint login bisa diakses tanpa token lewat proxy', async () => {
      const response = await throughProxy('/api/auth/login');
      expect(response.status).toBe(200);
      expect(response.headers.get('x-middleware-next')).toBe('1');
    });
  });

  describe('RBAC API lewat proxy', () => {
    it('tanpa token -> 401, token palsu -> 401', async () => {
      expect((await throughProxy('/api/posts')).status).toBe(401);
      const token = await tokenFor(student);
      const [header, payload, signature] = token.split('.');
      const forged = JSON.parse(Buffer.from(payload, 'base64url').toString());
      forged.role = 'ADMIN';
      const tampered = `${header}.${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${signature}`;
      expect((await throughProxy('/api/admin/stats', tampered)).status).toBe(401);
    });

    it('mahasiswa dan dosen ditolak 403 dari /api/admin/*, admin diteruskan', async () => {
      for (const user of [student, lecturer]) {
        expect((await throughProxy('/api/admin/stats', await tokenFor(user))).status).toBe(403);
      }
      const response = await throughProxy('/api/admin/stats', await tokenFor(admin));
      expect(response.headers.get('x-middleware-next')).toBe('1');
      expect(response.headers.get('x-middleware-request-x-user-role')).toBe('ADMIN');
    });

    it('akun belum terverifikasi ditolak 403', async () => {
      expect((await throughProxy('/api/posts', await tokenFor(unverified))).status).toBe(403);
    });

    it('route admin juga memeriksa role sendiri (lapis kedua), bukan hanya proxy', async () => {
      expect((await adminStats(apiRequest('GET', '/api/admin/stats', { user: student }))).status).toBe(403);
      expect((await listUsers(apiRequest('GET', '/api/users', { user: lecturer }))).status).toBe(403);
      expect((await adminStats(apiRequest('GET', '/api/admin/stats', { user: admin }))).status).toBe(200);
    });

    it('admin tidak bisa melakukan aksi partisipasi user (403)', async () => {
      const response = await createPost(apiRequest('POST', '/api/posts', { user: admin, body: { content: 'Uji admin' } }));
      expect(response.status).toBe(403);
    });
  });

  describe('RBAC halaman lewat proxy', () => {
    const redirectPath = (response: Response) => {
      const location = response.headers.get('location');
      return location ? new URL(location).pathname : null;
    };

    it('mahasiswa dialihkan dari /admin, admin dialihkan dari /report', async () => {
      expect(redirectPath(await throughProxy('/admin', await tokenFor(student), { cookie: true }))).toBe('/home');
      expect(redirectPath(await throughProxy('/report', await tokenFor(admin), { cookie: true }))).toBe('/admin');
      expect(redirectPath(await throughProxy('/admin', await tokenFor(admin), { cookie: true }))).toBeNull();
    });

    it('belum login diarahkan ke /login', async () => {
      expect(redirectPath(await throughProxy('/home'))).toBe('/login');
    });
  });
});
