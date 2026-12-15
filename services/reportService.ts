import { prisma } from "@/lib/prisma";
import { ReportCategory, ReportStatus, type Prisma } from "@prisma/client";
import { uploadService } from '@/services/uploadService';
import { authorSelect, reporterContactSelect, toPublicAuthor, toReporterContact } from '@/lib/author';
import { notifyAdmins } from '@/services/adminNotificationService';

// Interface biar ga type 'any'
export interface CreateReportPayload {
  title: string;
  description: string;
  category: ReportCategory;
  location: string;
  imageUrl: string;
}

export interface GetReportsFilter {
  page?: number;
  limit?: number;
  category?: ReportCategory;
  status?: ReportStatus;
  /
  dari?: string;
  sampai?: string;
}

const ADMIN_QUEUE_LIMIT = 100;

// uas
const DAY_MS = 24 * 60 * 60 * 1000;
const WIB_OFFSET = "+07:00";

export function createdAtRange(dari?: string, sampai?: string): Prisma.DateTimeFilter | undefined {
  if (!dari && !sampai) return undefined;
  return {
    ...(dari && { gte: new Date(`${dari}T00:00:00${WIB_OFFSET}`) }),
    ...(sampai && { lt: new Date(new Date(`${sampai}T00:00:00${WIB_OFFSET}`).getTime() + DAY_MS) })
  };
}

export function buildReportWhere(filter: GetReportsFilter): Prisma.ReportWhereInput {
  const createdAt = createdAtRange(filter.dari, filter.sampai);
  return {
    ...(filter.category && { category: filter.category }),
    ...(filter.status && { status: filter.status }),
    ...(createdAt && { createdAt })
  };
}

const STAGE_ORDER: ReportStatus[] = ["SUBMITTED", "VERIFIED", "IN_PROGRESS", "RESOLVED"];
const STAGE_FIELD = {
  VERIFIED: "verifiedAt",
  IN_PROGRESS: "inProgressAt",
  RESOLVED: "resolvedAt"
} as const;

type StageTimestamps = Partial<Record<(typeof STAGE_FIELD)[keyof typeof STAGE_FIELD], Date | null>>;

// Tahap yang tercapai (termasuk yang dilompati) diberi waktu sekali saja;
// tahap setelah status baru dikosongkan bila laporan dimundurkan.
export function stageTimestamps(current: StageTimestamps, newStatus: ReportStatus, now: Date): StageTimestamps {
  const target = STAGE_ORDER.indexOf(newStatus);
  const data: StageTimestamps = {};
  for (const [stage, field] of Object.entries(STAGE_FIELD) as [ReportStatus, keyof StageTimestamps][]) {
    if (STAGE_ORDER.indexOf(stage) <= target) {
      if (!current[field]) data[field] = now;
    } else if (current[field]) {
      data[field] = null;
    }
  }
  return data;
}

