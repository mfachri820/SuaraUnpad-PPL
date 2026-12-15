<!-- <img width="1920" height="1080" alt="Unpad" src="https://github.com/user-attachments/assets/7f08addb-9ec7-4ba8-b167-424f15bc76ec" />

# 🌆 Platform Partisipasi Publik – SDG 11

## 📌 Pendahuluan

Platform ini dibangun untuk mendukung partisipasi publik dalam pembangunan kota yang inklusif dan berkelanjutan, sejalan dengan:

- **SDG 11.3**: Meningkatkan urbanisasi yang inklusif dan berkelanjutan melalui sistem pemungutan suara (voting) kebijakan.
- **SDG 11.7**: Menyediakan akses universal ke ruang publik yang aman dan inklusif melalui pelaporan kerusakan fasilitas umum.

Aplikasi ini menghubungkan warga dan pihak berwenang dalam satu ekosistem digital yang transparan, real-time, dan akuntabel.

---

# 👥 User Personas

## Persona A – Budi (Warga / Mahasiswa Peduli)

- Ingin melaporkan jalan rusak dengan cepat.
- Tidak ingin melalui birokrasi berbelit.
- Ingin tahu progres perbaikan secara transparan.
- Peduli terhadap kebijakan publik.

## Persona B – Siti (Pejabat Publik / Dosen)

- Membutuhkan data real-time untuk menentukan prioritas anggaran.
- Ingin mendengar aspirasi warga secara transparan.
- Membutuhkan dashboard manajemen laporan yang efisien.

---

# 🗺️ User Journey Map

## 🛠️ Skenario Pelaporan

1. Melihat lampu jalan mati.
2. Membuka aplikasi.
3. Foto & kirim laporan.
4. Menerima notifikasi: _"Sedang Diperbaiki"_.
5. Menerima notifikasi: _"Selesai"_.

## 🗳️ Skenario Voting

1. Menerima push notification kebijakan baru.
2. Membaca ringkasan kebijakan.
3. Melihat diskusi warga.
4. Klik **"Setuju"**.
5. Melihat grafik dukungan meningkat secara real-time.

---

# 🧭 Peta Navigasi (Sitemap)

Aplikasi menggunakan **Bottom Navigation** dengan 4 pilar utama:

1. **Beranda (Home)**
   Ringkasan aktivitas dan laporan di sekitar pengguna.

2. **Lapor (Report)**
   Peta interaktif dan formulir pengaduan fasilitas publik.

3. **Kebijakan (Policy)**
   Modul siaran kebijakan dan voting warga.

4. **Profil (Profile)**
   Riwayat laporan, status verifikasi, dan pengaturan akun.

# 🎨 Prinsip Desain & UX

### 🎨 Warna

- Kuning SDG 11: `#F99D26` (CTA & elemen aksi) (Selebihnya diserahkan ke tim FE)

### ♿ Aksesibilitas

- Kontras tinggi
- Tombol besar
- Mudah digunakan semua kalangan usia

### 🔔 Feedback Loop

Setiap perubahan status laporan wajib mengirim **push notification** ke pengguna.

# 🎯 Outcome

Platform ini diharapkan mampu:

- Meningkatkan partisipasi warga dalam kebijakan publik.
- Mempercepat respons terhadap kerusakan fasilitas umum.
- Mewujudkan tata kelola kota yang transparan dan berbasis data.
- Mendukung SDG 11 secara konkret melalui teknologi digital.

---

# 🛠️ Dokumentasi Teknis

## Demo UAS lokal (tanpa layanan pihak ketiga)

Semua jalan di laptop: Postgres dan MinIO lewat Docker, login email + password, gambar contoh
disimpan di MinIO lokal, dan AI laporan diganti tebakan kata kunci lokal (`REPORT_AI_ENABLED=false`).

```bash
npm ci
cp .env.example .env          # isi JWT_SECRET (openssl rand -base64 48) dan SEED_PASSWORD
npm run services:up           # Postgres + MinIO + buat bucket
npm run db:deploy             # migrasi
npm run db:seed               # akun contoh, data contoh, upload gambar contoh ke MinIO
npm run dev                   # http://localhost:3000
```

Akun contoh (password = `SEED_PASSWORD`, atau password acak yang dicetak `db:seed` bila kosong):

| Role                     | Email                                                            | Bisa                                                                    |
| :----------------------- | :--------------------------------------------------------------- | :---------------------------------------------------------------------- |
| ADMIN                    | `admin@unpad.ac.id`                                              | Panel `/admin`: antrean laporan fasilitas, moderasi, pengumuman, wacana |
| LECTURER                 | `dosen@unpad.ac.id`                                              | Aspirasi, komentar, voting wacana, laporan                              |
| STUDENT                  | `budi@mail.unpad.ac.id` (dan mahasiswa lain di `prisma/seed.ts`) | Aspirasi, komentar, voting wacana, laporan                              |
| STUDENT belum verifikasi | `belumverif@mail.unpad.ac.id`                                    | Hanya halaman `/verify-notice`                                          |

**RBAC**: role disimpan di JWT saat login. `proxy.ts` menolak `/api/admin/*` untuk non-admin (403) dan
mengalihkan halaman (`/admin/*` hanya admin, `/report` bukan untuk admin); setiap route admin juga memeriksa
ulang dengan `requireAdmin`, dan aksi partisipasi (posting, laporan, voting) menolak admin dengan `requireUser`.

- [Development lokal (Postgres lokal, seeder, test)](docs/DEVELOPMENT.md)
- [API contract & arahan frontend (moderasi, pengumuman)](docs/API_CONTRACT_FE.md)
- [Setup AWS staging + CI/CD](docs/SETUP_AWS_CICD.md) (lama, sebelum pindah ke platform Unpad) -->

## Test akses admin untuk UAS

Gunakan Node.js 24. Jalankan dari direktori repo.

```bash
npm ci
npm test -- tests/unit/admin-access.test.ts
```

Vitest menjalankan dua kasus pada `GET /api/admin/flags`. Admin dapat mengambil antrean moderasi (`200`) / `oke`, sedangkan mahasiswa ditolak (`403`)/`forbidden`. Test ini menggunakan mock service moderasi sehingga dapat dijalankan tanpa server Next.js, database, atau akun staging.
