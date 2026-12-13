import { authService } from '@/services/authService';
import { successResponse, errorResponse } from '@/lib/apiResponse';

// Login email + password. Satu-satunya cara masuk; akun dibuat lewat seeder (npm run db:seed).
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      return errorResponse('Email dan password wajib diisi', 400);
    }

    const loginData = await authService.login(email, password);
    return successResponse(loginData, 'Login berhasil', 200);
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Terjadi kesalahan pada server';
    return errorResponse(errorMessage, 401);
  }
}
