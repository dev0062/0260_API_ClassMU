# ClassMU API — Backend REST API & PostgreSQL

Repositori Backend REST API untuk aplikasi mobile **ClassMU (Sistem Broadcast Message Info Perkuliahan)** menggunakan **Node.js (Express)**, **PostgreSQL (3NF)**, **ORM Sequelize**, dan pola **Clean Architecture** sederhana.

## 1. Deskripsi Layanan

Backend ini melayani pertukaran data berformat JSON dengan autentikasi **JWT (`Authorization: Bearer <JWT_TOKEN>`)**, enkripsi password **bcrypt**, serta pembatasan hak akses (**RBAC**) untuk tiga peran utama:
1. **Admin**: Manajemen akun pengguna (CRUD + reset kata sandi + proteksi hapus diri sendiri).
2. **Dosen**: Membuat, mengedit (dengan stempel `updated_at`), dan menghapus pesan broadcast pada mata kuliah yang diampu.
3. **Mahasiswa**: Melihat daftar pengumuman sesuai mata kuliah KRS dan menandai status baca (`detail_broadcast`).

## 2. Arsitektur (`Express.js — Vercel`: `Routes -> Middleware -> Controller -> Model / ORM`)

```text
0260_API_ClassMU/
├── api/
│   └── index.js                                 # Entrypoint Serverless Function Vercel
├── vercel.json                                  # Konfigurasi routing Express.js di Vercel
├── docs/
│   └── API_ENDPOINTS.md                         # Spesifikasi kontrak endpoint & query parameters
├── src/
│   ├── config/
│   │   ├── database.js                          # Koneksi PostgreSQL via Sequelize ORM (lokal & SSL Vercel)
│   │   └── ensureSchema.js                      # Penyelarasan kolom/tabel SRS v0.2 (is_active, attachment, detail_broadcast)
│   ├── routes/                                  # 1. ROUTES (index, health, auth, users, courses, krs, broadcasts, uploads)
│   ├── middleware/                              # 2. MIDDLEWARE (authMiddleware JWT/RBAC, uploadMiddleware Multer 2MB, notFoundHandler, errorHandler)
│   ├── controllers/                             # 3. CONTROLLER (Health, Auth, User, Course, Krs, Broadcast, Upload)
│   ├── models/                                  # 4. MODEL / ORM (Sequelize untuk 8 tabel PostgreSQL + SRS v0.2)
│   │   ├── index.js                             # Registrasi 8 model & asosiasi hasOne/hasMany/belongsTo
│   │   ├── UserModel.js                         # Model tabel users (+ is_active)
│   │   ├── AdminModel.js                        # Model tabel admin
│   │   ├── DosenModel.js                        # Model tabel dosen
│   │   ├── MahasiswaModel.js                    # Model tabel mahasiswa
│   │   ├── MataKuliahModel.js                   # Model tabel matakuliah
│   │   ├── KrsModel.js                          # Model tabel krs
│   │   ├── InfoBroadcastModel.js                # Model tabel infobroadcast (+ attachment_uri/name)
│   │   └── DetailBroadcastModel.js              # Model tabel detail_broadcast (is_read & reaksi emoji)
│   ├── utils/                                   # AppError, srsRules, srsValidators, dtoMapper, PasswordHasher, JwtTokenService, ConsoleNotificationService
│   ├── app.js                                   # Perakitan aplikasi Express.js
│   └── server.js                                # Server lokal (sequelize.authenticate + app.listen)
└── tests/
    ├── auth_and_detail.test.js                  # Unit test AuthController, BroadcastController.detail & DTO
    ├── controllers.test.js                      # Unit test UserController, CourseController, BroadcastController, Health
    ├── domain.test.js                           # Unit test DTO Mapper & SRS Validators
    ├── middleware.test.js                       # Unit test JWT, RBAC, 404, ErrorHandler + trigger PG
    ├── notifications.test.js                    # Unit test dispatch notifikasi REQ-DSN-4
    └── sequelize_models.test.js                 # Unit test 7 model Sequelize & createApp Express.js
```

