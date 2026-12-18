function mapLabRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    building: row.building,
    floor: row.floor,
    capacity: row.capacity,
  };
}

export function createLabRepository(db) {
  const findAllStmt = db.raw.prepare(
    'SELECT id, code, name, building, floor, capacity FROM labs ORDER BY code ASC',
  );
  const findByIdStmt = db.raw.prepare(
    'SELECT id, code, name, building, floor, capacity FROM labs WHERE id = ?',
  );

  return {
    findAll() {
      return findAllStmt.all().map(mapLabRow);
    },

    findById(id) {
      if (typeof id !== 'string') return null;
      return mapLabRow(findByIdStmt.get(id.trim()));
    },

    findAllIds() {
      return new Set(findAllStmt.all().map((row) => row.id));
    },
  };
}
