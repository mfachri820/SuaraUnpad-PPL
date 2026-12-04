// Data contoh dalam jumlah banyak untuk demo & pengujian manual (dashboard SLA, antrean admin,
// feed, wacana). Dipanggil dari prisma/seed.ts setelah konten "cerita" yang ditulis tangan.
//
// - Deterministik: PRNG ber-seed tetap, jadi setiap `npm run db:reset` menghasilkan data yang sama.
// - Volume bisa dinaikkan: SEED_SCALE=3 npm run db:reset  -> 3x laporan, aspirasi, wacana.
import type { NotificationType, Prisma, ReportCategory, ReportStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// mulberry32: PRNG kecil & cepat, cukup untuk data contoh.
function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T,>(items: readonly T[]) => items[Math.floor(next() * items.length)];
  /** Ambil `count` elemen unik (tanpa pengembalian). */
  const sample = <T,>(items: readonly T[], count: number) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, Math.max(0, Math.min(count, copy.length)));
  };
  return { next, int, pick, sample };
}

export function resolveSeedScale() {
  const raw = Number(process.env.SEED_SCALE ?? "1");
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 20) : 1;
}

// --- Bahan laporan fasilitas -------------------------------------------------------------

const LOCATIONS = [
  "Gedung D Lt. 1", "Gedung D Lt. 3", "Gedung Matematika", "Gedung Kimia Lt. 2", "Gedung Fisika",
  "Gedung Biologi", "Lab Komputer Informatika", "Lab Statistika", "Perpustakaan FMIPA",
  "Kantin FMIPA", "Masjid FMIPA", "Parkiran Motor Utara", "Parkiran Mobil Dekanat",
  "Selasar Gedung Geofisika", "Toilet Gedung C", "Lapangan FMIPA", "Halte Bus Kampus FMIPA"
] as const;

const REPORT_TEMPLATES: Record<ReportCategory, { title: string; description: string }[]> = {
  POTHOLE: [
    { title: "Jalan berlubang di {loc}", description: "Ada lubang di jalan sekitar {loc}. Saat hujan tergenang dan membahayakan pengendara motor." },
    { title: "Aspal rusak dekat {loc}", description: "Aspal mengelupas dan berlubang di akses menuju {loc}, beberapa mahasiswa hampir terjatuh." },
    { title: "Lubang besar di jalur pejalan kaki {loc}", description: "Jalur pejalan kaki di {loc} berlubang cukup dalam, berbahaya terutama malam hari karena kurang terang." }
  ],
  CRACK: [
    { title: "Dinding retak di {loc}", description: "Terlihat retakan memanjang pada dinding di {loc}. Mohon dicek apakah membahayakan struktur." },
    { title: "Lantai keramik retak {loc}", description: "Beberapa keramik lantai di {loc} retak dan tajam di bagian pinggir, bisa melukai kaki." },
    { title: "Plafon retak dan rembes di {loc}", description: "Plafon di {loc} retak dan ada bekas rembesan air, dikhawatirkan runtuh saat hujan deras." }
  ],
  CORROSION: [
    { title: "Pagar berkarat di {loc}", description: "Pagar besi di {loc} berkarat parah dan beberapa bagiannya sudah keropos." },
    { title: "Pegangan tangga berkarat {loc}", description: "Pegangan tangga di {loc} berkarat dan kasar, tangan bisa tergores." },
    { title: "Rangka kanopi korosi di {loc}", description: "Rangka kanopi di {loc} terlihat korosi di sambungannya, perlu dicek kekuatannya." }
  ],
  SAMPAH: [
    { title: "Sampah menumpuk di {loc}", description: "Tempat sampah di {loc} penuh sejak beberapa hari dan sampah mulai berserakan." },
    { title: "Tidak ada tempat sampah terpilah di {loc}", description: "Di {loc} hanya ada satu tempat sampah campur. Mohon disediakan tempat sampah organik/anorganik." },
    { title: "Bau dari saluran air {loc}", description: "Saluran air di {loc} tersumbat sampah plastik dan menimbulkan bau tidak sedap." }
  ],
  OTHER: [
    { title: "AC tidak dingin di {loc}", description: "AC di {loc} hanya mengeluarkan angin, ruangan panas saat kuliah siang." },
    { title: "Lampu mati di {loc}", description: "Beberapa lampu di {loc} mati sehingga area gelap pada sore dan malam hari." },
    { title: "Proyektor rusak di {loc}", description: "Proyektor di {loc} tidak mau menyala, dosen harus pindah ruangan saat kuliah." },
    { title: "Keran air bocor di {loc}", description: "Keran di {loc} bocor terus-menerus, air terbuang dan lantai licin." },
    { title: "Stop kontak tidak berfungsi di {loc}", description: "Sebagian besar stop kontak di {loc} tidak ada arus, mahasiswa kesulitan mengisi daya laptop." }
  ]
};

