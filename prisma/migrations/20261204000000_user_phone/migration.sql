-- Nomor HP pengguna untuk kontak pelapor oleh admin (opsional, diisi dari halaman profil).
ALTER TABLE "users" ADD COLUMN "phone" VARCHAR(20);
