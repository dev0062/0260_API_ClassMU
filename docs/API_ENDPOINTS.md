# Kontrak Endpoint REST API ClassMU

Dokumen ini merinci spesifikasi permintaan, parameter query, autentikasi header, dan kode status HTTP untuk seluruh endpoint Backend `0260_API_ClassMU` (Express.js + ORM Sequelize) yang terhubung ke PostgreSQL (`users`, `admin`, `dosen`, `mahasiswa`, `matakuliah`, `krs`, `infobroadcast`, `detail_broadcast`) sesuai SRS v0.2 & Slide 14 Web Service.

## Header Autentikasi
Seluruh endpoint terproteksi (kecuali `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, dan `GET /api/uploads/:filename`) wajib menyertakan:
```http
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json
```

---

## 1. Health Check
- **`GET /api/health`** *(Publik)* — Respon `200 OK`: `{ status, service, database: "connected" | "disconnected", timestamp }`.

## 2. Autentikasi, Register, Refresh Token & Token FCM (`REQ-AUTH-1..4` & Slide 14)
- **`POST /api/auth/register`** *(Publik)* — Registrasi akun baru `MAHASISWA` (default) atau `DOSEN` (menolak self-register `ADMIN` dengan `403`). Mengembalikan `201 Created`: `{ token, accessToken, refreshToken, user }`.
- **`POST /api/auth/login`** *(Publik)* — Body: `{ "nomor_induk": "<NIM/NIDN/Username/Email>", "password": "..." }`. Mengembalikan `{ token, accessToken, refreshToken, user }`, `401` kredensial salah, `403` akun nonaktif (`is_active = false`).
- **`POST /api/auth/refresh`** *(Publik)* — Body: `{ "refresh_token": "..." }`. Memverifikasi Refresh Token JWT dan menerbitkan pasangan `accessToken` + `refreshToken` baru.
- **`GET /api/auth/me`** *(Semua Role terautentikasi)* — Profil pengguna aktif dari PostgreSQL (`403` jika dinonaktifkan Admin).
- **`PUT /api/auth/fcm-token`** *(Semua Role terautentikasi)* — Body: `{ "fcm_token": "<token perangkat>" }` (maks 255 karakter).

## 3. Manajemen User (`REQ-ADM-1..5` — CRUDS Admin)
- **`GET /api/users?search=&role=&is_active=`** — Daftar user dengan pencarian & filter.
- **`GET /api/users/:id`** — Detail satu user.
- **`POST /api/users`** — Tambah akun baru dalam transaksi (`users` + `admin`/`dosen`/`mahasiswa`, validasi duplikat `409`).
- **`PUT /api/users/:id`** — Ubah profil, role, & status `is_active`.
- **`PATCH /api/users/:id/status`** — Toggle / ubah status aktif-nonaktif (`is_active`) tanpa menghapus riwayat data (mencegah admin menonaktifkan diri sendiri).
- **`POST /api/users/:id/reset-password`** — Reset password minimal 6 karakter (`200 OK`).
- **`DELETE /api/users/:id`** — Hapus user selain akun sendiri (`204 No Content`).

## 4. Mata Kuliah (`CRUDS`)
- **`GET /api/courses?search=&kelas=`** — Semua MK (`ADMIN`), MK diampu (`DOSEN`), atau MK KRS (`MAHASISWA`).
- **`GET /api/courses/:id`** — Detail mata kuliah.
- **`POST /api/courses`** *(Role `ADMIN`)* — Tambah mata kuliah (`kode_mk` maks 20, `nama_mk` maks 50, `kelas` maks 2, `id_dosen` berstatus dosen).
- **`PUT /api/courses/:id`** *(Role `ADMIN`)* — Ubah data mata kuliah.
- **`DELETE /api/courses/:id`** *(Role `ADMIN`)* — Hapus mata kuliah (`204`).

## 5. KRS (`CRUDS`)
- **`GET /api/krs?search=&semester=&id_mk=&id_mahasiswa=`** — Daftar KRS sesuai hak akses role.
- **`GET /api/krs/:id`** — Detail satu entri KRS.
- **`POST /api/krs`** *(Role `ADMIN` & `MAHASISWA`)* — Daftarkan mata kuliah KRS (anti-duplikat per semester).
- **`PUT /api/krs/:id`** *(Role `ADMIN` & `MAHASISWA`)* — Ubah semester atau mata kuliah KRS.
- **`DELETE /api/krs/:id`** *(Role `ADMIN` & `MAHASISWA`)* — Hapus entri KRS (`204`).

## 6. Broadcast Perkuliahan, Status Baca & Reaksi Emoji (`REQ-DSN-1..5`, `REQ-MHS-1..5`, SRS v0.2)
- **`GET /api/broadcasts?search=&id_mk=&kategori=&page=1&limit=20`** *(Role `DOSEN` & `MAHASISWA`, maks `limit=20`)* — Menyertakan `attachment_uri`, `attachment_name`, `is_read`, `read_at`, dan `reactions_by_user`.
- **`GET /api/broadcasts/:id`** *(Role `DOSEN` & `MAHASISWA`)* — Detail satu pengumuman sesuai kelas/KRS.
- **`POST /api/broadcasts`** *(Role `DOSEN`)* — Mendukung JSON maupun `multipart/form-data` (field `file`, gambar maks `2 MB` via Multer), judul ≤ 100, isi ≤ 1.000.
- **`PUT /api/broadcasts/:id`** *(Role `DOSEN`)* — Edit pengumuman (JSON / `multipart/form-data`) dan perbarui `updated_at`.
- **`DELETE /api/broadcasts/:id`** *(Role `DOSEN`)* — Hapus pengumuman milik sendiri (`204`).
- **`POST /api/broadcasts/:id/read`** *(Role `MAHASISWA`)* — Catat status dibaca di `detail_broadcast` (`204`).
- **`GET /api/broadcasts/:id/reactions`** *(Role `DOSEN` & `MAHASISWA`)* — Rekap reaksi emoji mahasiswa.
- **`POST /api/broadcasts/:id/reaction`** *(Role `MAHASISWA`)* — Toggle 1 reaksi emoji pilihan (`👍`, `❤️`, `😂`, `😮`, `😢`, `🙏`).
- **`DELETE /api/broadcasts/:id/reaction`** *(Role `MAHASISWA`)* — Hapus reaksi emoji (`204`).

## 7. File Upload Lampiran (`Multer <= 2 MB`)
- **`POST /api/uploads`** *(Role `DOSEN` & `ADMIN`)* — `multipart/form-data` field `file` (`JPG/PNG/WEBP`, maks `2 MB`), mengembalikan `{ url, filename, original_name, mimetype, size }`.
- **`GET /api/uploads/:filename`** *(Publik)* — Mengunduh/menampilkan gambar lampiran.
