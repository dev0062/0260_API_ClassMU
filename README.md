# ClassMU API — Backend REST API & PostgreSQL

Repositori Backend REST API untuk aplikasi mobile **ClassMU (Sistem Broadcast Message Info Perkuliahan)** menggunakan **Node.js (Express)**, **PostgreSQL (3NF)**, **ORM Sequelize**, dan pola **Clean Architecture** sederhana.

## 1. Deskripsi Layanan

Backend ini melayani pertukaran data berformat JSON dengan autentikasi **JWT (`Authorization: Bearer <JWT_TOKEN>`)**, enkripsi password **bcrypt**, serta pembatasan hak akses (**RBAC**) untuk tiga peran utama:
1. **Admin**: Manajemen akun pengguna (CRUD + reset kata sandi + proteksi hapus diri sendiri).
2. **Dosen**: Membuat, mengedit (dengan stempel `updated_at`), dan menghapus pesan broadcast pada mata kuliah yang diampu.
3. **Mahasiswa**: Melihat daftar pengumuman sesuai mata kuliah KRS dan menandai status baca (`detail_broadcast`).

## 2. Arsitektur Clean Architecture

```text
0260_API_ClassMU/
├── database/
│   └── schema_postgresql.sql                    # Skema relasional PostgreSQL 3NF (5 tabel)
├── docs/
│   └── API_ENDPOINTS.md                         # Spesifikasi kontrak endpoint & query parameters
├── src/
│   ├── config/
│   │   └── database.js                          # Koneksi PostgreSQL via Sequelize ORM
│   ├── domain/                                  # Aturan bisnis & entitas murni SRS
│   │   ├── constants/srsRules.js                # Role, kategori, batas karakter 100/1.000, min password 6
│   │   ├── entities/                            # UserEntity, CourseEntity, BroadcastEntity
│   │   ├── errors/AppError.js                   # Error standar berstatus HTTP
│   │   └── validators/srsValidators.js          # Validasi email, role, payload broadcast, pagination maks 20
│   ├── models/                                  # Model ORM Sequelize (5 tabel 3NF & relasi/associations)
│   │   ├── index.js                             # Registrasi model & asosiasi hasMany/belongsTo
│   │   ├── UserModel.js                         # Model tabel users
│   │   ├── MataKuliahModel.js                   # Model tabel mata_kuliah
│   │   ├── KrsModel.js                          # Model tabel krs
│   │   ├── InfoPengumumanModel.js               # Model tabel info_pengumuman
│   │   └── DetailBroadcastModel.js              # Model tabel detail_broadcast
│   ├── repositories/                            # Akses data berbasis Sequelize ORM
│   │   ├── SequelizeUserRepository.js
│   │   ├── SequelizeCourseRepository.js
│   │   └── SequelizeBroadcastRepository.js
│   ├── usecases/                                # Use Cases per modul SRS
│   │   ├── auth/                                # LoginUseCase, GetCurrentProfileUseCase, UpdateFcmTokenUseCase
│   │   ├── users/ManageUsersUseCase.js          # REQ-ADM-1..5
│   │   ├── courses/GetCoursesByRoleUseCase.js   # REQ-DSN-1 & REQ-MHS-1
│   │   └── broadcasts/ManageBroadcastsUseCase.js # REQ-DSN-1..5 & REQ-MHS-1..5
│   ├── controllers/                             # HTTP Controllers (Health, Auth, User, Course, Broadcast)
│   ├── middleware/                              # authMiddleware (JWT/RBAC), notFoundHandler, errorHandler
│   ├── routes/                                  # Route Express per modul (health, auth, users, courses, broadcasts)
│   ├── utils/                                   # PasswordHasher (bcrypt), JwtTokenService, ConsoleNotificationService
│   ├── container.js                             # Composition Root (DI Wiring)
│   └── server.js                                # Bootstrap Express server + sequelize.authenticate()
└── tests/
    ├── auth_and_detail.test.js                  # Unit test profil aktif, token FCM, & detail broadcast
    ├── controllers.test.js                      # Unit test HTTP Controllers
    ├── domain.test.js                           # Unit test Domain Entities & SRS Validators
    ├── middleware.test.js                       # Unit test JWT, RBAC, 404, ErrorHandler
    ├── notifications.test.js                    # Unit test dispatch notifikasi REQ-DSN-4
    ├── sequelize_models.test.js                 # Unit test 5 model Sequelize, asosiasi & repositories
    └── usecases.test.js                         # Unit test Use Cases (node --test)
```

## 3. Cara Menjalankan Lokal

1. Buat database PostgreSQL bernama `classmu_db` lalu jalankan skema:
   ```bash
   psql -U postgres -d classmu_db -f database/schema_postgresql.sql
   ```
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
| `POST` | `/api/auth/login` | Semua | Login & dapatkan token JWT |
| `GET` | `/api/auth/me` | Semua | Profil pengguna aktif & validasi sesi |
| `PUT` | `/api/auth/fcm-token` | Semua | Simpan/perbarui token FCM perangkat |
| `GET` | `/api/users` | Admin | Daftar seluruh akun pengguna |
| `POST` | `/api/users` | Admin | Tambah akun baru (validasi duplikat) |
| `PUT` | `/api/users/:id` | Admin | Perbarui profil, role, & status akun |
| `POST` | `/api/users/:id/reset-password` | Admin | Reset kata sandi pengguna |
| `DELETE` | `/api/users/:id` | Admin | Hapus pengguna (selain akun sendiri) |
| `GET` | `/api/courses` | Dosen, Mahasiswa | Daftar mata kuliah diampu / KRS |
| `GET` | `/api/broadcasts` | Dosen, Mahasiswa | Daftar pengumuman perkuliahan (+ status baca) |
| `GET` | `/api/broadcasts/:id` | Dosen, Mahasiswa | Detail satu pengumuman sesuai hak akses |
| `POST` | `/api/broadcasts` | Dosen | Buat pesan broadcast baru |
| `PUT` | `/api/broadcasts/:id` | Dosen | Edit pesan broadcast (`updated_at`) |
| `DELETE` | `/api/broadcasts/:id` | Dosen | Hapus pesan broadcast |
| `POST` | `/api/broadcasts/:id/read` | Mahasiswa | Tandai pengumuman sudah dibaca |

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
- **Migrasi ORM Sequelize & Clean Architecture Sederhana** (`11d1fb8`): Penambahan dependensi `sequelize` & `pg-hstore`, definisi 5 model ORM Sequelize + asosiasi (`src/models/`), implementasi `SequelizeUserRepository`, `SequelizeCourseRepository`, dan `SequelizeBroadcastRepository`, penyederhanaan folder Clean Architecture (`config/`, `domain/`, `models/`, `repositories/`, `usecases/`, `controllers/`, `middleware/`, `routes/`, `utils/`), serta penambahan unit test Sequelize (`tests/sequelize_models.test.js`, total **14/14 unit test lulus**).
