# ClassMU API — Backend REST API & PostgreSQL

Repositori Backend REST API untuk aplikasi mobile **ClassMU (Sistem Broadcast Message Info Perkuliahan)** menggunakan **Node.js (Express)** dan **PostgreSQL (3NF)**.

## 1. Deskripsi Layanan

Backend ini melayani pertukaran data berformat JSON dengan autentikasi **JWT (`Authorization: Bearer <JWT_TOKEN>`)**, enkripsi password **bcrypt**, serta pembatasan hak akses (**RBAC**) untuk tiga peran utama:
1. **Admin**: Manajemen akun pengguna (CRUD + reset kata sandi + proteksi hapus diri sendiri).
2. **Dosen**: Membuat, mengedit (dengan stempel `updated_at`), dan menghapus pesan broadcast pada mata kuliah yang diampu.
3. **Mahasiswa**: Melihat daftar pengumuman sesuai mata kuliah KRS dan menandai status baca (`detail_broadcast`).

## 2. Cara Menjalankan Lokal

1. Buat database PostgreSQL bernama `classmu_db` lalu jalankan skema:
   ```bash
   psql -U postgres -d classmu_db -f database/schema_postgresql.sql
   ```
2. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL` serta `JWT_SECRET`.
3. Install dependensi dan jalankan server:
   ```bash
   npm install
   npm run dev
   ```
4. Server berjalan di `http://localhost:8080/api/` (dari Emulator Android dapat diakses melalui `http://10.0.2.2:8080/api/`).

## 3. Daftar Endpoint Utama

| Method | Endpoint | Role | Keterangan |
|---|---|---|---|
| `GET` | `/api/health` | Publik | Cek status server |
| `POST` | `/api/auth/login` | Semua | Login & dapatkan token JWT |
| `GET` | `/api/users` | Admin | Daftar seluruh akun pengguna |
| `POST` | `/api/users` | Admin | Tambah akun baru (validasi duplikat) |
| `PUT` | `/api/users/:id` | Admin | Perbarui profil, role, & status akun |
| `POST` | `/api/users/:id/reset-password` | Admin | Reset kata sandi pengguna |
| `DELETE` | `/api/users/:id` | Admin | Hapus pengguna (selain akun sendiri) |
| `GET` | `/api/courses` | Dosen, Mahasiswa | Daftar mata kuliah diampu / KRS |
| `GET` | `/api/broadcasts` | Dosen, Mahasiswa | Daftar pengumuman perkuliahan |
| `POST` | `/api/broadcasts` | Dosen | Buat pesan broadcast baru |
| `PUT` | `/api/broadcasts/:id` | Dosen | Edit pesan broadcast (`updated_at`) |
| `DELETE` | `/api/broadcasts/:id` | Dosen | Hapus pesan broadcast |
| `POST` | `/api/broadcasts/:id/read` | Mahasiswa | Tandai pengumuman sudah dibaca |

## 4. Progress Mingguan (Weekly Progress)

Berikut adalah linimasa pengembangan repositori Backend API ClassMU:

📅 **Minggu 3 (3 Desember 2026)**
- **Inisialisasi Proyek, Skema PostgreSQL 3NF & Koneksi DB** (`fa55238`, `bd45478`, `daeb7c1`): Pemisahan repositori `0260_API_ClassMU`, konfigurasi Node.js Express (`package.json`, `.env.example`, `.gitignore`), perancangan skema relasional PostgreSQL 3NF 5 tabel sesuai Kamus Data SRS (`database/schema_postgresql.sql`), dan setup pool koneksi `pg` (`src/config/db.js`).
- **Middleware Keamanan JWT & RBAC** (`86d598d`): Implementasi verifikasi header `Authorization: Bearer <JWT_TOKEN>` dan pembatasan hak akses per role (`ADMIN`, `DOSEN`, `MAHASISWA`) di sisi server (`src/middleware/auth.js`).
- **Endpoint REST API Lengkap** (`1618b25`, `5d26fa3`, `000ce1c`, `b6ecf3c`, `f54b074`): Implementasi endpoint autentikasi dengan bcrypt (`authRoutes.js`), CRUD manajemen user Admin & reset password (`userRoutes.js`), mata kuliah diampu/KRS (`courseRoutes.js`), CRUD broadcast & pencatatan status baca (`broadcastRoutes.js`), serta registrasi server Express (`server.js`).
