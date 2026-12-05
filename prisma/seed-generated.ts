// Data contoh dalam jumlah banyak untuk demo & pengujian manual (dashboard SLA, antrean admin,
// feed, wacana). Dipanggil dari prisma/seed.ts setelah konten "cerita" yang ditulis tangan.
//
// - Deterministik: PRNG ber-seed tetap, jadi setiap `npm run db:reset` menghasilkan data yang sama.
// - Volume bisa dinaikkan: SEED_SCALE=3 npm run db:reset  -> 3x laporan, aspirasi, wacana.
import type { Prisma, ReportCategory, ReportStatus } from "@prisma/client";
import { randomUUID } from "node:crypto";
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

type Random = ReturnType<typeof createRandom>;

function weighted<T>(random: Random, entries: readonly (readonly [T, number])[]): T {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = random.next() * total;
  for (const [value, w] of entries) {
    roll -= w;
    if (roll < 0) return value;
  }
  // Hanya tercapai karena pembulatan floating point: pakai entri terakhir.
  const last = entries.at(-1);
  if (!last) throw new Error("Daftar bobot tidak boleh kosong");
  return last[0];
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
// Semua baris dibangun di memori dengan UUID yang sudah ditentukan, lalu disimpan sekaligus
// per tabel dengan createMany (tanpa await di dalam loop, dan jauh lebih cepat).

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

interface SeedContext {
  random: Random;
  users: GeneratedSeedUsers;
  now: number;
  /** Waktu dibatasi sedikit sebelum "sekarang" supaya tidak ada data dari masa depan. */
  at: (ms: number) => Date;
}

interface SeedRows {
  reports: Prisma.ReportCreateManyInput[];
  reportUpvotes: Prisma.ReportUpvoteCreateManyInput[];
  posts: Prisma.PostCreateManyInput[];
  postUpvotes: Prisma.PostUpvoteCreateManyInput[];
  policies: Prisma.PolicyCreateManyInput[];
  votes: Prisma.VoteCreateManyInput[];
  comments: Prisma.CommentCreateManyInput[];
  notifications: Prisma.NotificationCreateManyInput[];
}

const STATUS_ORDER: ReportStatus[] = ["SUBMITTED", "VERIFIED", "IN_PROGRESS", "RESOLVED"];

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));

interface ReportTimeline {
  status: ReportStatus;
  createdAt: number;
  verifiedAt: number | null;
  inProgressAt: number | null;
  resolvedAt: number | null;
}

/** Status + timestamp tiap tahap yang konsisten (urut, dan tidak ada yang di masa depan). */
function buildReportTimeline({ random, now }: SeedContext): ReportTimeline {
  const status = weighted(random, STATUS_WEIGHTS);
  // Laporan yang masih SUBMITTED cenderung baru; yang sudah diproses cenderung lebih lama.
  const createdAgo = status === "SUBMITTED" ? random.int(1, 6 * 24) * HOUR : random.int(2, 60) * DAY + random.int(0, 23) * HOUR;
  const createdAt = now - createdAgo;
  const reached = (target: ReportStatus) => STATUS_ORDER.indexOf(status) >= STATUS_ORDER.indexOf(target);

  const verifiedAt = reached("VERIFIED") ? createdAt + random.int(1, 40) * HOUR : null;
  const inProgressAt = verifiedAt !== null && reached("IN_PROGRESS") ? verifiedAt + random.int(2, 72) * HOUR : null;
  const resolvedAt = inProgressAt !== null && reached("RESOLVED") ? inProgressAt + random.int(6, 7 * 24) * HOUR : null;

  // Tahap yang jatuh di masa depan dianggap belum terjadi: status mundur ke tahap terakhir yang sudah lewat.
  const stages: [ReportStatus, number | null][] = [["VERIFIED", verifiedAt], ["IN_PROGRESS", inProgressAt], ["RESOLVED", resolvedAt]];
  const happened = stages.filter(([, time]) => time !== null && time < now);
  const kept = (target: ReportStatus) => happened.find(([stage]) => stage === target)?.[1] ?? null;

  return {
    status: happened.at(-1)?.[0] ?? "SUBMITTED",
    createdAt,
    verifiedAt: kept("VERIFIED"),
    inProgressAt: kept("IN_PROGRESS"),
    resolvedAt: kept("RESOLVED")
  };
}

function addReport(ctx: SeedContext, rows: SeedRows) {
  const { random, users, at } = ctx;
  const id = randomUUID();
  const category = weighted(random, CATEGORY_WEIGHTS);
  const template = random.pick(REPORT_TEMPLATES[category]);
  const loc = random.pick(LOCATIONS);
  const authorId = random.pick(users.studentIds);
  const timeline = buildReportTimeline(ctx);

  const voters = random.sample(users.memberIds.filter((u) => u !== authorId), random.int(0, Math.min(9, users.memberIds.length - 1)));
  for (const userId of voters) {
    rows.reportUpvotes.push({ userId, reportId: id, createdAt: at(timeline.createdAt + random.int(1, 48) * HOUR) });
  }

  rows.reports.push({
    id,
    authorId,
    title: template.title.replace("{loc}", loc),
    description: template.description.replace("{loc}", loc),
    category,
    location: loc,
    imageUrl: random.pick(IMAGES),
    status: timeline.status,
    upvoteCount: voters.length,
    createdAt: new Date(timeline.createdAt),
    verifiedAt: toDate(timeline.verifiedAt),
    inProgressAt: toDate(timeline.inProgressAt),
    resolvedAt: toDate(timeline.resolvedAt)
  });

  rows.notifications.push({
    recipientId: users.adminId, actorId: authorId, type: "NEW_REPORT", reportId: id,
    isRead: timeline.status !== "SUBMITTED", createdAt: new Date(timeline.createdAt)
  });
  const lastChange = timeline.resolvedAt ?? timeline.inProgressAt ?? timeline.verifiedAt;
  if (lastChange !== null) {
    rows.notifications.push({
      recipientId: authorId, actorId: users.adminId, type: "REPORT_STATUS_CHANGED", reportId: id,
      isRead: random.next() < 0.6, createdAt: new Date(lastChange)
    });
  }
}

