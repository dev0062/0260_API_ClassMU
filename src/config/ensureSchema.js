/**
 * Penyelarasan non-destruktif kolom tambahan pada database PostgreSQL 7 tabel ClassMU:
 * - users.is_active (Soft Delete / status akun Aktif-Nonaktif, SRS 5.2 & REQ-AUTH-4)
 * - infobroadcast.attachment_uri, attachment_name, & kelas (Lampiran <= 2 MB & target kelas)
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
    ADD COLUMN IF NOT EXISTS attachment_name VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS kelas VARCHAR(5) NOT NULL DEFAULT 'ALL';
  `);
}

module.exports = { ensureSrsExtensions };