// Bobot kategori kira-kira mengikuti laporan nyata: "Lainnya" & sampah paling sering.
const CATEGORY_WEIGHTS: [ReportCategory, number][] = [
  ["OTHER", 30], ["SAMPAH", 25], ["POTHOLE", 18], ["CRACK", 15], ["CORROSION", 12]
];
const STATUS_WEIGHTS: [ReportStatus, number][] = [
  ["RESOLVED", 35], ["IN_PROGRESS", 20], ["VERIFIED", 15], ["SUBMITTED", 30]
];

function weighted<T>(random: ReturnType<typeof createRandom>, entries: [T, number][]) {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = random.next() * total;
  for (const [value, w] of entries) {
    roll -= w;
    if (roll < 0) return value;
  }
  return entries[entries.length - 1][0];
}

// --- Bahan aspirasi, komentar, wacana ----------------------------------------------------

const ASPIRATIONS = [
  { title: "Tambah jam operasional lab komputer", content: "Lab komputer tutup jam 16.00, padahal banyak tugas praktikum yang butuh software berlisensi. Bisa diperpanjang sampai 20.00?" },
  { title: "Perbanyak colokan di ruang kelas", content: "Hampir semua mahasiswa bawa laptop, tapi colokan di kelas cuma 2. Mohon ditambah terminal listrik." },
  { title: "Air minum isi ulang gratis", content: "Usul ada dispenser air minum isi ulang di tiap gedung supaya mengurangi botol plastik." },
  { title: "Jadwal bus kampus kurang jelas", content: "Jadwal bus kampus sering berubah tanpa info. Bisa dibuat jadwal tetap yang diumumkan di aplikasi?" },
  { title: "Ruang diskusi kelompok", content: "Butuh ruang diskusi kecil yang bisa dipesan untuk kerja kelompok, perpustakaan sering penuh." },
  { title: "Penerangan jalan menuju parkiran", content: "Jalan dari Gedung D ke parkiran motor gelap setelah magrib, rawan untuk mahasiswa yang pulang malam." },
  { title: "Mushola gedung kimia sempit", content: "Mushola di gedung kimia terlalu kecil, saat dzuhur antre panjang. Mohon diperluas atau ditambah." },
  { title: "Kursi kelas rusak", content: "Banyak kursi lipat di ruang kuliah yang patah sandarannya. Sudah lama tidak diganti." },
  { title: "Kanopi untuk jalur antar gedung", content: "Saat hujan mahasiswa basah kuyup pindah gedung. Usul dipasang kanopi di jalur utama." },
  { title: "Menu kantin lebih bervariasi", content: "Menu kantin hampir sama setiap hari dan harganya naik. Bisa ditambah tenant baru?" },
  { title: "Loker untuk mahasiswa", content: "Mahasiswa praktikum harus bawa barang banyak. Usul disediakan loker berbayar murah." },
  { title: "Koneksi WiFi saat ujian online", content: "WiFi sering lambat saat ujian online serentak. Mohon kapasitas bandwidth ditambah di jam ujian." },
  { title: "Sepeda kampus", content: "Bagaimana kalau ada program peminjaman sepeda untuk pindah antar fakultas?" },
  { title: "Tempat parkir sepeda", content: "Belum ada rak sepeda yang layak, sepeda sering diparkir sembarangan." },
  { title: "Ruang laktasi", content: "Belum ada ruang laktasi untuk dosen/staf/mahasiswa yang menyusui di lingkungan FMIPA." },
  { title: "Papan informasi digital", content: "Pengumuman masih ditempel di mading kertas, sering terlewat. Usul papan info digital di lobi." },
  { title: "Akses kursi roda", content: "Gedung Fisika belum punya ramp, mahasiswa disabilitas kesulitan masuk." },
  { title: "Jam buka klinik kampus", content: "Klinik kampus tutup terlalu cepat. Mahasiswa yang kuliah sore tidak sempat berobat." }
] as const;

const COMMENTS = [
  "Setuju banget, ini sudah lama dikeluhkan.", "Semoga cepat ditindaklanjuti 🙏", "Aku juga ngalamin hal yang sama minggu lalu.",
  "Mungkin bisa diajukan lewat BEM juga biar lebih cepat.", "Sudah pernah ada yang lapor ke bagian umum belum?",
  "Tambahan: kondisi di gedung sebelah juga mirip.", "Ide bagus! Kalau perlu galang dukungan, aku ikut.",
  "Kemarin sempat dicek petugas tapi belum ada perbaikan.", "Ini penting buat keselamatan, tolong diprioritaskan.",
  "Setuju, tapi perlu dipikirkan juga biaya perawatannya.", "Terima kasih sudah menyuarakan ini!", "Up, biar dilihat admin."
] as const;

