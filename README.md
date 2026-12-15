## Test akses admin untuk UAS

Gunakan Node.js 24. Jalankan dari direktori repo.

```bash
npm ci
npm test -- tests/unit/admin-access.test.ts
```

Vitest menjalankan dua kasus pada `GET /api/admin/flags`. Admin dapat mengambil antrean moderasi (`200`) / `oke`, sedangkan mahasiswa ditolak (`403`)/`forbidden`. Test ini menggunakan mock service moderasi sehingga dapat dijalankan tanpa server Next.js, database, atau akun staging.
