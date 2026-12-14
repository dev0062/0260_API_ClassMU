const { toPublicUser } = require('../../domain/entities/UserEntity');

/**
 * Implementasi Repository PostgreSQL untuk Tabel `users` (mendukung pencarian & filter REQ-ADM-2).
 */
class PgUserRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findByIdentifierWithSecret(identifier) {
    const { rows } = await this.pool.query(
      `SELECT id_user, nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active, created_at, updated_at
       FROM users
       WHERE LOWER(nomor_induk) = LOWER($1) OR LOWER(email) = LOWER($1)
       LIMIT 1`,
      [identifier]
    );
    return rows[0] || null;
  }

  async findById(id) {
    const { rows } = await this.pool.query(
      `SELECT id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at
       FROM users
       WHERE id_user = $1
       LIMIT 1`,
      [id]
    );
    return rows[0] ? toPublicUser(rows[0]) : null;
  }

  async findAll({ search = '', role = null } = {}) {
    const conditions = [];
    const params = [];

    if (role) {
      params.push(role);
      conditions.push(`role = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(
        `(LOWER(nama_lengkap) LIKE LOWER($${params.length}) OR LOWER(nomor_induk) LIKE LOWER($${params.length}) OR LOWER(email) LIKE LOWER($${params.length}))`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await this.pool.query(
      `SELECT id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at
       FROM users
       ${whereClause}
       ORDER BY created_at DESC`,
      params
    );
    return rows.map(toPublicUser);
  }

  async create({ nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active }) {
    const { rows } = await this.pool.query(
      `INSERT INTO users (nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at`,
      [nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active]
    );
    return toPublicUser(rows[0]);
  }

  async update(id, { nomor_induk, nama_lengkap, email, role, prodi, is_active }) {
    const { rows } = await this.pool.query(
      `UPDATE users
       SET nomor_induk = $1, nama_lengkap = $2, email = $3, role = $4, prodi = $5, is_active = $6
       WHERE id_user = $7
       RETURNING id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at`,
      [nomor_induk, nama_lengkap, email, role, prodi, is_active, id]
    );
    return rows[0] ? toPublicUser(rows[0]) : null;
  }

  async updatePassword(id, passwordHash) {
    const result = await this.pool.query(
      'UPDATE users SET password_hash = $1 WHERE id_user = $2',
      [passwordHash, id]
    );
    return result.rowCount > 0;
  }

  async updateFcmToken(id, fcmToken) {
    const result = await this.pool.query(
      'UPDATE users SET fcm_token = $1 WHERE id_user = $2',
      [fcmToken, id]
    );
    return result.rowCount > 0;
  }

  async deleteById(id) {
    const result = await this.pool.query('DELETE FROM users WHERE id_user = $1', [id]);
    return result.rowCount > 0;
  }
}

module.exports = PgUserRepository;
