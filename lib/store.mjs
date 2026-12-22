import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';

export const emailTypes = ['registered', 'approved', 'declined', 'reminder'];

const schema = [
  `CREATE TABLE IF NOT EXISTS aarea_rsvp (
    id TEXT PRIMARY KEY,
    first_name TEXT NOT NULL, last_name TEXT NOT NULL, company TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('member','guest')), invited_by TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
    created_at TEXT NOT NULL, pass_token TEXT UNIQUE,
    email_status TEXT NOT NULL DEFAULT 'unsent', email_sent_at TEXT,
    email_lease_until BIGINT, email_attempt TEXT, email_event TEXT,
    checked_in_at TEXT, scan_request TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS aarea_rsvp_mail (
    registration_id TEXT NOT NULL REFERENCES aarea_rsvp(id), kind TEXT NOT NULL,
    event TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'unsent',
    sent_at TEXT, lease_until BIGINT, attempt TEXT, payload TEXT,
    PRIMARY KEY (registration_id, kind)
  )`,
  // Bring existing approvals forward with their original pass, provider key, status and snapshot.
  `INSERT INTO aarea_rsvp_mail (registration_id, kind, event, status, sent_at, lease_until, attempt)
   SELECT id, 'approved', email_event, email_status, email_sent_at, email_lease_until, email_attempt
   FROM aarea_rsvp WHERE status = 'approved' AND email_event IS NOT NULL
   ON CONFLICT(registration_id, kind) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS aarea_login_attempts (
    source TEXT PRIMARY KEY, resets_at BIGINT NOT NULL, attempts INTEGER NOT NULL
  )`
];