## 3. Cara Menjalankan Lokal

1. Pastikan database PostgreSQL sudah dibuat dan siap dihubungkan lewat `DATABASE_URL`.
2. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL` serta `JWT_SECRET`.
3. Install dependensi, jalankan unit test, dan mulai server:
   ```bash
   npm install
   npm test
   npm run dev
   ```
4. Server berjalan di `http://localhost:8080/api/` (dari Emulator Android dapat diakses melalui `http://10.0.2.2:8080/api/`).

## 4. Daftar Endpoint Utama

| Method | Endpoint | Role | Keterangan |
|---|---|---|---|
| `GET` | `/api/health` | Publik | Cek status server |
| `POST` | `/api/auth/register` | Publik | Registrasi akun Mahasiswa/Dosen + Access & Refresh Token |
| `POST` | `/api/auth/login` | Semua | Login & dapatkan Access Token + Refresh Token |
| `POST` | `/api/auth/refresh` | Publik | Perbarui Access Token dengan Refresh Token |
| `GET` | `/api/auth/me` | Semua | Profil pengguna aktif & validasi sesi |
| `PUT` | `/api/auth/fcm-token` | Semua | Simpan/perbarui token FCM perangkat |
| `GET` | `/api/users` | Admin | Daftar & cari/filter seluruh akun pengguna |
| `GET/POST/PUT/PATCH/DELETE` | `/api/users/:id` | Admin | CRUDS lengkap user, toggle `is_active`, & reset password |
| `GET/POST/PUT/DELETE` | `/api/courses` | Semua (CRUD Admin) | CRUDS lengkap Mata Kuliah & filter kelas/pencarian |
| `GET/POST/PUT/DELETE` | `/api/krs` | Admin, Mahasiswa (Read Dosen) | CRUDS lengkap KRS & pencarian per semester |
| `GET/POST/PUT/DELETE` | `/api/broadcasts` | Dosen, Mahasiswa | CRUDS lengkap pengumuman (+ upload foto Multer ≤ 2 MB) |
| `POST` | `/api/broadcasts/:id/read` | Mahasiswa | Tandai pengumuman sudah dibaca (`detail_broadcast`) |
| `GET/POST/DELETE` | `/api/broadcasts/:id/reaction(s)` | Mahasiswa, Dosen | Rekap, toggle, & hapus reaksi emoji 1-pilihan |
| `POST/GET` | `/api/uploads` | Dosen, Admin | Upload & akses file gambar lampiran (≤ 2 MB via Multer) |

## 5. Progress Mingguan (Weekly Progress)

Berikut adalah linimasa pengembangan repositori Backend API ClassMU:

📅 **Minggu 3 (3 Desember 2026)**
- **Inisialisasi Proyek, Skema PostgreSQL 3NF & Koneksi DB** (`fa55238`, `bd45478`, `daeb7c1`): Pemisahan repositori `0260_API_ClassMU`, konfigurasi Node.js Express (`package.json`, `.env.example`, `.gitignore`), perancangan skema relasional PostgreSQL 3NF 5 tabel sesuai Kamus Data SRS (`database/schema_postgresql.sql`), dan setup pool koneksi `pg` (`src/config/db.js`).
- **Middleware Keamanan JWT & RBAC** (`86d598d`): Implementasi verifikasi header `Authorization: Bearer <JWT_TOKEN>` dan pembatasan hak akses per role (`ADMIN`, `DOSEN`, `MAHASISWA`) di sisi server (`src/middleware/auth.js`).
- **Endpoint REST API Lengkap** (`1618b25`, `5d26fa3`, `000ce1c`, `b6ecf3c`, `f54b074`): Implementasi endpoint autentikasi dengan bcrypt (`authRoutes.js`), CRUD manajemen user Admin & reset password (`userRoutes.js`), mata kuliah diampu/KRS (`courseRoutes.js`), CRUD broadcast & pencatatan status baca (`broadcastRoutes.js`), serta registrasi server Express (`server.js`).

