import { postService } from '@/services/postService';
import { successResponse } from '@/lib/apiResponse';
import { assertUuid, getAuth, parseBody, requireAuth, withErrorHandling } from '@/lib/http';
import { updatePostSchema } from '@/lib/validation';

type RouteContext = { params: Promise<{ id: string }> };
const NOT_FOUND = 'Postingan tidak ditemukan';

// 1. RESTORE: Mengembalikan Postingan (Admin)
export const PATCH = withErrorHandling(async (request: Request, { params }: RouteContext) => {
  const id = assertUuid((await params).id, NOT_FOUND);
  const auth = requireAuth(request);
  await postService.restorePost(id, auth.userId, auth.role);
  return successResponse(null, 'Postingan berhasil dikembalikan', 200);
});
