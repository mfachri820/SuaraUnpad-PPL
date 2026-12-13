// Seed TAMBAHAN (add-only) untuk database yang sudah berisi data, mis. staging.
// Tidak menghapus apa pun: hanya menambah akun demo + data contoh (laporan fasilitas,
// aspirasi, komentar, wacana, suara) lewat generator di seed-generated.ts.
//
// Akun demo sengaja TIDAK bisa dipakai login dan tidak bisa bentrok dengan akun asli:
// - email ber-domain .test (domain cadangan RFC 2606),
// - studentId berawalan "DEMO-" (bukan format NPM),
// - tanpa password dan tanpa nomor HP (nomor HP fiktif bisa saja milik orang sungguhan).
// Laporan & wacana demo memakai admin demo sendiri supaya admin asli tidak dibanjiri notifikasi.
//
// Pemakaian:
//   lokal   : SEED_EXTRA_CONFIRM=<nama database> npm run db:seed:extra
//   staging : job manual "suara-cmd-stg" di pipeline GitLab (lihat README), menjalankan
//             bundle seed/seed-extra.cjs di dalam image aplikasi dengan DB_URL dari cluster.
//   volume  : SEED_SCALE=2 ...   ulangi meski data demo sudah ada: SEED_EXTRA_FORCE=1 ...
import "dotenv/config";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getDatabaseUrl } from "@/lib/databaseUrl";
import { FMIPA_FACULTY, FMIPA_MAJORS } from "@/lib/fmipa";
import { resolveSeedScale, seedGeneratedContent } from "./seed-generated";
import { uploadSeedImages } from "./seed-images";

const DEMO_DOMAIN = "demo.suara-mipa.test";

const DEMO_STUDENT_NAMES = [
  "Ahmad Fauzi", "Bella Anggraini", "Citra Maharani", "Daffa Hidayat", "Eka Wulandari", "Farhan Maulana",
  "Gita Puspita", "Hanif Rahman", "Indah Kusuma", "Joko Susilo", "Kirana Larasati", "Luthfi Akbar",
  "Melati Ayuningtyas", "Naufal Hakim", "Olivia Rahayu", "Prasetyo Wibowo"
] as const;

const DEMO_LECTURERS = ["Dr. Sri Handayani", "Dr. Bambang Kurniawan"] as const;

type DemoAccount = {
  email: string;
  role: "ADMIN" | "LECTURER" | "STUDENT";
  profile: Omit<Prisma.UserCreateInput, "email" | "role">;
};

function slug(name: string) {
  return name.toLowerCase().replace(/^dr\.\s*/, "").replace(/[^a-z]+/g, ".").replace(/(^\.|\.$)/g, "");
}

function demoAccounts(): DemoAccount[] {
  const admin: DemoAccount = {
    email: `admin@${DEMO_DOMAIN}`,
    role: "ADMIN",
    profile: { adminProfile: { create: { fullName: "Admin Demo", department: "Data contoh" } } }
  };
  const lecturers = DEMO_LECTURERS.map((fullName): DemoAccount => ({
    email: `${slug(fullName)}@${DEMO_DOMAIN}`,
    role: "LECTURER",
    profile: { lecturerProfile: { create: { fullName, faculty: FMIPA_FACULTY } } }
  }));
  const students = DEMO_STUDENT_NAMES.map((fullName, index): DemoAccount => ({
    email: `${slug(fullName)}@${DEMO_DOMAIN}`,
    role: "STUDENT",
    profile: {
      studentProfile: {
        create: {
          fullName,
          studentId: `DEMO-${String(index + 1).padStart(4, "0")}`,
          faculty: FMIPA_FACULTY,
          major: FMIPA_MAJORS[index % FMIPA_MAJORS.length]
        }
      }
    }
  }));
  return [admin, ...lecturers, ...students];
}

/** Host & nama database dari DATABASE_URL (lokal) atau DB_URL (cluster), tanpa kredensial. */
function describeTarget() {
  const raw = getDatabaseUrl();
  if (!raw) throw new Error("DATABASE_URL / DB_URL belum di-set.");
  const url = new URL(raw);
  return { host: url.hostname, database: url.pathname.replace(/^\//, "") };
}

// Selalu wajib konfirmasi, juga untuk "localhost": staging dijangkau lewat kubectl port-forward
// sehingga host-nya pun terlihat seperti localhost.
function assertConfirmed(target: { host: string; database: string }) {
  if (process.env.SEED_EXTRA_CONFIRM !== target.database) {
    throw new Error(
      `Konfirmasi target ${target.host}/${target.database}: jalankan ulang dengan SEED_EXTRA_CONFIRM=${target.database}`
    );
  }
}

async function upsertDemoAccounts() {
  const accounts = demoAccounts();
  const users = await prisma.$transaction(
    accounts.map((account) =>
      prisma.user.upsert({
        where: { email: account.email },
        update: {},
        create: { email: account.email, role: account.role, isVerified: true, passwordHash: null, ...account.profile },
        select: { id: true }
      })
    )
  );
  return users.map((user, index) => ({ id: user.id, role: accounts[index].role }));
}

async function main() {
  const target = describeTarget();
  assertConfirmed(target);
  console.log(`Target: ${target.host}/${target.database} (add-only, tidak ada data yang dihapus)`);

  const accounts = await upsertDemoAccounts();
  const admin = accounts.find((a) => a.role === "ADMIN");
  if (!admin) throw new Error("Akun admin demo tidak terbuat.");
  const adminId = admin.id;
  const members = accounts.filter((a) => a.role !== "ADMIN");
  const studentIds = members.filter((a) => a.role === "STUDENT").map((a) => a.id);
  console.log(`✔ ${accounts.length} akun demo siap (@${DEMO_DOMAIN}, tidak bisa login)`);

  const existing = await prisma.report.count({ where: { authorId: { in: studentIds } } });
  if (existing > 0 && process.env.SEED_EXTRA_FORCE !== "1") {
    console.log(`• Dilewati: akun demo sudah punya ${existing} laporan. Pakai SEED_EXTRA_FORCE=1 untuk menambah lagi.`);
    return;
  }

  await uploadSeedImages();
  const scale = resolveSeedScale();
  const summary = await seedGeneratedContent({ adminId, memberIds: members.map((a) => a.id), studentIds }, scale);
  console.log(
    `✔ Ditambahkan (skala ${scale}x): ${summary.reports} laporan fasilitas, ${summary.posts} aspirasi, ` +
      `${summary.comments} komentar, ${summary.policies} wacana, ${summary.votes} suara`
  );
}

main()
  .catch((error) => {
    console.error("Seed tambahan gagal:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