export async function openStore({ databaseUrl, sqlitePath }) {
  let query;
  let close;
  let batch;
  if (databaseUrl) {
    const pool = new Pool({ connectionString: databaseUrl, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 });
    pool.on('error', () => console.error('RSVP database connection interrupted.'));
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Concurrent cold starts may both see a missing PostgreSQL table.
      await client.query('SELECT pg_advisory_xact_lock(1728493017)');
      for (const ddl of schema) await client.query(ddl);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    query = async (sql, args = []) => (await pool.query(sql, args)).rows;
    batch = async statements => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const results = [];
        for (const [sql, args] of statements) results.push((await client.query(sql, args)).rows);
        await client.query('COMMIT');
        return results;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    };
    close = () => pool.end();
  } else {
    if (!sqlitePath) throw Error('DATABASE_URL is required.');
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(sqlitePath);
    db.exec('PRAGMA journal_mode=WAL');
    db.exec('PRAGMA busy_timeout=5000');
    for (const ddl of schema) db.exec(ddl);
    query = (sql, args = []) => {
      const values = [];
      const statement = sql.replace(/\$(\d+)/g, (_, index) => {
        values.push(args[Number(index) - 1]);
        return '?';
      });
      return db.prepare(statement).all(...values);
    };
    batch = statements => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(([sql, args]) => query(sql, args));
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    };
    close = () => db.close();
  }

  const one = async (sql, args) => (await query(sql, args))[0];
  const mailFields = emailTypes.map(kind => `${kind}.status AS ${kind}_status, ${kind}.sent_at AS ${kind}_sent_at`).join(', ');
  const mailJoins = emailTypes.map(kind => `LEFT JOIN aarea_rsvp_mail ${kind} ON ${kind}.registration_id = r.id AND ${kind}.kind = '${kind}'`).join(' ');
  const select = `SELECT r.*, ${mailFields} FROM aarea_rsvp r ${mailJoins}`;
  const byId = id => one(select + ' WHERE r.id = $1', [id]);

  return {
    close, byId,
    async register(data, event) {
      const id = randomUUID();
      const { firstName, lastName, email, company, title, kind, invitedBy } = data;
      const [created] = await batch([
        [`INSERT INTO aarea_rsvp (id, first_name, last_name, email, company, title, kind, invited_by, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(email) DO NOTHING RETURNING id`,
          [id, firstName, lastName, email, company, title, kind, invitedBy, new Date().toISOString()]],
        [`INSERT INTO aarea_rsvp_mail (registration_id, kind, event)
          SELECT id, 'registered', $2 FROM aarea_rsvp WHERE id = $1`, [id, JSON.stringify(event)]]
      ]);
      return created[0]?.id;
    },
    list: () => query(select + ' ORDER BY r.created_at DESC, r.id DESC'),
    async decide(id, approve, event) {
      const pass = approve ? 'aarea1.' + randomBytes(32).toString('base64url') : null;
      const status = approve ? 'approved' : 'declined';
      await batch([
        [`UPDATE aarea_rsvp SET status = $1, pass_token = $2, email_event = $3
          WHERE id = $4 AND status = 'pending'`, [status, pass, JSON.stringify(event), id]],
        [`INSERT INTO aarea_rsvp_mail (registration_id, kind, event)
          SELECT id, status, email_event FROM aarea_rsvp WHERE id = $1 AND status = $2 AND email_event IS NOT NULL
          ON CONFLICT(registration_id, kind) DO NOTHING`, [id, status]]
      ]);
      return byId(id);
    },
    async queueReminder(id, event) {
      await query(`INSERT INTO aarea_rsvp_mail (registration_id, kind, event)
        SELECT id, 'reminder', $2 FROM aarea_rsvp WHERE id = $1 AND status = 'approved' AND checked_in_at IS NULL
        ON CONFLICT(registration_id, kind) DO NOTHING`, [id, JSON.stringify(event)]);
    },
    async claimDelivery(id, type) {
      const now = Date.now();
      const eligibleStatus = type === 'registered' ? 'pending' : type === 'declined' ? 'declined' : 'approved';
      const notice = await one(`UPDATE aarea_rsvp_mail SET status = 'sending', attempt = $1, lease_until = $2
        WHERE registration_id = $3 AND kind = $4 AND status IN ('unsent','failed','sending')
        AND (lease_until IS NULL OR lease_until <= $5)
        AND EXISTS (SELECT 1 FROM aarea_rsvp WHERE id = $3 AND status = $6 AND ($4 <> 'reminder' OR checked_in_at IS NULL))
        RETURNING event, attempt, payload`, [randomUUID(), now + 60000, id, type, now, eligibleStatus]);
      if (!notice) return null;
      return { ...await byId(id), message_type: type, email_event: notice.event, email_attempt: notice.attempt, mail_payload: notice.payload };
    },
    async savePayload(id, type, attempt, payload) {
      const result = await one(`UPDATE aarea_rsvp_mail SET payload = $1
        WHERE registration_id = $2 AND kind = $3 AND attempt = $4 RETURNING registration_id`,
        [JSON.stringify(payload), id, type, attempt]);
      if (!result) throw Error('Email delivery lease expired.');
    },
    async finishDelivery(id, type, attempt, status) {
      await query(`UPDATE aarea_rsvp_mail SET status = $1, sent_at = $2, lease_until = NULL, attempt = NULL
        WHERE registration_id = $3 AND kind = $4 AND attempt = $5`,
        [status, status === 'sent' ? new Date().toISOString() : null, id, type, attempt]);
      return byId(id);
    },
    async scannerRoster() {
      const rows = await query(`SELECT pass_token, first_name, last_name, company, title, checked_in_at
        FROM aarea_rsvp WHERE status = 'approved' AND pass_token IS NOT NULL`);
      return rows.map(scannerEntry);
    },
    async checkIn(token, requestId, arrivedAt = new Date().toISOString()) {
      const row = await one(`UPDATE aarea_rsvp SET checked_in_at = $1, scan_request = $2
        WHERE pass_token = $3 AND status = 'approved' AND checked_in_at IS NULL RETURNING *`,
      [arrivedAt, requestId, token]);
      if (row) return { row, duplicate: false };
      const existing = await one("SELECT * FROM aarea_rsvp WHERE pass_token = $1 AND status = 'approved'", [token]);
      return existing && { row: existing, duplicate: !requestId || existing.scan_request !== requestId };
    },
    async allowAttempts(source, limit) {
      const now = Date.now();
      // Expire old IP hashes and count this attempt atomically across workers.
      await query('DELETE FROM aarea_login_attempts WHERE resets_at <= $1', [now]);
      const row = await one(`INSERT INTO aarea_login_attempts (source, resets_at, attempts)
        VALUES ($1,$2,1) ON CONFLICT(source) DO UPDATE SET attempts = aarea_login_attempts.attempts + 1
        RETURNING attempts`, [source, now + 15 * 60000]);
      return row.attempts <= limit;
    }
  };
}

export function scannerEntry(row) {
  return { passHash: createHash('sha256').update(row.pass_token).digest('base64'),
    ...attendee(row), checkedInAt: row.checked_in_at };
}

export function attendee(row) {
  return { firstName: row.first_name, lastName: row.last_name, company: row.company, title: row.title };
}

export function registration(row) {
  return {
    ...attendee(row), id: row.id, email: row.email, kind: row.kind, invitedBy: row.invited_by,
    status: row.status, createdAt: row.created_at, checkedInAt: row.checked_in_at,
    emailStatus: row.approved_status || row.email_status, emailSentAt: row.approved_sent_at || row.email_sent_at,
    emails: Object.fromEntries(emailTypes.map(type => [type, row[type + '_status']
      ? { status: row[type + '_status'], sentAt: row[type + '_sent_at'] }
      : null]))
  };
}