export const reportService = {
  // FUNGSI CREATE (Membuat Laporan Baru)
  async createReport(authorId: string, data: CreateReportPayload) {
    let newReport;
    try {
      newReport = await prisma.report.create({
        data: {
          authorId: authorId,
          title: data.title,
          description: data.description,
          category: data.category,
          location: data.location,
          imageUrl: data.imageUrl
          // status dan upvoteCount tidak perlu diisi karena sudah punya nilai default di schema.prisma
        }
      });
    } catch (error) {
      try {
        await uploadService.deleteImageByUrl(data.imageUrl);
      } catch (cleanupError) {
        console.warn('Gagal menghapus gambar yang sudah diunggah setelah kegagalan DB:', cleanupError);
      }
      throw error;
    }

    // Di luar try: laporan sudah tersimpan, jadi gambarnya tidak boleh ikut terhapus
    await notifyAdmins('NEW_REPORT', authorId, { reportId: newReport.id });
    return newReport;
  },

  // FUNGSI GET ALL (Mengambil Banyak Laporan dengan Pagination & Filter)
  async getReports(filter: GetReportsFilter) {
    // Setup Pagination (Halaman)
    const page = filter.page || 1; // Jika tidak dikirim, anggap halaman 1
    const limit = filter.limit || 10; // Jika tidak dikirim, tampilkan 10 data per halaman
    const skip = (page - 1) * limit; // Rumus melewati data

    // Setup Query Database
    

    const where = buildReportWhere(filter);
    const reports = await prisma.report.findMany({
      /

      where,
      skip: skip,
      take: limit,
      orderBy: { createdAt: "desc" }, // Urutkan dari yang terbaru
      include: {
        // Bentuk author publik (tanpa email/HP); kontak pelapor hanya lewat endpoint admin.
        author: { select: authorSelect },
        reportUpvotes: true
      }
    });

    // Hitung total data untuk info Pagination di Frontend
    // uas
    const totalItems = await prisma.report.count({ where });

    return {
      data: reports.map((report) => ({ ...report, author: toPublicAuthor(report.author) })),
      meta: {
        currentPage: page,
        itemsPerPage: limit,
        totalItems: totalItems,
        totalPages: Math.ceil(totalItems / limit)
      }
    };
  },

  // uas
  async getReportsForExport(filter: GetReportsFilter) {
    const reports = await prisma.report.findMany({
      where: buildReportWhere(filter),
      orderBy: { createdAt: "desc" },
      include: { author: { select: authorSelect } }
    });
    return reports.map((report) => ({ ...report, author: toPublicAuthor(report.author) }));
  },

  async getReportById(id: string) {
    const report = await prisma.report.findUnique({
      where: { id: id },
      include: {
        // Bentuk author publik (tanpa email/HP); kontak pelapor hanya lewat endpoint admin.
        author: { select: authorSelect }
      }
    });

    if (!report) throw new Error("Laporan tidak ditemukan");
    return { ...report, author: toPublicAuthor(report.author) };
  },

  // FUNGSI UPDATE STATUS (Khusus Admin: SUBMITTED -> VERIFIED -> dll)
  async updateReportStatus(id: string, newStatus: ReportStatus) {
    const existingReport = await prisma.report.findUnique({ where: { id } });
    if (!existingReport) throw new Error("Laporan tidak ditemukan");

    return prisma.$transaction(async (tx) => {
      const updatedReport = await tx.report.update({
        where: { id: id },
        data: { status: newStatus, ...stageTimestamps(existingReport, newStatus, new Date()) }
      });

      await tx.notification.create({
        data: {
          recipientId: existingReport.authorId, // Kirim ke pembuat laporan
          actorId: existingReport.authorId, // Karena sistem/admin yang ubah, kita bisa pakai ID authornya sendiri atau ID Admin (opsional)
          type: "REPORT_STATUS_CHANGED", // Pastikan nama Enum ini sesuai di schema.prisma Anda!
          reportId: id
        }
      });

      return updatedReport;
    });
  },

  // FUNGSI ANTREAN ADMIN: laporan per status, yang paling lama menunggu di atas
  async getAdminQueue(status: ReportStatus, category?: ReportCategory) {
    const reports = await prisma.report.findMany({
      where: { status, ...(category && { category }) },
      orderBy: status === "RESOLVED" ? { resolvedAt: { sort: "desc", nulls: "last" } } : { createdAt: "asc" },
      take: ADMIN_QUEUE_LIMIT,
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        location: true,
        imageUrl: true,
        status: true,
        upvoteCount: true,
        createdAt: true,
        verifiedAt: true,
        inProgressAt: true,
        resolvedAt: true,
        author: { select: reporterContactSelect }
      }
    });
    // Antrean admin menyertakan kontak pelapor (nama, prodi, email, HP) agar admin bisa
    // menghubunginya. `author` tetap berbentuk publik; data pribadi hanya ada di `reporter`.
    return reports.map(({ author, ...report }) => ({
      ...report,
      author: toPublicAuthor({
        id: author.id,
        role: author.role,
        avatarUrl: author.avatarUrl,
        studentProfile: author.studentProfile && { fullName: author.studentProfile.fullName },
        lecturerProfile: author.lecturerProfile && { fullName: author.lecturerProfile.fullName },
        adminProfile: author.adminProfile && { fullName: author.adminProfile.fullName }
      }),
      reporter: toReporterContact(author)
    }));
  },

  // FUNGSI DELETE (Hapus Laporan)
  async deleteReport(id: string, userId: string, userRole: string) {
    // Cari laporannya dulu untuk mengecek siapa pembuatnya
    const existingReport = await prisma.report.findUnique({ where: { id } });
    if (!existingReport) throw new Error("Laporan tidak ditemukan");

    // Yang boleh hapus hanya Admin ATAU si pembuat laporan itu sendiri
    if (userRole !== "ADMIN" && existingReport.authorId !== userId) {
      throw new Error(
        "Akses ditolak. Anda tidak berhak menghapus laporan ini."
      );
    }

    // Eksekusi hapus (Data upvotes & notifikasi akan otomatis terhapus karena aturan onDelete: Cascade di Prisma)
    await prisma.report.delete({
      where: { id: id }
    });

    return { message: "Laporan berhasil dihapus" };
  },

  async toggleUpvote(reportId: string, userId: string) {
    // Kita menggunakan Interactive Transaction (tx) agar proses ini kebal dari bentrok
    return await prisma.$transaction(async (tx) => {
      // Cek laporannya ada atau tidak
      const report = await tx.report.findUnique({ where: { id: reportId } });
      if (!report) throw new Error("Laporan tidak ditemukan");

      // Cek apakah user INI sudah pernah upvote laporan INI
      // userId_reportId adalah cara Prisma membaca aturan @@unique([userId, reportId]) di schema
      const existingUpvote = await tx.reportUpvote.findUnique({
        where: {
          userId_reportId: {
            userId: userId,
            reportId: reportId
          }
        }
      });

      if (existingUpvote) {
        // KALO UDAH UPVOTE -> Maka ini fungsinya menarik Upvote (Unlike)

        // Hapus jejaknya dari tabel report_upvotes
        await tx.reportUpvote.delete({
          where: { id: existingUpvote.id }
        });

        // Kurangi angka upvoteCount di tabel laporan (-1)
        await tx.report.update({
          where: { id: reportId },
          data: { upvoteCount: { decrement: 1 } }
        });

        return { action: "unvoted", message: "Upvote berhasil ditarik" };
      } else {
        // KALO BELUM UPVOTE -> Maka ini fungsinya memberi Upvote (Like)

        // Catat jejaknya di tabel report_upvotes
        await tx.reportUpvote.create({
          data: { userId: userId, reportId: reportId }
        });

        // Tambah angka upvoteCount di tabel laporan (+1)
        await tx.report.update({
          where: { id: reportId },
          data: { upvoteCount: { increment: 1 } }
        });

        // 🚀 FIX: Eksekusi TODO (Notifikasi ke author laporan)
        // Kita pakai tx.notification biar masuk ke dalam satu transaksi yang sama
        if (report.authorId !== userId) {
          await tx.notification.create({
            data: {
              recipientId: report.authorId,
              actorId: userId,
              type: "UPVOTE_REPORT", 
              reportId: reportId
            }
          });
        }

        return { action: "upvoted", message: "Upvote berhasil ditambahkan" };
      }
    });
  }
};
