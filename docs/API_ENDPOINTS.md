# Kontrak Endpoint REST API ClassMU

Dokumen ini merinci spesifikasi permintaan, parameter query, autentikasi header, dan kode status HTTP untuk seluruh endpoint Backend `0260_API_ClassMU` sesuai SRS Bab 3, 4.4, dan 5.1.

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
  - Body: `{ "nomor_induk": "<NIM/NIDN/Email>", "password": "..." }`
  - Respon: `200 OK` (`{ token, user }`), `400` (kolom kosong), `401` (kredensial salah), `403` (akun nonaktif).
- **`GET /api/auth/me`** *(Semua Role terautentikasi)*
  - Mengembalikan profil pengguna aktif dari PostgreSQL (`403` bila akun dinonaktifkan Admin).
- **`PUT /api/auth/fcm-token`** *(Semua Role terautentikasi)*
  - Body: `{ "fcm_token": "<token perangkat>" }` untuk registrasi push notification FCM.

## 3. Manajemen User (`REQ-ADM-1..5` — Khusus Role `ADMIN`)
- **`GET /api/users?search=&role=`** — Daftar user dengan pencarian nama/NIM/email & filter role (`ADMIN`, `DOSEN`, `MAHASISWA`).
- **`POST /api/users`** — Tambah akun baru (`201 Created`, `400` validasi, `409` duplikat NIM/NIDN/email).
- **`PUT /api/users/:id`** — Ubah profil, role, & status akun (mencegah admin menonaktifkan diri sendiri).
- **`POST /api/users/:id/reset-password`** — Reset password minimal 6 karakter (`200 OK`).
- **`DELETE /api/users/:id`** — Hapus user selain akun admin yang sedang login (`204 No Content`).

## 4. Mata Kuliah (`REQ-DSN-1` & `REQ-MHS-1`)
- **`GET /api/courses`** *(Role `DOSEN` & `MAHASISWA`)* — Mengembalikan mata kuliah diampu (Dosen) atau mata kuliah KRS (Mahasiswa).

## 5. Broadcast Perkuliahan (`REQ-DSN-1..5`, `REQ-MHS-1..5`, SRS 5.1)
- **`GET /api/broadcasts?search=&id_mk=&kategori=&page=1&limit=20`** *(Role `DOSEN` & `MAHASISWA`, maks `limit=20` per halaman, menyertakan `is_read` & `read_at` untuk Mahasiswa)*
- **`GET /api/broadcasts/:id`** *(Role `DOSEN` & `MAHASISWA`)* — Detail satu pengumuman sesuai hak akses kelas/KRS (`REQ-MHS-4`).
- **`POST /api/broadcasts`** *(Role `DOSEN`)* — Judul maks 100 karakter, isi maks 1.000 karakter, kategori `JADWAL | TUGAS | RUANGAN | UMUM`, memicu dispatch notifikasi topik `course_<id_mk>`.
- **`PUT /api/broadcasts/:id`** *(Role `DOSEN`)* — Memperbarui pengumuman milik sendiri dan mengisi `updated_at`.
- **`DELETE /api/broadcasts/:id`** *(Role `DOSEN`)* — Menghapus pengumuman milik sendiri (`204 No Content`).
- **`POST /api/broadcasts/:id/read`** *(Role `MAHASISWA`)* — Mencatat status baca pada `detail_broadcast` (`204 No Content`).