const POLICIES = [
  { title: "Wajib Membawa Tumbler di Area Kampus", content: "Diusulkan larangan penjualan air minum kemasan di kantin dan penyediaan stasiun isi ulang di tiap gedung." },
  { title: "Kuliah Hybrid untuk Mata Kuliah Umum", content: "Mata kuliah umum dengan peserta besar diusulkan dapat diikuti secara daring maupun luring." },
  { title: "Larangan Merokok di Seluruh Area FMIPA", content: "Seluruh area FMIPA, termasuk parkiran, diusulkan menjadi kawasan tanpa rokok." },
  { title: "Perpanjangan Batas Waktu Pengisian KRS", content: "Batas pengisian KRS diusulkan diperpanjang satu minggu untuk mengurangi kendala server." },
  { title: "Penambahan Shuttle Bus Malam", content: "Shuttle kampus diusulkan beroperasi hingga pukul 21.00 pada hari kerja." }
] as const;

const IMAGES = [
  "https://res.cloudinary.com/demo/image/upload/sample.jpg",
  "https://res.cloudinary.com/demo/image/upload/cld-sample-2.jpg",
  "https://res.cloudinary.com/demo/image/upload/cld-sample-3.jpg",
  "https://res.cloudinary.com/demo/image/upload/cld-sample-4.jpg",
  "https://res.cloudinary.com/demo/image/upload/cld-sample-5.jpg",
  "https://res.cloudinary.com/demo/image/upload/samples/landscapes/architecture-signs.jpg"
] as const;

// --- Generator ----------------------------------------------------------------------------

export interface GeneratedSeedUsers {
  adminId: string;
  /** Mahasiswa & dosen terverifikasi; dipakai sebagai pelapor, pemberi upvote, dan pemilih. */
  memberIds: string[];
  studentIds: string[];
}

export interface GeneratedSeedSummary {
  reports: number;
  posts: number;
  comments: number;
  policies: number;
  votes: number;
}

