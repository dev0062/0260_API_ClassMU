/**
 * Penyelarasan non-destruktif kolom/tabel SRS v0.2 pada database PostgreSQL yang sudah ada:
 * - users.is_active (Soft Delete / status akun Aktif-Nonaktif, SRS 5.2 & REQ-AUTH-4)
 * - infobroadcast.attachment_uri & attachment_name (Lampiran gambar <= 2 MB, SRS 5.3)
 * - detail_broadcast (Status dibaca & reaksi emoji 1-pilihan per mahasiswa, SRS v0.2)
 */
async function ensureSrsExtensions(sequelize) {
  if (!sequelize || typeof sequelize.query !== 'function') return;

  await sequelize.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
  `);

  await sequelize.query(`
    ALTER TABLE infobroadcast
    ADD COLUMN IF NOT EXISTS attachment_uri TEXT NULL,
    ADD COLUMN IF NOT EXISTS attachment_name VARCHAR(255) NULL;
  `);

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS detail_broadcast (
      detailid    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      broadcastid INT         NOT NULL REFERENCES infobroadcast (broadcastid) ON UPDATE CASCADE ON DELETE CASCADE,
      userid      INT         NOT NULL REFERENCES users (userid) ON UPDATE CASCADE ON DELETE CASCADE,
      is_read     BOOLEAN     NOT NULL DEFAULT FALSE,
      read_at     TIMESTAMPTZ NULL,
      reaction    VARCHAR(16) NULL,
      CONSTRAINT uq_detail_broadcast_user UNIQUE (broadcastid, userid)
    );
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_detail_broadcast_userid ON detail_broadcast (userid, is_read);
  `);
}

module.exports = { ensureSrsExtensions };
