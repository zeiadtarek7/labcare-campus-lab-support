function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    role: row.role,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

export function createUserRepository(db) {
  const findByUsernameStmt = db.raw.prepare(
    'SELECT id, username, password_hash, role, display_name, created_at FROM users WHERE username = ?',
  );
  const findByIdStmt = db.raw.prepare(
    'SELECT id, username, password_hash, role, display_name, created_at FROM users WHERE id = ?',
  );

  return {
    findByUsername(username) {
      if (typeof username !== 'string') return null;
      return mapUserRow(findByUsernameStmt.get(username.trim()));
    },

    findById(id) {
      return mapUserRow(findByIdStmt.get(id));
    },
  };
}