export async function seedGeneratedContent(users: GeneratedSeedUsers, scale = 1): Promise<GeneratedSeedSummary> {
  const random = createRandom(20261204);
  const now = Date.now();
  const at = (ms: number) => new Date(Math.min(ms, now - 5 * 60 * 1000));

  // Laporan fasilitas: tersebar 60 hari terakhir supaya grafik & SLA dashboard terisi.
  const reportCount = Math.round(48 * scale);
  const reports: Prisma.ReportCreateManyInput[] = [];
  const reportUpvotes: Prisma.ReportUpvoteCreateManyInput[] = [];
  const notifications: Prisma.NotificationCreateManyInput[] = [];

  for (let i = 0; i < reportCount; i += 1) {
    const id = crypto.randomUUID();
    const category = weighted(random, CATEGORY_WEIGHTS);
    const template = random.pick(REPORT_TEMPLATES[category]);
    const loc = random.pick(LOCATIONS);
    const authorId = random.pick(users.studentIds);

    // Laporan yang masih SUBMITTED cenderung baru; yang selesai cenderung lama.
    let status = weighted(random, STATUS_WEIGHTS);
    const createdAgo = status === "SUBMITTED" ? random.int(1, 6 * 24) * HOUR : random.int(2, 60) * DAY + random.int(0, 23) * HOUR;
    const createdAt = now - createdAgo;

    let verifiedAt: number | null = null;
    let inProgressAt: number | null = null;
    let resolvedAt: number | null = null;
    if (status !== "SUBMITTED") verifiedAt = createdAt + random.int(1, 40) * HOUR;
    if (status === "IN_PROGRESS" || status === "RESOLVED") inProgressAt = (verifiedAt ?? createdAt) + random.int(2, 72) * HOUR;
    if (status === "RESOLVED") resolvedAt = (inProgressAt ?? createdAt) + random.int(6, 7 * 24) * HOUR;
    // Jaga urutan waktu tetap masuk akal: tahap yang "belum terjadi" diturunkan statusnya.
    if (resolvedAt && resolvedAt >= now) { resolvedAt = null; status = "IN_PROGRESS"; }
    if (inProgressAt && inProgressAt >= now) { inProgressAt = null; status = "VERIFIED"; }
    if (verifiedAt && verifiedAt >= now) { verifiedAt = null; status = "SUBMITTED"; }

    const voters = random.sample(users.memberIds.filter((u) => u !== authorId), random.int(0, Math.min(9, users.memberIds.length - 1)));
    voters.forEach((userId) => reportUpvotes.push({ userId, reportId: id, createdAt: at(createdAt + random.int(1, 48) * HOUR) }));

    reports.push({
      id,
      authorId,
      title: template.title.replace("{loc}", loc),
      description: template.description.replace("{loc}", loc),
      category,
      location: loc,
      imageUrl: random.pick(IMAGES),
      status,
      upvoteCount: voters.length,
      createdAt: new Date(createdAt),
      verifiedAt: verifiedAt ? new Date(verifiedAt) : null,
      inProgressAt: inProgressAt ? new Date(inProgressAt) : null,
      resolvedAt: resolvedAt ? new Date(resolvedAt) : null
    });

    const notify = (recipientId: string, actorId: string, type: NotificationType, when: number, isRead: boolean) =>
      notifications.push({ recipientId, actorId, type, reportId: id, isRead, createdAt: new Date(when) });
    notify(users.adminId, authorId, "NEW_REPORT", createdAt, status !== "SUBMITTED");
    const lastChange = resolvedAt ?? inProgressAt ?? verifiedAt;
    if (lastChange) notify(authorId, users.adminId, "REPORT_STATUS_CHANGED", lastChange, random.next() < 0.6);
  }

  await prisma.report.createMany({ data: reports });
  await prisma.reportUpvote.createMany({ data: reportUpvotes, skipDuplicates: true });

  // Aspirasi + komentar + upvote.
  const postCount = Math.round(ASPIRATIONS.length * scale);
  let commentTotal = 0;
  for (let i = 0; i < postCount; i += 1) {
    const base = ASPIRATIONS[i % ASPIRATIONS.length];
    const round = Math.floor(i / ASPIRATIONS.length);
    const authorId = random.pick(users.memberIds);
    const createdAt = now - random.int(1, 45 * 24) * HOUR;
    const post = await prisma.post.create({
      data: {
        authorId,
        title: round === 0 ? base.title : `${base.title} (${round + 1})`,
        content: base.content,
        imageUrl: random.next() < 0.35 ? random.pick(IMAGES) : null,
        createdAt: new Date(createdAt)
      },
      select: { id: true }
    });

    const commenters = random.sample(users.memberIds, random.int(0, 5));
    for (const [index, commenter] of commenters.entries()) {
      const commentAt = createdAt + (index + 1) * random.int(1, 20) * HOUR;
      await prisma.comment.create({
        data: { authorId: commenter, postId: post.id, content: random.pick(COMMENTS), createdAt: at(commentAt) }
      });
      if (commenter !== authorId) {
        notifications.push({ recipientId: authorId, actorId: commenter, type: "COMMENT_ON_POST", postId: post.id, isRead: random.next() < 0.5, createdAt: at(commentAt) });
      }
    }
    commentTotal += commenters.length;

    const upvoters = random.sample(users.memberIds.filter((u) => u !== authorId), random.int(0, 12));
    await prisma.postUpvote.createMany({
      data: upvoters.map((userId) => ({ userId, postId: post.id, createdAt: at(createdAt + random.int(1, 72) * HOUR) })),
      skipDuplicates: true
    });
  }

  // Wacana kebijakan dengan banyak suara.
  const policyCount = Math.max(1, Math.round(POLICIES.length * Math.min(scale, 1)));
  let voteTotal = 0;
  for (let i = 0; i < policyCount; i += 1) {
    const base = POLICIES[i];
    const createdAt = now - random.int(2, 30) * DAY;
    const policy = await prisma.policy.create({
      data: {
        authorId: users.adminId,
        title: base.title,
        content: base.content,
        status: i < policyCount - 1 ? "ACTIVE" : "CLOSED",
        createdAt: new Date(createdAt)
      },
      select: { id: true }
    });
    const agreeRate = 0.35 + random.next() * 0.5;
    const voters = random.sample(users.memberIds, random.int(Math.ceil(users.memberIds.length / 2), users.memberIds.length));
    await prisma.vote.createMany({
      data: voters.map((userId) => ({
        userId,
        policyId: policy.id,
        choice: random.next() < agreeRate ? "AGREE" : "DISAGREE",
        createdAt: at(createdAt + random.int(1, 96) * HOUR)
      }))
    });
    voteTotal += voters.length;
    for (const commenter of random.sample(voters, random.int(1, 3))) {
      await prisma.comment.create({ data: { authorId: commenter, policyId: policy.id, content: random.pick(COMMENTS), createdAt: at(createdAt + random.int(2, 72) * HOUR) } });
      commentTotal += 1;
    }
  }

  await prisma.notification.createMany({ data: notifications });

  return { reports: reportCount, posts: postCount, comments: commentTotal, policies: policyCount, votes: voteTotal };
}
