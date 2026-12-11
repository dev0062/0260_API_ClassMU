# ClassMU API — Backend REST API & PostgreSQL

Repositori Backend REST API untuk aplikasi mobile **ClassMU (Sistem Broadcast Message Info Perkuliahan)** menggunakan **Node.js (Express)**, **PostgreSQL (3NF)**, dan pola **Clean Architecture**.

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
├── src/
│   ├── config/
│   │   └── db.js                                # Pool koneksi PostgreSQL
│   ├── domain/                                  # Aturan bisnis & entitas murni SRS
│   │   ├── constants/srsRules.js                # Role, kategori, batas karakter 100/1.000, min password 6
│   │   ├── entities/                            # UserEntity, CourseEntity, BroadcastEntity
│   │   └── errors/AppError.js                   # Error standar berstatus HTTP
│   ├── application/                             # Use Cases per modul SRS
│   │   └── usecases/
│   │       ├── auth/LoginUseCase.js             # REQ-AUTH-1..4
│   │       ├── users/ManageUsersUseCase.js      # REQ-ADM-1..5
│   │       ├── courses/GetCoursesByRoleUseCase.js # REQ-DSN-1 & REQ-MHS-1
│   │       └── broadcasts/ManageBroadcastsUseCase.js # REQ-DSN-1..5 & REQ-MHS-1..5
│   ├── infrastructure/                          # Adapter PostgreSQL & Keamanan
│   │   ├── repositories/                        # PgUserRepository, PgCourseRepository, PgBroadcastRepository
│   │   └── security/                            # PasswordHasher (bcrypt) & JwtTokenService
│   ├── interfaces/http/                         # Lapisan Transport HTTP (Express)
│   │   ├── controllers/                         # AuthController, UserController, CourseController, BroadcastController
│   │   ├── middleware/                          # authMiddleware (JWT/RBAC) & errorHandler terpusat
│   │   └── routes/                              # Route factory per modul
│   ├── container.js                             # Composition Root (DI Wiring)
│   └── server.js                                # Bootstrap Express server
└── tests/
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

## 5. Progress Mingguan (Weekly Progress)

Berikut adalah linimasa pengembangan repositori Backend API ClassMU:

📅 **Minggu 3 (3 Desember 2026)**
- **Inisialisasi Proyek, Skema PostgreSQL 3NF & Koneksi DB** (`fa55238`, `bd45478`, `daeb7c1`): Pemisahan repositori `0260_API_ClassMU`, konfigurasi Node.js Express (`package.json`, `.env.example`, `.gitignore`), perancangan skema relasional PostgreSQL 3NF 5 tabel sesuai Kamus Data SRS (`database/schema_postgresql.sql`), dan setup pool koneksi `pg` (`src/config/db.js`).
- **Middleware Keamanan JWT & RBAC** (`86d598d`): Implementasi verifikasi header `Authorization: Bearer <JWT_TOKEN>` dan pembatasan hak akses per role (`ADMIN`, `DOSEN`, `MAHASISWA`) di sisi server (`src/middleware/auth.js`).
- **Endpoint REST API Lengkap** (`1618b25`, `5d26fa3`, `000ce1c`, `b6ecf3c`, `f54b074`): Implementasi endpoint autentikasi dengan bcrypt (`authRoutes.js`), CRUD manajemen user Admin & reset password (`userRoutes.js`), mata kuliah diampu/KRS (`courseRoutes.js`), CRUD broadcast & pencatatan status baca (`broadcastRoutes.js`), serta registrasi server Express (`server.js`).

📅 **Minggu 4 (11 Desember 2026)**
- **Domain & Infrastructure Layer Clean Architecture** (`391c198`, `e259d25`): Pemisahan konstanta aturan SRS (`srsRules.js`), `AppError`, pemetaan entitas (`UserEntity`, `CourseEntity`, `BroadcastEntity`), serta adapter PostgreSQL (`PgUserRepository`, `PgCourseRepository`, `PgBroadcastRepository`) dan keamanan (`PasswordHasher`, `JwtTokenService`).
- **Application Use Cases & Interfaces HTTP Layer** (`30d21df`, `c4c139c`, `b2380d1`): Implementasi Use Case terpisah sesuai modul SRS (`LoginUseCase`, `ManageUsersUseCase`, `GetCoursesByRoleUseCase`, `ManageBroadcastsUseCase`), pemisahan controller/route/middleware + `errorHandler` terpusat, serta wiring Composition Root di `src/container.js` dan `src/server.js`.
- **Unit Testing Clean Architecture** (`3d2723f`): Penambahan unit test native Node (`tests/usecases.test.js`, `npm test`) yang memverifikasi seluruh aturan `REQ-AUTH`, `REQ-ADM`, `REQ-DSN`, dan `REQ-MHS` tanpa ketergantungan database langsung.
