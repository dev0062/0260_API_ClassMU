-- ============================================================================
-- ClassMU — Sistem Broadcast Message Info Perkuliahan
-- Skema Database Relasional PostgreSQL (3NF)
-- Selaras dengan SRS Bab 2.4, Bab 6, dan Appendix B (ERD & Kamus Data)
-- ============================================================================

-- 1. Tipe ENUM PostgreSQL
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('ADMIN', 'DOSEN', 'MAHASISWA');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE broadcast_category AS ENUM ('JADWAL', 'TUGAS', 'RUANGAN', 'UMUM');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 2. Tabel Users (Kamus Data Tabel 1)
CREATE TABLE IF NOT EXISTS users (
    id_user        SERIAL PRIMARY KEY,
    nomor_induk    VARCHAR(25)  NOT NULL UNIQUE,
    nama_lengkap   VARCHAR(100) NOT NULL,
    email          VARCHAR(100) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    role           user_role    NOT NULL,
    prodi          VARCHAR(100) NOT NULL DEFAULT 'Teknologi Informasi',
    fcm_token      VARCHAR(255) NULL,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 3. Tabel MataKuliah (Kamus Data Tabel 2)
CREATE TABLE IF NOT EXISTS mata_kuliah (
    id_mk          SERIAL PRIMARY KEY,
    kode_mk        VARCHAR(20)  NOT NULL UNIQUE,
    nama_mk        VARCHAR(100) NOT NULL,
    kelas          VARCHAR(10)  NOT NULL,
    jadwal         VARCHAR(60)  NOT NULL DEFAULT '',
    ruang          VARCHAR(50)  NOT NULL DEFAULT '',
    id_dosen       INT          NOT NULL REFERENCES users(id_user) ON DELETE RESTRICT
);

-- 4. Tabel KRS (Kamus Data Tabel 3)
CREATE TABLE IF NOT EXISTS krs (
    id_krs         SERIAL PRIMARY KEY,
    id_mahasiswa   INT          NOT NULL REFERENCES users(id_user) ON DELETE CASCADE,
    id_mk          INT          NOT NULL REFERENCES mata_kuliah(id_mk) ON DELETE CASCADE,
    semester       VARCHAR(20)  NOT NULL,
    UNIQUE (id_mahasiswa, id_mk, semester)
);

-- 5. Tabel InfoPengumuman (Kamus Data Tabel 4)
CREATE TABLE IF NOT EXISTS info_pengumuman (
    id_pengumuman  SERIAL PRIMARY KEY,
    id_mk          INT                NOT NULL REFERENCES mata_kuliah(id_mk) ON DELETE CASCADE,
    id_dosen       INT                NOT NULL REFERENCES users(id_user) ON DELETE RESTRICT,
    judul          VARCHAR(100)       NOT NULL,
    isi_pesan      TEXT               NOT NULL CHECK (char_length(isi_pesan) <= 1000),
    kategori       broadcast_category NOT NULL DEFAULT 'UMUM',
    created_at     TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ        NULL
);

-- 6. Tabel DetailBroadcast (Kamus Data Tabel 5)
CREATE TABLE IF NOT EXISTS detail_broadcast (
    id_detail      SERIAL PRIMARY KEY,
    id_pengumuman  INT         NOT NULL REFERENCES info_pengumuman(id_pengumuman) ON DELETE CASCADE,
    id_mahasiswa   INT         NOT NULL REFERENCES users(id_user) ON DELETE CASCADE,
    is_read        BOOLEAN     NOT NULL DEFAULT FALSE,
    read_at        TIMESTAMPTZ NULL,
    UNIQUE (id_pengumuman, id_mahasiswa)
);

-- Index untuk performa query daftar pengumuman (< 2 detik, SRS 5.1)
CREATE INDEX IF NOT EXISTS idx_info_pengumuman_mk_created
    ON info_pengumuman (id_mk, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_detail_broadcast_mahasiswa
    ON detail_broadcast (id_mahasiswa, is_read);
CREATE INDEX IF NOT EXISTS idx_krs_mahasiswa
    ON krs (id_mahasiswa);

-- Trigger pembaruan otomatis kolom updated_at pada tabel users
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();