function addPost(ctx: SeedContext, rows: SeedRows, index: number) {
  const { random, users, now, at } = ctx;
  const base = ASPIRATIONS[index % ASPIRATIONS.length];
  const round = Math.floor(index / ASPIRATIONS.length);
  const id = randomUUID();
  const authorId = random.pick(users.memberIds);
  const createdAt = now - random.int(1, 45 * 24) * HOUR;

  rows.posts.push({
    id,
    authorId,
    title: round === 0 ? base.title : `${base.title} (${round + 1})`,
    content: base.content,
    imageUrl: random.next() < 0.35 ? random.pick(IMAGES) : null,
    createdAt: new Date(createdAt)
  });

  random.sample(users.memberIds, random.int(0, 5)).forEach((commenter, order) => {
    const commentAt = at(createdAt + (order + 1) * random.int(1, 20) * HOUR);
    rows.comments.push({ authorId: commenter, postId: id, content: random.pick(COMMENTS), createdAt: commentAt });
    if (commenter !== authorId) {
      rows.notifications.push({
        recipientId: authorId, actorId: commenter, type: "COMMENT_ON_POST", postId: id,
        isRead: random.next() < 0.5, createdAt: commentAt
      });
    }
  });

  for (const userId of random.sample(users.memberIds.filter((u) => u !== authorId), random.int(0, 12))) {
    rows.postUpvotes.push({ userId, postId: id, createdAt: at(createdAt + random.int(1, 72) * HOUR) });
  }
}

function addPolicy(ctx: SeedContext, rows: SeedRows, index: number, isLast: boolean) {
  const { random, users, now, at } = ctx;
  const base = POLICIES[index];
  const id = randomUUID();
  const createdAt = now - random.int(2, 30) * DAY;

  rows.policies.push({
    id,
    authorId: users.adminId,
    title: base.title,
    content: base.content,
    status: isLast ? "CLOSED" : "ACTIVE",
    createdAt: new Date(createdAt)
  });

  const agreeRate = 0.35 + random.next() * 0.5;
  const voters = random.sample(users.memberIds, random.int(Math.ceil(users.memberIds.length / 2), users.memberIds.length));
  for (const userId of voters) {
    rows.votes.push({
      userId,
      policyId: id,
      choice: random.next() < agreeRate ? "AGREE" : "DISAGREE",
      createdAt: at(createdAt + random.int(1, 96) * HOUR)
    });
  }
  for (const commenter of random.sample(voters, random.int(1, 3))) {
    rows.comments.push({ authorId: commenter, policyId: id, content: random.pick(COMMENTS), createdAt: at(createdAt + random.int(2, 72) * HOUR) });
  }
}

export async function seedGeneratedContent(users: GeneratedSeedUsers, scale = 1): Promise<GeneratedSeedSummary> {
  const now = Date.now();
  const ctx: SeedContext = {
    random: createRandom(20261204),
    users,
    now,
    at: (ms) => new Date(Math.min(ms, now - 5 * 60 * 1000))
  };
  const rows: SeedRows = {
    reports: [], reportUpvotes: [], posts: [], postUpvotes: [],
    policies: [], votes: [], comments: [], notifications: []
  };

  // Laporan fasilitas tersebar 60 hari terakhir supaya grafik & SLA dashboard terisi.
  const reportCount = Math.round(48 * scale);
  for (let i = 0; i < reportCount; i += 1) addReport(ctx, rows);

  const postCount = Math.round(ASPIRATIONS.length * scale);
  for (let i = 0; i < postCount; i += 1) addPost(ctx, rows, i);

  const policyCount = Math.max(1, Math.round(POLICIES.length * Math.min(scale, 1)));
  for (let i = 0; i < policyCount; i += 1) addPolicy(ctx, rows, i, i === policyCount - 1);

  // Urutan mengikuti foreign key: induk dulu, lalu turunannya.
  await prisma.$transaction([
    prisma.report.createMany({ data: rows.reports }),
    prisma.post.createMany({ data: rows.posts }),
    prisma.policy.createMany({ data: rows.policies }),
    prisma.reportUpvote.createMany({ data: rows.reportUpvotes, skipDuplicates: true }),
    prisma.postUpvote.createMany({ data: rows.postUpvotes, skipDuplicates: true }),
    prisma.vote.createMany({ data: rows.votes, skipDuplicates: true }),
    prisma.comment.createMany({ data: rows.comments }),
    prisma.notification.createMany({ data: rows.notifications })
  ]);

  return {
    reports: rows.reports.length,
    posts: rows.posts.length,
    comments: rows.comments.length,
    policies: rows.policies.length,
    votes: rows.votes.length
  };
}
