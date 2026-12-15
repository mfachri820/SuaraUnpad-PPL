import { reportService } from '@/services/reportService';
import { parseQuery, withErrorHandling } from '@/lib/http';
import { exportReportsQuerySchema } from '@/lib/validation';
import { formatWib, toCsv } from '@/lib/csv';

export const GET = withErrorHandling(async (request: Request) => {
  const filter = parseQuery(request, exportReportsQuerySchema);
  const reports = await reportService.getReportsForExport(filter);

  const header = ['id', 'judul', 'kategori', 'status', 'lokasi', 'upvote', 'pelapor', 'dibuat_wib', 'selesai_wib'];
  const rows = reports.map((r) => [
    r.id,
    r.title,
    r.category,
    r.status,
    r.location,
    r.upvoteCount,
    r.author.displayName,
    formatWib(r.createdAt),
    formatWib(r.resolvedAt)
  ]);

  const filename = `laporan_${filter.dari ?? 'awal'}_${filter.sampai ?? 'akhir'}${filter.status ? `_${filter.status}` : ''}.csv`;

  return new Response(toCsv(header, rows), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Total-Count': String(reports.length)
    }
  });
});
