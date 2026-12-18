function mapRequestRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    labId: row.lab_id,
    labCode: row.lab_code,
    labName: row.lab_name,
    building: row.building,
    workstationId: row.workstation_id,
    category: row.category,
    priority: row.priority,
    status: row.status,
    summary: row.summary,
    resolutionNote: row.resolution_note,
    createdBy: row.created_by,
    createdByUsername: row.created_by_username,
    createdByName: row.created_by_name,
    assignedTo: row.assigned_to,
    assignedToName: row.assigned_to_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BASE_SELECT = `
  SELECT
    r.id,
    r.lab_id,
    l.code AS lab_code,
    l.name AS lab_name,
    l.building AS building,
    r.workstation_id,
    r.category,
    r.priority,
    r.status,
    r.summary,
    r.resolution_note,
    r.created_by,
    creator.username AS created_by_username,
    creator.display_name AS created_by_name,
    r.assigned_to,
    tech.display_name AS assigned_to_name,
    r.created_at,
    r.updated_at
  FROM requests r
  INNER JOIN labs l ON l.id = r.lab_id
  INNER JOIN users creator ON creator.id = r.created_by
  LEFT JOIN users tech ON tech.id = r.assigned_to
`;

export function createRequestRepository(db) {
  const findByIdStmt = db.raw.prepare(`${BASE_SELECT} WHERE r.id = ?`);
  const findOpenByKeyStmt = db.raw.prepare(`
    SELECT id, lab_id AS labId, workstation_id AS workstationId, category, status
    FROM requests
    WHERE status = 'open'
      AND lab_id = ?
      AND lower(trim(workstation_id)) = lower(trim(?))
      AND category = ?
  `);
  const insertStmt = db.raw.prepare(`
    INSERT INTO requests (
      lab_id, workstation_id, category, priority, status,
      summary, resolution_note, created_by, assigned_to, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'open', ?, NULL, ?, NULL, ?, ?)
  `);
  const updateStatusStmt = db.raw.prepare(`
    UPDATE requests
    SET status = ?,
        resolution_note = COALESCE(?, resolution_note),
        assigned_to = ?,
        updated_at = ?
    WHERE id = ?
  `);
  const deleteStmt = db.raw.prepare('DELETE FROM requests WHERE id = ?');

  return {
    findAll(filters = {}) {
      const clauses = [];
      const params = [];

      if (filters.status) {
        clauses.push('r.status = ?');
        params.push(filters.status);
      }
      if (filters.labId) {
        clauses.push('r.lab_id = ?');
        params.push(filters.labId);
      }
      if (filters.category) {
        clauses.push('r.category = ?');
        params.push(filters.category);
      }
      if (filters.priority) {
        clauses.push('r.priority = ?');
        params.push(filters.priority);
      }
      if (filters.q) {
        const pattern = `%${filters.q.toLowerCase()}%`;
        clauses.push(`(
          lower(r.summary) LIKE ? OR
          lower(r.workstation_id) LIKE ? OR
          lower(l.code) LIKE ? OR
          lower(l.name) LIKE ? OR
          lower(COALESCE(r.resolution_note, '')) LIKE ?
        )`);
        params.push(pattern, pattern, pattern, pattern, pattern);
      }

      const whereSql = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
      const orderSql = ' ORDER BY r.updated_at DESC, r.id DESC';
      const stmt = db.raw.prepare(`${BASE_SELECT}${whereSql}${orderSql}`);
      return stmt.all(...params).map(mapRequestRow);
    },

    findById(id) {
      return mapRequestRow(findByIdStmt.get(id));
    },

    findOpenByKey(labId, workstationId, category) {
      return findOpenByKeyStmt.all(labId, workstationId, category);
    },

    create({ labId, workstationId, category, priority, summary, createdBy }) {
      const now = new Date().toISOString();
      const info = insertStmt.run(
        labId,
        workstationId,
        category,
        priority,
        summary,
        createdBy,
        now,
        now,
      );
      return this.findById(Number(info.lastInsertRowid));
    },

    updateStatus(id, { status, note, assignedTo }) {
      const now = new Date().toISOString();
      updateStatusStmt.run(status, note ?? null, assignedTo ?? null, now, id);
      return this.findById(id);
    },

    deleteById(id) {
      const info = deleteStmt.run(id);
      return info.changes > 0;
    },
  };
}
