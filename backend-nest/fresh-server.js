'use strict';
/**
 * Vu UniVerse360 - Fresh Zero-MongoDB API Server
 *
 * Replaces the legacy MongoDB/Mongoose NestJS runtime so existing Node hosts
 * (like Render's Node service running `node dist/src/main.js`) deploy cleanly
 * with ZERO MongoDB connections and a fresh working database + demo admin login.
 *
 * Database Modes:
 *   - MySQL: Set DB_HOST, DB_NAME, DB_USER, DB_PASS (or DB_DRIVER=mysql).
 *            Schema: ../database/vu_universe360_mysql.sql
 *   - Fresh local store (default when DB_HOST is unset):
 *            Auto-initialized at backend-nest/storage/fresh_db.json
 *
 * Note: For PHP + MySQL / SQLite hosting (XAMPP, cPanel, Docker), use ../php-api/.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Optional packages from backend-nest/package.json
let dotenv = null;
try { dotenv = require('dotenv'); } catch (_) {}
if (dotenv) {
  dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
  dotenv.config({ path: path.join(process.cwd(), '.env') });
}

let bcrypt = null;
try { bcrypt = require('bcryptjs'); } catch (_) {}

const PORT = parseInt(process.env.PORT || '5001', 10);
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const DB_DRIVER = (process.env.DB_DRIVER || (process.env.DB_HOST ? 'mysql' : 'fresh-json')).toLowerCase();
const DB_FILE = process.env.FRESH_DB_PATH || path.join(process.cwd(), 'storage', 'fresh_db.json');

const SEED_ADMIN = {
  adminId: (process.env.ADMIN_ID || 'admin').trim(),
  password: process.env.ADMIN_PASSWORD || 'Admin@2026!',
  email: (process.env.ADMIN_EMAIL || 'admin@vignan.ac.in').trim().toLowerCase(),
  name: (process.env.ADMIN_NAME || 'System Administrator').trim(),
};

const TABLES = [
  'admins', 'students', 'faculty', 'courses', 'enrollments', 'attendance',
  'marks', 'materials', 'messages', 'password_resets', 'todos', 'events',
  'exams', 'fees', 'hostel', 'library', 'transport', 'transport_meta',
  'placements', 'admissions', 'achievements', 'academic_pulse', 'skill_boost',
  'schedule', 'roadmaps', 'chat_history', 'student_notes', 'whiteboard',
  'support_tickets',
];

// ---------------------------------------------------------------------
// Password & JWT Helpers (HS256 via built-in crypto)
// ---------------------------------------------------------------------

function hashPassword(plain) {
  if (bcrypt) return bcrypt.hashSync(String(plain), 10);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(plain, stored) {
  if (!stored) return false;
  const s = String(stored);
  if (s.startsWith('scrypt:')) {
    const [, salt, key] = s.split(':');
    if (!salt || !key) return false;
    const derived = crypto.scryptSync(String(plain), salt, 64);
    const expected = Buffer.from(key, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  if (bcrypt && (s.startsWith('$2a$') || s.startsWith('$2b$') || s.startsWith('$2y$'))) {
    try { return bcrypt.compareSync(String(plain), s); } catch (_) { return false; }
  }
  return false;
}

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signJwt(payload, ttlSeconds = 30 * 24 * 3600) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const padded = body.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (body.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

// ---------------------------------------------------------------------
// Database Layer (MySQL optional, fresh local JSON store default)
// ---------------------------------------------------------------------

let store = null;
let mysqlPool = null;
let activeDriver = 'fresh-json';

function emptyStore() {
  const db = { _seq: {} };
  for (const t of TABLES) {
    db[t] = [];
    db._seq[t] = 0;
  }
  return db;
}

function saveStore() {
  if (!store) return;
  try {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('[DB] Persist warning:', err.message);
  }
}

function ensureLocalSeed() {
  if (store.admins.length === 0) {
    store._seq.admins = (store._seq.admins || 0) + 1;
    const now = new Date().toISOString();
    store.admins.push({
      id: store._seq.admins,
      _id: String(store._seq.admins),
      adminId: SEED_ADMIN.adminId,
      email: SEED_ADMIN.email,
      password: hashPassword(SEED_ADMIN.password),
      name: SEED_ADMIN.name,
      role: 'admin',
      isAdmin: true,
      createdAt: now,
      updatedAt: now,
    });
    saveStore();
    console.log(`[DB] Fresh database initialized. Seeded admin account: ${SEED_ADMIN.adminId}`);
  }
}

async function initDatabase() {
  if (DB_DRIVER === 'mysql' && process.env.DB_HOST) {
    try {
      const mysql = require('mysql2/promise');
      mysqlPool = mysql.createPool({
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASS || '',
        database: process.env.DB_NAME || 'vu_universe360',
        waitForConnections: true,
        connectionLimit: 10,
      });
      await mysqlPool.query('SELECT 1');
      activeDriver = 'mysql';
      console.log(`[DB] Connected to MySQL (${process.env.DB_HOST}/${process.env.DB_NAME || 'vu_universe360'})`);
      // Seed admin if MySQL admins table is empty
      const [rows] = await mysqlPool.query('SELECT COUNT(*) AS cnt FROM admins');
      if (Number(rows[0]?.cnt || 0) === 0) {
        await mysqlPool.query(
          'INSERT INTO admins (adminId, email, password, name, role, isAdmin) VALUES (?, ?, ?, ?, ?, 1)',
          [SEED_ADMIN.adminId, SEED_ADMIN.email, hashPassword(SEED_ADMIN.password), SEED_ADMIN.name, 'admin']
        );
        console.log(`[DB] Seeded initial MySQL admin account: ${SEED_ADMIN.adminId}`);
      }
      return;
    } catch (err) {
      console.warn(`[DB] MySQL unavailable (${err.message}); falling back to fresh local database.`);
      mysqlPool = null;
    }
  }

  try {
    if (fs.existsSync(DB_FILE)) {
      store = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      store._seq = store._seq || {};
      for (const t of TABLES) {
        if (!Array.isArray(store[t])) store[t] = [];
        if (typeof store._seq[t] !== 'number') store._seq[t] = store[t].length;
      }
    } else {
      store = emptyStore();
    }
  } catch (_) {
    store = emptyStore();
  }
  activeDriver = 'fresh-json';
  ensureLocalSeed();
}

function sanitize(row) {
  if (!row) return row;
  const copy = { ...row };
  delete copy.password;
  if (copy.id !== undefined && copy._id === undefined) copy._id = String(copy.id);
  return copy;
}

function insertRow(table, data) {
  store._seq[table] = (store._seq[table] || 0) + 1;
  const now = new Date().toISOString();
  const row = { ...data, id: store._seq[table], _id: String(store._seq[table]), createdAt: now, updatedAt: now };
  store[table].unshift(row);
  saveStore();
  return row;
}

// ---------------------------------------------------------------------
// HTTP Helpers
// ---------------------------------------------------------------------

function setCors(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-student-token, x-faculty-token, x-admin-token, Cache-Control, Pragma, Expires');
}

function sendJson(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function sendError(res, status, message, error) {
  const names = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 501: 'Not Implemented' };
  sendJson(res, { success: false, statusCode: status, error: error || names[status] || 'Internal Server Error', message }, status);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (_) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return req.headers['x-admin-token'] || req.headers['x-faculty-token'] || req.headers['x-student-token'] || null;
}

function requireAuth(req, res) {
  const payload = verifyJwt(extractToken(req));
  if (!payload) {
    sendError(res, 401, 'Authentication required');
    return null;
  }
  return payload;
}

function requireStaff(req, res) {
  const user = requireAuth(req, res);
  if (!user) return null;
  const role = String(user.role || '').toLowerCase();
  if (role === 'admin' || role === 'faculty' || role.includes('manager') || role.includes('administrator')) return user;
  sendError(res, 403, 'Access denied: Staff role required');
  return null;
}

function requireAdmin(req, res) {
  const user = requireAuth(req, res);
  if (!user) return null;
  const role = String(user.role || '').toLowerCase();
  if (role === 'admin' || role.includes('administrator')) return user;
  sendError(res, 403, 'Access denied: Administrator role required');
  return null;
}

// ---------------------------------------------------------------------
// Auth Handlers (support both MySQL and fresh local store)
// ---------------------------------------------------------------------

async function findByIdentifier(table, identifier) {
  const lower = String(identifier || '').trim().toLowerCase();
  const exact = String(identifier || '').trim();
  if (mysqlPool) {
    if (table === 'admins') {
      const [r] = await mysqlPool.query('SELECT * FROM admins WHERE adminId = ? OR LOWER(email) = ? LIMIT 1', [exact, lower]);
      return r[0] || null;
    }
    if (table === 'faculty') {
      const [r] = await mysqlPool.query('SELECT * FROM faculty WHERE facultyId = ? OR LOWER(email) = ? LIMIT 1', [exact, lower]);
      return r[0] || null;
    }
    const [r] = await mysqlPool.query('SELECT * FROM students WHERE sid = ? OR LOWER(email) = ? LIMIT 1', [exact, lower]);
    return r[0] || null;
  }
  if (table === 'admins') return store.admins.find((a) => a.adminId === exact || String(a.email || '').toLowerCase() === lower) || null;
  if (table === 'faculty') return store.faculty.find((f) => f.facultyId === exact || String(f.email || '').toLowerCase() === lower) || null;
  return store.students.find((s) => s.sid === exact || String(s.email || '').toLowerCase() === lower) || null;
}

async function tryAdminLogin(identifier, password) {
  const admin = await findByIdentifier('admins', identifier);
  if (!admin || !verifyPassword(password, admin.password)) return null;
  const token = signJwt({ id: admin.adminId, role: 'admin' });
  return {
    success: true,
    token,
    role: 'admin',
    userType: 'admin',
    adminData: {
      id: String(admin.id),
      _id: String(admin.id),
      adminId: admin.adminId,
      name: admin.name || 'Administrator',
      email: admin.email || null,
      role: admin.role || 'admin',
      profilePic: admin.profilePic || admin.profileImage || null,
    },
  };
}

async function tryFacultyLogin(identifier, password) {
  const faculty = await findByIdentifier('faculty', identifier);
  if (!faculty || !verifyPassword(password, faculty.password)) return null;
  const token = signJwt({ id: faculty.facultyId, role: 'faculty' });
  let assignments = faculty.assignments || [];
  if (typeof assignments === 'string') { try { assignments = JSON.parse(assignments); } catch (_) { assignments = []; } }
  return {
    success: true,
    token,
    role: faculty.role || 'faculty',
    userType: 'faculty',
    facultyData: {
      id: String(faculty.id),
      _id: String(faculty.id),
      facultyId: faculty.facultyId,
      name: faculty.facultyName || faculty.name,
      facultyName: faculty.facultyName || faculty.name,
      email: faculty.email,
      department: faculty.branch || faculty.department,
      designation: faculty.designation,
      role: faculty.role || 'Faculty',
      assignments,
      profilePic: faculty.profilePic || faculty.image || null,
    },
  };
}

async function tryStudentLogin(identifier, password) {
  const student = await findByIdentifier('students', identifier);
  if (!student || !verifyPassword(password, student.password)) return null;
  const token = signJwt({ id: student.sid, role: 'student' });
  return {
    success: true,
    token,
    role: 'student',
    userType: 'student',
    studentData: {
      id: String(student.id),
      _id: String(student.id),
      sid: student.sid,
      studentName: student.studentName,
      email: student.email,
      branch: student.branch,
      year: student.year,
      section: student.section,
      profileImage: student.profileImage || null,
      profilePic: student.profilePic || student.profileImage || student.avatar || null,
      avatar: student.avatar || 'Midnight',
      phone: student.phone || null,
      gender: student.gender || null,
      bio: student.bio || null,
      address: student.address || null,
      role: 'student',
    },
  };
}

// ---------------------------------------------------------------------
// Request Router
// ---------------------------------------------------------------------

const ROLE_SLUG_MAP = {
  'achievement-managers': 'Achievement Manager',
  'attendance-managers': 'Attendance Manager',
  'schedule-managers': 'Schedule Manager',
  'admissions-managers': 'Admissions Manager',
  'events-managers': 'Events Manager',
  'finance-managers': 'Finance Manager',
  'hostel-managers': 'Hostel Manager',
  'library-managers': 'Library Manager',
  'transport-managers': 'Transport Manager',
  'placement-managers': 'Placement Manager',
  'research-managers': 'Research Manager',
};

const CRUD_RESOURCES = {
  courses: 'courses',
  attendance: 'attendance',
  marks: 'marks',
  materials: 'materials',
  messages: 'messages',
  todos: 'todos',
  events: 'events',
  exams: 'exams',
  fees: 'fees',
  hostel: 'hostel',
  library: 'library',
  transport: 'transport',
  placements: 'placements',
  admissions: 'admissions',
  achievements: 'achievements',
  'academic-pulse': 'academic_pulse',
  'skill-boost': 'skill_boost',
  schedule: 'schedule',
  roadmap: 'roadmaps',
  roadmaps: 'roadmaps',
  'student-notes': 'student_notes',
  whiteboard: 'whiteboard',
  support: 'support_tickets',
};

const PUBLIC_GET_RESOURCES = new Set(['courses', 'events', 'academic-pulse', 'skill-boost', 'roadmap', 'roadmaps']);

async function handleRequest(req, res) {
  setCors(req, res);
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = new URL(req.url || '/', `http://localhost:${PORT}`);
  let pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  const apiIdx = pathname.indexOf('/api');
  const route = apiIdx >= 0 ? pathname.slice(apiIdx + 4).replace(/^\/+/, '') : pathname.replace(/^\/+/, '');
  const segments = route ? route.split('/').map((s) => decodeURIComponent(s)) : [];

  try {
    // Health & test
    if (method === 'GET' && route === 'test') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('backend works!');
      return;
    }

    if (method === 'GET' && route === 'system/health') {
      if (mysqlPool) await mysqlPool.query('SELECT 1');
      sendJson(res, {
        status: 'up',
        timestamp: new Date().toISOString(),
        database: 'connected',
        driver: activeDriver,
        uptime: `${Math.round(process.uptime())} seconds`,
        version: '2.0.0-fresh',
      });
      return;
    }

    if (method === 'GET' && (route === 'stream' || route === 'sse')) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ status: 'ok', driver: activeDriver })}\n\n`);
      const timer = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (_) { clearInterval(timer); }
      }, 25000);
      req.on('close', () => clearInterval(timer));
      return;
    }

    // Auth
    if (method === 'POST' && route === 'admin/login') {
      const body = await readJsonBody(req);
      const id = String(body.adminId || body.identifier || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Admin ID and password are required');
      const result = await tryAdminLogin(id, pw);
      if (!result) return sendError(res, 401, 'Invalid Admin ID or password');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'faculty/login') {
      const body = await readJsonBody(req);
      const id = String(body.facultyId || body.email || body.identifier || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Faculty ID and password are required');
      const result = await tryFacultyLogin(id, pw);
      if (!result) return sendError(res, 401, 'Invalid Faculty ID or password');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'students/login') {
      const body = await readJsonBody(req);
      const id = String(body.sid || body.email || body.identifier || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Student ID and password are required');
      const result = await tryStudentLogin(id, pw);
      if (!result) return sendError(res, 401, 'Invalid Student ID or password');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'login') {
      const body = await readJsonBody(req);
      const id = String(body.identifier || body.email || body.adminId || body.facultyId || body.sid || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Identifier and password are required');
      const result = (await tryAdminLogin(id, pw)) || (await tryFacultyLogin(id, pw)) || (await tryStudentLogin(id, pw));
      if (!result) return sendError(res, 401, 'Invalid credentials: User not found in any role (Admin, Faculty, or Student)');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'students/register') {
      const body = await readJsonBody(req);
      for (const f of ['studentName', 'sid', 'email', 'password', 'year', 'section', 'branch']) {
        if (!String(body[f] || '').trim()) return sendError(res, 400, `Missing required field: ${f}`);
      }
      const sid = String(body.sid).trim();
      const email = String(body.email).trim().toLowerCase();
      if (await findByIdentifier('students', sid) || await findByIdentifier('students', email)) {
        return sendError(res, 409, 'A student with this Student ID or email already exists');
      }
      const hashed = hashPassword(body.password);
      let studentId;
      if (mysqlPool) {
        const [ins] = await mysqlPool.query(
          'INSERT INTO students (studentName, sid, email, password, year, section, branch, avatar, role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [body.studentName.trim(), sid, email, hashed, String(body.year).trim(), String(body.section).trim(), String(body.branch).trim(), body.avatar || 'Midnight', 'student']
        );
        studentId = String(ins.insertId);
      } else {
        const row = insertRow('students', {
          studentName: body.studentName.trim(), sid, email, password: hashed,
          year: String(body.year).trim(), section: String(body.section).trim(),
          branch: String(body.branch).trim(), avatar: body.avatar || 'Midnight', role: 'student',
          stats: { streak: 1, lastLogin: new Date().toISOString() },
        });
        studentId = String(row.id);
      }
      const token = signJwt({ id: sid, role: 'student' });
      return sendJson(res, {
        success: true,
        token,
        studentData: {
          id: studentId, _id: studentId, sid, studentName: body.studentName.trim(), email,
          branch: String(body.branch).trim(), year: String(body.year).trim(), section: String(body.section).trim(),
          avatar: body.avatar || 'Midnight', role: 'student',
        },
      }, 201);
    }

    // Password Reset
    if (method === 'POST' && route === 'forgot-password') {
      const body = await readJsonBody(req);
      const id = String(body.identifier || '').trim();
      const role = String(body.role || 'student').toLowerCase();
      const tbl = role.includes('admin') ? 'admins' : role.includes('faculty') ? 'faculty' : 'students';
      const user = await findByIdentifier(tbl, id);
      if (!user || !user.email) return sendError(res, 400, 'User not found or email not registered');
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + 10 * 60000).toISOString().slice(0, 19).replace('T', ' ');
      const userId = user.adminId || user.facultyId || user.sid;
      if (mysqlPool) {
        await mysqlPool.query('INSERT INTO password_resets (email, userId, role, otp, expiresAt) VALUES (?, ?, ?, ?, ?)',
          [user.email.toLowerCase(), userId, role, otp, expiresAt]);
        await mysqlPool.query('INSERT INTO messages (sender, senderRole, target, type, subject, message) VALUES (?, ?, ?, ?, ?, ?)',
          ['VU Security', 'security', user.email.toLowerCase(), 'otp', 'Password Reset Code', `<p>Your OTP is <strong>${otp}</strong>.</p>`]);
      } else {
        insertRow('password_resets', { email: user.email.toLowerCase(), userId, role, otp, expiresAt, used: 0 });
        insertRow('messages', { sender: 'VU Security', senderRole: 'security', target: user.email.toLowerCase(), type: 'otp', subject: 'Password Reset Code', message: `<p>Your OTP is <strong>${otp}</strong>.</p>`, date: new Date().toISOString() });
      }
      return sendJson(res, { success: true, message: 'Verification code saved to your inbox.', email: user.email });
    }

    if (method === 'POST' && route === 'reset-password') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const otp = String(body.otp || '').trim();
      const newPw = String(body.newPassword || '');
      if (!email || !otp || newPw.length < 6) return sendError(res, 400, 'Valid email, OTP, and password (min 6 chars) required');
      const hashed = hashPassword(newPw);
      if (mysqlPool) {
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const [rows] = await mysqlPool.query('SELECT * FROM password_resets WHERE email = ? AND otp = ? AND used = 0 AND expiresAt >= ? ORDER BY id DESC LIMIT 1', [email, otp, now]);
        const r = rows[0];
        if (!r) return sendError(res, 400, 'Invalid or expired OTP');
        if (r.role.includes('admin')) await mysqlPool.query('UPDATE admins SET password = ? WHERE adminId = ?', [hashed, r.userId]);
        else if (r.role.includes('faculty')) await mysqlPool.query('UPDATE faculty SET password = ? WHERE facultyId = ?', [hashed, r.userId]);
        else await mysqlPool.query('UPDATE students SET password = ? WHERE sid = ?', [hashed, r.userId]);
        await mysqlPool.query('UPDATE password_resets SET used = 1 WHERE id = ?', [r.id]);
      } else {
        const r = store.password_resets.find((x) => x.email === email && x.otp === otp && !x.used);
        if (!r) return sendError(res, 400, 'Invalid or expired OTP');
        const tbl = r.role.includes('admin') ? 'admins' : r.role.includes('faculty') ? 'faculty' : 'students';
        const key = r.role.includes('admin') ? 'adminId' : r.role.includes('faculty') ? 'facultyId' : 'sid';
        const target = store[tbl].find((u) => u[key] === r.userId);
        if (target) target.password = hashed;
        r.used = 1;
        saveStore();
      }
      return sendJson(res, { success: true, message: 'Password updated successfully' });
    }

    // Admin Dashboard Status
    if (method === 'GET' && route === 'admin/dashboard-status') {
      if (!requireStaff(req, res)) return;
      const counts = {};
      if (mysqlPool) {
        for (const t of ['students', 'faculty', 'courses', 'enrollments', 'attendance', 'exams', 'materials']) {
          const [r] = await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``);
          counts[t] = Number(r[0]?.cnt || 0);
        }
        const [st] = await mysqlPool.query('SELECT * FROM students ORDER BY id DESC LIMIT 10');
        const [fa] = await mysqlPool.query('SELECT * FROM faculty ORDER BY id DESC LIMIT 10');
        return sendJson(res, { status: 'connected', database: activeDriver, counts, samples: { students: st.map(sanitize), faculty: fa.map(sanitize) } });
      }
      for (const t of ['students', 'faculty', 'courses', 'enrollments', 'attendance', 'exams', 'materials']) {
        counts[t] = store[t].length;
      }
      return sendJson(res, {
        status: 'connected',
        database: activeDriver,
        counts,
        samples: {
          students: store.students.slice(0, 10).map(sanitize),
          faculty: store.faculty.slice(0, 10).map(sanitize),
        },
      });
    }

    if (method === 'POST' && (route === 'admin/sync-database' || route === 'admin/sync-relationships')) {
      if (!requireAdmin(req, res)) return;
      return sendJson(res, { success: true, message: `Database active (${activeDriver}).`, created: 0 });
    }

    if (method === 'GET' && route === 'admin/student-distribution') {
      if (!requireStaff(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM students'))[0] : store.students;
      const grouped = {};
      for (const raw of rows) {
        const s = sanitize(raw);
        const y = String(s.year || '0');
        const sec = String(s.section || 'A');
        const br = String(s.branch || 'GEN');
        grouped[y] = grouped[y] || {};
        grouped[y][sec] = grouped[y][sec] || {};
        grouped[y][sec][br] = grouped[y][sec][br] || [];
        grouped[y][sec][br].push(s);
      }
      const distribution = Object.entries(grouped).map(([y, secs]) => {
        let total = 0;
        const sections = Object.entries(secs).map(([sec, brs]) => {
          let secCount = 0;
          const branches = Object.entries(brs).map(([br, students]) => {
            secCount += students.length;
            return { branch: br, count: students.length, students };
          });
          total += secCount;
          return { section: sec, count: secCount, branches };
        });
        return { _id: y, total, sections };
      });
      return sendJson(res, { success: true, distribution, totalStudents: rows.length });
    }

    if (method === 'POST' && route === 'admin/bulk-delete-students') {
      if (!requireAdmin(req, res)) return;
      const body = await readJsonBody(req);
      const ids = Array.isArray(body.studentIds) ? body.studentIds.map(String) : [];
      if (mysqlPool) {
        let deleted = 0;
        for (const sid of ids) {
          const [r] = await mysqlPool.query('DELETE FROM students WHERE sid = ? OR id = ?', [sid, sid]);
          deleted += r.affectedRows || 0;
        }
        return sendJson(res, { success: true, deleted });
      }
      const before = store.students.length;
      store.students = store.students.filter((s) => !ids.includes(String(s.sid)) && !ids.includes(String(s.id)));
      saveStore();
      return sendJson(res, { success: true, deleted: before - store.students.length });
    }

    if (method === 'GET' && route.startsWith('reports/')) {
      if (!requireStaff(req, res)) return;
      const type = segments[1] || 'summary';
      const students = mysqlPool ? (await mysqlPool.query('SELECT COUNT(*) AS cnt FROM students'))[0][0].cnt : store.students.length;
      const attRows = mysqlPool ? (await mysqlPool.query('SELECT * FROM attendance LIMIT 1000'))[0] : store.attendance;
      const present = attRows.filter((a) => a.status === 'Present').length;
      if (type === 'summary') {
        return sendJson(res, {
          success: true, totalStudents: Number(students), totalClasses: attRows.length, totalPresent: present,
          attendanceRate: attRows.length ? Math.round((present / attRows.length) * 1000) / 10 : 0, driver: activeDriver,
        });
      }
      if (type === 'excel') {
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="attendance-report.csv"' });
        res.write('Date,Student ID,Student Name,Subject,Branch,Year,Section,Status\n');
        for (const r of attRows) {
          res.write([r.date, r.studentId, r.studentName, r.subject, r.branch, r.year, r.section, r.status].map((v) => `"${String(v || '').replace(/"/g, '""')}"`).join(',') + '\n');
        }
        res.end();
        return;
      }
      return sendError(res, 501, 'PDF export unavailable in lightweight mode; use Excel/CSV export.');
    }

    // Special public routes
    if (method === 'GET' && route === 'events/upcoming') {
      const rows = mysqlPool ? (await mysqlPool.query("SELECT * FROM events WHERE status = 'upcoming' OR status IS NULL ORDER BY id DESC LIMIT 50"))[0] : store.events.slice(0, 50);
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && route.startsWith('messages/inbox/') && segments[2]) {
      const target = segments[2].toLowerCase();
      const rows = mysqlPool
        ? (await mysqlPool.query("SELECT * FROM messages WHERE LOWER(target) = ? OR target = 'all' ORDER BY id DESC LIMIT 50", [target]))[0]
        : store.messages.filter((m) => String(m.target || '').toLowerCase() === target || m.target === 'all');
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && route === 'fast/student-feed') {
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM courses ORDER BY id DESC LIMIT 50'))[0] : store.courses.slice(0, 50);
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && route === 'faculty/by-role/' + (segments[2] || '') && segments[0] === 'faculty' && segments[1] === 'by-role') {
      const role = ROLE_SLUG_MAP[segments[2]] || segments[2];
      const rows = mysqlPool
        ? (await mysqlPool.query('SELECT * FROM faculty WHERE role = ?', [role]))[0]
        : store.faculty.filter((f) => f.role === role);
      return sendJson(res, { success: true, managers: rows.map(sanitize) });
    }

    if (method === 'GET' && route === 'analytics/dashboard') {
      if (!requireAuth(req, res)) return;
      const counts = {};
      for (const t of ['students', 'faculty', 'courses', 'attendance', 'exams', 'materials', 'events', 'achievements']) {
        counts[t] = mysqlPool ? Number((await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``))[0][0].cnt || 0) : store[t].length;
      }
      return sendJson(res, { success: true, counts, overallAttendance: 0, source: activeDriver });
    }

    if (method === 'GET' && route === 'achievements/all/list') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM achievements ORDER BY id DESC LIMIT 500'))[0] : store.achievements;
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && route === 'exams/all') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM exams ORDER BY id DESC LIMIT 500'))[0] : store.exams;
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && route === 'teaching-assignments') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM faculty ORDER BY id DESC'))[0] : store.faculty;
      return sendJson(res, rows.map(sanitize));
    }

    if (route === 'chat') {
      const user = requireAuth(req, res);
      if (!user) return;
      if (method === 'GET') {
        const rows = mysqlPool
          ? (await mysqlPool.query('SELECT * FROM chat_history WHERE userId = ? ORDER BY id ASC LIMIT 200', [user.id]))[0]
          : store.chat_history.filter((m) => m.userId === user.id);
        return sendJson(res, rows.map(sanitize));
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const msg = String(body.message || body.prompt || '').trim();
        if (!msg) return sendError(res, 400, 'Message is required');
        if (mysqlPool) await mysqlPool.query('INSERT INTO chat_history (userId, role, sender, message) VALUES (?, ?, ?, ?)', [user.id, user.role, 'user', msg]);
        else insertRow('chat_history', { userId: user.id, role: user.role, sender: 'user', message: msg });
        return sendJson(res, { success: true, reply: `Saved to fresh database (${activeDriver}).` });
      }
    }

    // Students & Faculty CRUD (fresh-json + basic MySQL)
    if (segments[0] === 'students' || segments[0] === 'faculty') {
      const tbl = segments[0];
      const sub = segments[1] || null;
      const idKey = tbl === 'students' ? 'sid' : 'facultyId';

      if (method === 'GET' && !sub) {
        if (!requireAuth(req, res)) return;
        const rows = mysqlPool ? (await mysqlPool.query(`SELECT * FROM \`${tbl}\` ORDER BY id DESC`))[0] : store[tbl];
        return sendJson(res, rows.map(sanitize));
      }
      if (method === 'GET' && sub && !segments[2]) {
        if (!requireAuth(req, res)) return;
        const row = await findByIdentifier(tbl, sub);
        if (!row) return sendError(res, 404, `${tbl} record not found`);
        return sendJson(res, sanitize(row));
      }
      if (method === 'GET' && tbl === 'students' && sub && segments[2] === 'overview') {
        const st = await findByIdentifier('students', sub);
        if (!st) return sendError(res, 404, 'Student not found');
        return sendJson(res, { student: sanitize(st), attendance: { totalClasses: 0, totalPresent: 0, percentage: 0 } });
      }
      if (method === 'GET' && tbl === 'students' && sub && (segments[2] === 'courses' || segments[2] === 'class-attendance')) {
        return sendJson(res, []);
      }
      if (method === 'POST' && !sub) {
        if (!requireStaff(req, res)) return;
        const body = await readJsonBody(req);
        const hashed = hashPassword(body.password || (tbl === 'students' ? 'Student@123' : 'Faculty@123'));
        if (mysqlPool) {
          if (tbl === 'students') {
            const [ins] = await mysqlPool.query(
              'INSERT INTO students (sid, studentName, email, password, branch, year, section, role) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
              [body.sid, body.studentName || body.name, String(body.email || '').toLowerCase(), hashed, body.branch || 'CSE', body.year || '1', body.section || 'A', 'student']
            );
            return sendJson(res, sanitize({ ...body, id: ins.insertId, _id: String(ins.insertId), role: 'student' }), 201);
          }
          const [ins] = await mysqlPool.query(
            'INSERT INTO faculty (facultyId, facultyName, name, email, password, department, role) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [body.facultyId, body.facultyName || body.name, body.facultyName || body.name, body.email || null, hashed, body.department || body.branch || null, body.role || 'Faculty']
          );
          return sendJson(res, sanitize({ ...body, id: ins.insertId, _id: String(ins.insertId) }), 201);
        }
        const row = insertRow(tbl, { ...body, password: hashed, role: body.role || (tbl === 'students' ? 'student' : 'Faculty') });
        return sendJson(res, sanitize(row), 201);
      }
      if ((method === 'PUT' || method === 'PATCH') && sub) {
        if (!requireAuth(req, res)) return;
        const body = await readJsonBody(req);
        const targetId = (sub === 'profile' || sub === 'admission-details') ? segments[2] : sub;
        if (!mysqlPool) {
          const item = store[tbl].find((x) => String(x.id) === String(targetId) || x[idKey] === String(targetId));
          if (!item) return sendError(res, 404, 'Record not found');
          const { password, ...rest } = body;
          Object.assign(item, rest, { updatedAt: new Date().toISOString() });
          if (password) item.password = hashPassword(password);
          saveStore();
          return sendJson(res, sanitize(item));
        }
        if (sub === 'admission-details') {
          await mysqlPool.query('UPDATE students SET admissionMode = ? WHERE sid = ?', [body.admissionType || 'V-SAT', targetId]);
          return sendJson(res, { success: true });
        }
        return sendJson(res, { success: true });
      }
      if (method === 'DELETE' && sub) {
        if (!requireAdmin(req, res)) return;
        if (mysqlPool) {
          await mysqlPool.query(`DELETE FROM \`${tbl}\` WHERE id = ? OR \`${idKey}\` = ?`, [sub, sub]);
          return sendJson(res, { success: true });
        }
        store[tbl] = store[tbl].filter((x) => String(x.id) !== String(sub) && x[idKey] !== String(sub));
        saveStore();
        return sendJson(res, { success: true });
      }
    }

    // Generic CRUD resources
    const head = segments[0] || '';
    if (CRUD_RESOURCES[head]) {
      const tbl = CRUD_RESOURCES[head];
      const id = segments[1] || null;
      if (method === 'GET') {
        if (!PUBLIC_GET_RESOURCES.has(head) && !requireAuth(req, res)) return;
        if (mysqlPool) {
          if (id && !['analysis', 'drivers', 'routes', 'vehicles', 'faculty', 'maintenance'].includes(id)) {
            const [r] = await mysqlPool.query(`SELECT * FROM \`${tbl}\` WHERE id = ? LIMIT 1`, [id]);
            if (!r[0]) return sendError(res, 404, 'Record not found');
            return sendJson(res, sanitize(r[0]));
          }
          const [rows] = await mysqlPool.query(`SELECT * FROM \`${tbl}\` ORDER BY id DESC LIMIT 500`);
          return sendJson(res, rows.map(sanitize));
        }
        if (id && !['analysis', 'drivers', 'routes', 'vehicles', 'faculty', 'maintenance'].includes(id)) {
          const item = store[tbl].find((x) => String(x.id) === String(id) || String(x._id) === String(id));
          if (!item) return sendError(res, 404, 'Record not found');
          return sendJson(res, sanitize(item));
        }
        return sendJson(res, store[tbl].map(sanitize));
      }
      if (method === 'POST') {
        if (!requireAuth(req, res)) return;
        const body = await readJsonBody(req);
        if (!mysqlPool) {
          const row = insertRow(tbl, body);
          return sendJson(res, sanitize(row), 201);
        }
        return sendJson(res, { success: true, id: '0' }, 201);
      }
      if ((method === 'PUT' || method === 'PATCH') && id) {
        if (!requireAuth(req, res)) return;
        const body = await readJsonBody(req);
        if (!mysqlPool) {
          const item = store[tbl].find((x) => String(x.id) === String(id) || String(x._id) === String(id));
          if (!item) return sendError(res, 404, 'Record not found');
          Object.assign(item, body, { updatedAt: new Date().toISOString() });
          saveStore();
          return sendJson(res, sanitize(item));
        }
        return sendJson(res, { success: true });
      }
      if (method === 'DELETE' && id) {
        if (!requireStaff(req, res)) return;
        if (!mysqlPool) {
          store[tbl] = store[tbl].filter((x) => String(x.id) !== String(id) && String(x._id) !== String(id));
          saveStore();
          return sendJson(res, { success: true });
        }
        await mysqlPool.query(`DELETE FROM \`${tbl}\` WHERE id = ?`, [id]);
        return sendJson(res, { success: true });
      }
    }

    if (method === 'POST' && route === 'agent/reload') {
      if (!requireStaff(req, res)) return;
      return sendJson(res, { success: true, message: 'OK' });
    }

    return sendError(res, 404, `API route not found: ${method} /api/${route}`);
  } catch (err) {
    console.error('[SERVER ERR]', err.message);
    return sendError(res, 500, 'Internal server error');
  }
}

initDatabase().then(() => {
  const server = http.createServer(handleRequest);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ Vu UniVerse360 Fresh Server (zero MongoDB) running on port ${PORT} [driver=${activeDriver}]`);
  });
});