📅 **Minggu 4 (11 Desember 2026)**
- **Domain, Validators & Infrastructure Layer Clean Architecture** (`391c198`, `e259d25`, `07a7960`, `36bfc80`, `cf6377a`): Pemisahan konstanta aturan SRS (`srsRules.js`), `AppError`, entitas (`UserEntity`, `CourseEntity`, `BroadcastEntity`), validator SRS (`srsValidators.js` + pagination maks 20/halaman sesuai SRS 5.1), repository PostgreSQL dengan pencarian/filter (`REQ-ADM-2` & `REQ-MHS-3`), serta adapter notifikasi FCM (`ConsoleNotificationService` untuk `REQ-DSN-4`).
- **Application Use Cases & Interfaces HTTP Layer** (`30d21df`, `c4c139c`, `b2380d1`, `0f628cd`, `e0d68b3`, `22af618`, `634c710`): Implementasi Use Cases terpisah (`LoginUseCase`, `ManageUsersUseCase`, `GetCoursesByRoleUseCase`, `ManageBroadcastsUseCase`), controller/route/middleware terpusat termasuk `HealthController` & `notFoundHandler` (404), serta Composition Root di `src/container.js` dan `src/server.js`.
- **Unit Testing Menyeluruh & Kontrak Endpoint** (`3d2723f`, `6628602`, `0636ba1`, `6a39a47`, `051a17c`): Penambahan 5 suite unit test native Node (`npm test`, 9/9 lulus untuk Use Cases, Domain Entities/Validators, Notifikasi, Middleware, dan Controllers) serta dokumentasi `docs/API_ENDPOINTS.md`.

📅 **Minggu 5 (14–15 Desember 2026)**
- **Pembersihan Nilai Hardcoded & Riwayat Git** (`df43c0f`): Penghapusan seed SQL hardcoded (termasuk dari riwayat Git), penghapusan fallback `JWT_SECRET` hardcoded pada `JwtTokenService.js` (wajib dari `.env`), dan penghapusan default prodi hardcoded pada skema PostgreSQL serta konstanta domain.
- **Endpoint Profil Aktif, Token FCM & Detail Broadcast + Status Baca** (`f092a63`, `67ca533`, `ade756e`, `9f55f28`, `f5d1d68`, `597ae4d`, `a74e345`, `5cb1d43`, `0bcd7b1`): Penambahan `GET /api/auth/me` (`GetCurrentProfileUseCase`), `PUT /api/auth/fcm-token` (`UpdateFcmTokenUseCase`), `LEFT JOIN detail_broadcast` (`is_read`/`read_at`), `GET /api/broadcasts/:id` berproteksi RBAC, unit test `auth_and_detail.test.js` (12/12 lulus), serta pembaruan `docs/API_ENDPOINTS.md`.
- **Migrasi ORM Sequelize & Clean Architecture Sederhana** (`11d1fb8`, `249e0b9`): Penambahan dependensi `sequelize` & `pg-hstore`, penghapusan `database/schema_postgresql.sql` karena database dikelola langsung di PostgreSQL, dan penataan layer Express.
- **Arsitektur Express.js — Vercel (`Routes -> Middleware -> Controller -> Model / ORM`)** (`72f9721`, `0e189d6`, `801edb7`): Penyelarasan penuh arsitektur backend mengikuti alur `Routes -> Middleware -> Controller -> Model / ORM`, penambahan `api/index.js` & `vercel.json`, pemetaan model ORM Sequelize + `dtoMapper`, serta dukungan variabel `.env` terpisah.
- **Kelengkapan Slide 14 Web Service & Perbaikan Gap SRS v0.2** (`44de01e`): Penambahan `POST /api/auth/register`, `POST /api/auth/refresh`, status `is_active` (`PATCH /api/users/:id/status`), CRUDS lengkap `MataKuliah` (`/api/courses`) dan `KRS` (`/api/krs`), `DetailBroadcastModel` (status dibaca + reaksi emoji 1-pilihan `/api/broadcasts/:id/reaction`), serta upload gambar opsional maks 2 MB menggunakan **Multer** (`/api/uploads`, `11/11` unit test lulus).
