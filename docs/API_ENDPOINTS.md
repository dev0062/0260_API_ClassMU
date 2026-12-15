# Kontrak Endpoint REST API ClassMU

Dokumen ini merinci spesifikasi permintaan, parameter query, autentikasi header, dan kode status HTTP untuk seluruh endpoint Backend `0260_API_ClassMU` (Express.js — Vercel + ORM Sequelize) yang terhubung ke **7 tabel PostgreSQL** (`users`, `admin`, `dosen`, `mahasiswa`, `matakuliah`, `krs`, `infobroadcast`).

## Header Autentikasi
Seluruh endpoint terproteksi (kecuali `GET /api/health` dan `POST /api/auth/login`) wajib menyertakan:
```http
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

---

## 1. Health Check
- **`GET /api/health`** *(Publik)*
  - Respon `200 OK`: `{ status, service, database: "connected" | "disconnected", timestamp }`

## 2. Autentikasi, Profil & Token FCM (`REQ-AUTH-1..4` & SRS 4.3)
- **`POST /api/auth/login`** *(Publik)*
  - Body: `{ "nomor_induk": "<NIM/NIDN/Username/Email>", "password": "..." }`
  - Mencocokkan `users.username` atau `email` pada `admin` / `dosen` / `mahasiswa` + verifikasi hash bcrypt pada `users.pass`.
  - Respon: `200 OK` (`{ token, user }`), `400` (kolom kosong), `401` (kredensial salah).
- **`GET /api/auth/me`** *(Semua Role terautentikasi)*
  - Mengembalikan profil pengguna (`users` + `admin`/`dosen`/`mahasiswa`) dari PostgreSQL.
- **`PUT /api/auth/fcm-token`** *(Semua Role terautentikasi)*
  - Body: `{ "fcm_token": "<token perangkat>" }` (maks 255 karakter; disimpan ke `mahasiswa.fcm_token` untuk mahasiswa).

## 3. Manajemen User (`REQ-ADM-1..5` — Khusus Role `ADMIN`)
- **`GET /api/users?search=&role=`** — Daftar user (`users` + profil `admin`/`dosen`/`mahasiswa`) dengan pencarian & filter role (`ADMIN`, `DOSEN`, `MAHASISWA`).
- **`POST /api/users`** — Tambah akun baru dalam transaksi (`users` + tabel profil sesuai `status`), mematuhi panjang kolom PostgreSQL (`nidn`/`nim` maks 20, `nama`/`email` dosen & mahasiswa maks 50, `nama`/`email` admin maks 100) serta validasi duplikat (`409`).
- **`PUT /api/users/:id`** — Ubah profil & role akun dalam transaksi (mematuhi trigger sinkronisasi `username = nidn/nim`).
- **`POST /api/users/:id/reset-password`** — Reset password minimal 6 karakter (`users.pass` hash bcrypt, `200 OK`).
- **`DELETE /api/users/:id`** — Hapus user beserta profil rolenya selain akun admin yang sedang login (`204 No Content`, atau `400` jika masih berelasi dengan `matakuliah`/`krs` sesuai `ON DELETE RESTRICT`).

## 4. Mata Kuliah (`REQ-DSN-1` & `REQ-MHS-1`)
- **`GET /api/courses`** *(Role `DOSEN` & `MAHASISWA`)* — Mengembalikan mata kuliah diampu (`matakuliah` where `userid`) untuk Dosen atau mata kuliah KRS (`krs` join `matakuliah`) untuk Mahasiswa.

## 5. Broadcast Perkuliahan (`REQ-DSN-1..5`, `REQ-MHS-1..5`, SRS 5.1)
- **`GET /api/broadcasts?search=&id_mk=&kategori=&page=1&limit=20`** *(Role `DOSEN` & `MAHASISWA`, maks `limit=20` per halaman)* — Membaca dari `infobroadcast` sesuai `dosenid` (Dosen) atau `krs` (Mahasiswa).
- **`GET /api/broadcasts/:id`** *(Role `DOSEN` & `MAHASISWA`)* — Detail satu pengumuman sesuai hak akses kelas/KRS (`REQ-MHS-4`).
- **`POST /api/broadcasts`** *(Role `DOSEN`)* — Validasi dosen pengampu (`matakuliah.userid`), judul maks 100 karakter, isi maks 1.000 karakter, kategori `JADWAL | TUGAS | RUANGAN | UMUM`, memicu dispatch notifikasi topik `course_<id_mk>`.
- **`PUT /api/broadcasts/:id`** *(Role `DOSEN`)* — Memperbarui pengumuman milik sendiri (`infobroadcast`) dan memperbarui `updated_at` (`CURRENT_TIMESTAMP`).
- **`DELETE /api/broadcasts/:id`** *(Role `DOSEN`)* — Menghapus pengumuman milik sendiri (`204 No Content`).
- **`POST /api/broadcasts/:id/read`** *(Role `MAHASISWA`)* — Validasi akses KRS atas broadcast terkait (`204 No Content` / `404`).
