'use strict';
/**
 * Vu UniVerse360 - Fresh Zero-MongoDB API Server (Real-time SSE + Full CRUD)
 *
 * Database Modes:
 *   - MySQL: Set DB_HOST, DB_NAME, DB_USER, DB_PASS (or DB_DRIVER=mysql).
 *            Schema: ../database/vu_universe360_mysql.sql
 *   - Fresh local store (default when DB_HOST is unset):
 *            Auto-initialized at backend-nest/storage/fresh_db.json
 *
 * Also supports PHP + MySQL / SQLite via ../php-api/.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), '..', 'uploads');

const SEED_ADMIN = {
  adminId: (process.env.ADMIN_ID || 'admin').trim(),
  password: process.env.ADMIN_PASSWORD || 'Admin@2026!',
  email: (process.env.ADMIN_EMAIL || 'admin@vignan.ac.in').trim().toLowerCase(),
  name: (process.env.ADMIN_NAME || 'System Administrator').trim(),
};

const ENABLE_DEMO_ACCOUNTS = String(process.env.ENABLE_DEMO_ACCOUNTS || 'true').toLowerCase() !== 'false';
const DEMO_STUDENT_PASSWORD = process.env.DEMO_STUDENT_PASSWORD || 'Student@2026!';
const DEMO_FACULTY_PASSWORD = process.env.DEMO_FACULTY_PASSWORD || 'Faculty@2026!';

const DEMO_STUDENTS = [
  { sid: 'STU001', studentName: 'Demo Student', email: 'student@vignan.ac.in', branch: 'CSE', year: '3', section: 'A', gender: 'Male', phone: '9876543210', admissionMode: 'EAMCET', address: 'Guntur, AP', bio: 'CSE 3rd Year Student', avatar: 'Midnight', role: 'student' },
  { sid: '23CSE002', studentName: 'Ananya Reddy', email: 'ananya.cse@vignan.ac.in', branch: 'CSE', year: '2', section: 'B', gender: 'Female', phone: '9876543211', admissionMode: 'V-SET', address: 'Vijayawada, AP', bio: 'Full-Stack & AI Enthusiast', avatar: 'Aria', role: 'student' },
  { sid: '23ECE001', studentName: 'Karthik Sharma', email: 'karthik.ece@vignan.ac.in', branch: 'ECE', year: '3', section: 'A', gender: 'Male', phone: '9876543212', admissionMode: 'EAMCET', address: 'Hyderabad, TS', bio: 'Embedded Systems & VLSI', avatar: 'Leo', role: 'student' },
  { sid: '24ECE002', studentName: 'Divya Nair', email: 'divya.ece@vignan.ac.in', branch: 'ECE', year: '1', section: 'B', gender: 'Female', phone: '9876543213', admissionMode: 'V-SET', address: 'Visakhapatnam, AP', bio: 'Signal Processing Learner', avatar: 'Sasha', role: 'student' },
  { sid: '23AIML001', studentName: 'Rohan Verma', email: 'rohan.aiml@vignan.ac.in', branch: 'AIML', year: '3', section: 'A', gender: 'Male', phone: '9876543214', admissionMode: 'JEE_MAINS', address: 'Bengaluru, KA', bio: 'Machine Learning & NLP', avatar: 'Jasper', role: 'student' },
  { sid: '24AIML002', studentName: 'Sneha Patel', email: 'sneha.aiml@vignan.ac.in', branch: 'AIML', year: '2', section: 'A', gender: 'Female', phone: '9876543215', admissionMode: 'V-SET', address: 'Ahmedabad, GJ', bio: 'Computer Vision Explorer', avatar: 'Aria', role: 'student' },
  { sid: '22IT001', studentName: 'Arjun Rao', email: 'arjun.it@vignan.ac.in', branch: 'IT', year: '4', section: 'A', gender: 'Male', phone: '9876543216', admissionMode: 'EAMCET', address: 'Warangal, TS', bio: 'Cloud & DevOps Developer', avatar: 'Leo', role: 'student' },
  { sid: '23IT002', studentName: 'Priya Menon', email: 'priya.it@vignan.ac.in', branch: 'IT', year: '2', section: 'B', gender: 'Female', phone: '9876543217', admissionMode: 'ECET', address: 'Kochi, KL', bio: 'Web & Cybersecurity Enthusiast', avatar: 'Sasha', role: 'student' },
  { sid: '22EEE001', studentName: 'Vikram Singh', email: 'vikram.eee@vignan.ac.in', branch: 'EEE', year: '4', section: 'A', gender: 'Male', phone: '9876543218', admissionMode: 'EAMCET', address: 'Jaipur, RJ', bio: 'Power Systems & EV Tech', avatar: 'Jasper', role: 'student' },
  { sid: '24EEE002', studentName: 'Lakshmi Devi', email: 'lakshmi.eee@vignan.ac.in', branch: 'EEE', year: '1', section: 'A', gender: 'Female', phone: '9876543219', admissionMode: 'V-SET', address: 'Tirupati, AP', bio: 'Control Systems & Automation', avatar: 'Aria', role: 'student' },
  { sid: '22MECH001', studentName: 'Siddharth Kulkarni', email: 'siddharth.mech@vignan.ac.in', branch: 'MECH', year: '4', section: 'A', gender: 'Male', phone: '9876543220', admissionMode: 'ECET', address: 'Pune, MH', bio: 'CAD/CAM & Robotics', avatar: 'Leo', role: 'student' },
  { sid: '23MECH002', studentName: 'Meera Joshi', email: 'meera.mech@vignan.ac.in', branch: 'MECH', year: '2', section: 'B', gender: 'Female', phone: '9876543221', admissionMode: 'EAMCET', address: 'Nagpur, MH', bio: 'Thermal & Aerospace Design', avatar: 'Sasha', role: 'student' },
  { sid: '23CIVIL001', studentName: 'Nikhil Kumar', email: 'nikhil.civil@vignan.ac.in', branch: 'CIVIL', year: '3', section: 'A', gender: 'Male', phone: '9876543222', admissionMode: 'EAMCET', address: 'Patna, BR', bio: 'Structural Engineering', avatar: 'Midnight', role: 'student' },
  { sid: '24CIVIL002', studentName: 'Kavya Iyer', email: 'kavya.civil@vignan.ac.in', branch: 'CIVIL', year: '1', section: 'B', gender: 'Female', phone: '9876543223', admissionMode: 'V-SET', address: 'Chennai, TN', bio: 'Sustainable Urban Planning', avatar: 'Aria', role: 'student' },
];

const DEMO_FACULTY_AND_MANAGERS = [
  { facultyId: 'FAC001', facultyName: 'Demo Faculty', email: 'faculty@vignan.ac.in', department: 'CSE', branch: 'CSE', designation: 'Professor', role: 'Faculty', assignments: [{ year: '3', section: 'A', branch: 'CSE', subject: 'Database Management Systems' }] },
  { facultyId: 'FAC_CSE', facultyName: 'Dr. Ramesh Babu', email: 'ramesh.cse@vignan.ac.in', department: 'CSE', branch: 'CSE', designation: 'HOD & Professor', role: 'Faculty', assignments: [{ year: '3', section: 'A', branch: 'CSE', subject: 'Operating Systems' }, { year: '2', section: 'B', branch: 'CSE', subject: 'Data Structures' }] },
  { facultyId: 'FAC_ECE', facultyName: 'Dr. Suresh Kumar', email: 'suresh.ece@vignan.ac.in', department: 'ECE', branch: 'ECE', designation: 'HOD & Professor', role: 'Faculty', assignments: [{ year: '3', section: 'A', branch: 'ECE', subject: 'VLSI Design' }] },
  { facultyId: 'FAC_AIML', facultyName: 'Dr. Padma Latha', email: 'padma.aiml@vignan.ac.in', department: 'AIML', branch: 'AIML', designation: 'Associate Professor', role: 'Faculty', assignments: [{ year: '3', section: 'A', branch: 'AIML', subject: 'Machine Learning' }] },
  { facultyId: 'FAC_IT', facultyName: 'Prof. Kiran Mai', email: 'kiran.it@vignan.ac.in', department: 'IT', branch: 'IT', designation: 'Associate Professor', role: 'Faculty', assignments: [{ year: '4', section: 'A', branch: 'IT', subject: 'Cloud Computing' }] },
  { facultyId: 'FAC_EEE', facultyName: 'Dr. Venkatesh Rao', email: 'venkatesh.eee@vignan.ac.in', department: 'EEE', branch: 'EEE', designation: 'Professor', role: 'Faculty', assignments: [{ year: '4', section: 'A', branch: 'EEE', subject: 'Power Electronics' }] },
  { facultyId: 'FAC_MECH', facultyName: 'Dr. Prasad Murthy', email: 'prasad.mech@vignan.ac.in', department: 'MECH', branch: 'MECH', designation: 'Professor', role: 'Faculty', assignments: [{ year: '4', section: 'A', branch: 'MECH', subject: 'Thermodynamics' }] },
  { facultyId: 'FAC_CIVIL', facultyName: 'Dr. Madhavi Devi', email: 'madhavi.civil@vignan.ac.in', department: 'CIVIL', branch: 'CIVIL', designation: 'Professor', role: 'Faculty', assignments: [{ year: '3', section: 'A', branch: 'CIVIL', subject: 'Structural Analysis' }] },
  { facultyId: 'ATT001', facultyName: 'Attendance Manager', email: 'attendance@vignan.ac.in', department: 'Administration', branch: 'CSE', designation: 'Manager', role: 'Attendance Manager' },
  { facultyId: 'SCH001', facultyName: 'Schedule Manager', email: 'schedule@vignan.ac.in', department: 'Academics', branch: 'CSE', designation: 'Manager', role: 'Schedule Manager' },
  { facultyId: 'ACH001', facultyName: 'Achievement Manager', email: 'achievement@vignan.ac.in', department: 'Student Affairs', branch: 'CSE', designation: 'Manager', role: 'Achievement Manager', isAchievementManager: true },
  { facultyId: 'ADM001', facultyName: 'Admissions Manager', email: 'admissions@vignan.ac.in', department: 'Admissions', branch: 'CSE', designation: 'Manager', role: 'Admissions Manager' },
  { facultyId: 'EVT001', facultyName: 'Events Manager', email: 'events@vignan.ac.in', department: 'Events', branch: 'CSE', designation: 'Manager', role: 'Events Manager' },
  { facultyId: 'FIN001', facultyName: 'Finance Manager', email: 'finance@vignan.ac.in', department: 'Finance', branch: 'CSE', designation: 'Manager', role: 'Finance Manager' },
  { facultyId: 'HOS001', facultyName: 'Hostel Manager', email: 'hostel@vignan.ac.in', department: 'Hostel', branch: 'CSE', designation: 'Manager', role: 'Hostel Manager' },
  { facultyId: 'LIB001', facultyName: 'Library Manager', email: 'library@vignan.ac.in', department: 'Library', branch: 'CSE', designation: 'Manager', role: 'Library Manager' },
  { facultyId: 'TRN001', facultyName: 'Transport Manager', email: 'transport@vignan.ac.in', department: 'Transport', branch: 'CSE', designation: 'Manager', role: 'Transport Manager' },
  { facultyId: 'PLC001', facultyName: 'Placement Manager', email: 'placement@vignan.ac.in', department: 'Placements', branch: 'CSE', designation: 'Manager', role: 'Placement Manager' },
  { facultyId: 'RES001', facultyName: 'Research Manager', email: 'research@vignan.ac.in', department: 'Research', branch: 'CSE', designation: 'Manager', role: 'Research Manager' },
];

const DEMO_COURSES = [
  { code: 'CS301', name: 'Database Management Systems', branch: 'CSE', year: '3', semester: '5', section: 'All', credits: 4, type: 'Core' },
  { code: 'CS302', name: 'Operating Systems', branch: 'CSE', year: '3', semester: '5', section: 'All', credits: 4, type: 'Core' },
  { code: 'CS201', name: 'Data Structures & Algorithms', branch: 'CSE', year: '2', semester: '3', section: 'All', credits: 4, type: 'Core' },
  { code: 'EC301', name: 'VLSI Design', branch: 'ECE', year: '3', semester: '5', section: 'All', credits: 4, type: 'Core' },
  { code: 'EC201', name: 'Signals & Systems', branch: 'ECE', year: '2', semester: '3', section: 'All', credits: 3, type: 'Core' },
  { code: 'EC101', name: 'Basic Electronics', branch: 'ECE', year: '1', semester: '1', section: 'All', credits: 3, type: 'Core' },
  { code: 'AI301', name: 'Machine Learning', branch: 'AIML', year: '3', semester: '5', section: 'All', credits: 4, type: 'Core' },
  { code: 'AI201', name: 'Python for Data Science', branch: 'AIML', year: '2', semester: '3', section: 'All', credits: 3, type: 'Core' },
  { code: 'AI302', name: 'Natural Language Processing', branch: 'AIML', year: '3', semester: '6', section: 'All', credits: 3, type: 'Elective' },
  { code: 'IT401', name: 'Cloud Computing', branch: 'IT', year: '4', semester: '7', section: 'All', credits: 4, type: 'Core' },
  { code: 'IT201', name: 'Web Technologies', branch: 'IT', year: '2', semester: '3', section: 'All', credits: 3, type: 'Core' },
  { code: 'IT301', name: 'Cyber Security', branch: 'IT', year: '3', semester: '5', section: 'All', credits: 3, type: 'Elective' },
  { code: 'EE401', name: 'Power Electronics', branch: 'EEE', year: '4', semester: '7', section: 'All', credits: 4, type: 'Core' },
  { code: 'EE201', name: 'Electrical Circuits', branch: 'EEE', year: '2', semester: '3', section: 'All', credits: 4, type: 'Core' },
  { code: 'EE101', name: 'Control Systems Basics', branch: 'EEE', year: '1', semester: '2', section: 'All', credits: 3, type: 'Core' },
  { code: 'ME401', name: 'Thermodynamics', branch: 'MECH', year: '4', semester: '7', section: 'All', credits: 4, type: 'Core' },
  { code: 'ME201', name: 'Engineering Mechanics', branch: 'MECH', year: '2', semester: '3', section: 'All', credits: 3, type: 'Core' },
  { code: 'ME301', name: 'CAD/CAM Design', branch: 'MECH', year: '3', semester: '5', section: 'All', credits: 3, type: 'Lab' },
  { code: 'CE301', name: 'Structural Analysis', branch: 'CIVIL', year: '3', semester: '5', section: 'All', credits: 4, type: 'Core' },
  { code: 'CE201', name: 'Surveying & Geomatics', branch: 'CIVIL', year: '2', semester: '3', section: 'All', credits: 3, type: 'Core' },
  { code: 'CE101', name: 'Environmental Engineering', branch: 'CIVIL', year: '1', semester: '2', section: 'All', credits: 3, type: 'Core' },
];

const DEMO_EVENTS = [
  { title: 'Vu UniVerse360 Tech Symposium 2026', description: 'Annual inter-department hackathon, paper presentations, and robotics expo.', date: '2026-12-28', time: '09:30 AM', venue: 'Main Auditorium', category: 'Technical', organizer: 'CSE & AIML Dept', status: 'upcoming' },
  { title: 'Campus Placement Drive — Product Engineering', description: 'Pre-placement talk and online assessment for final-year students.', date: '2027-01-08', time: '10:00 AM', venue: 'Placement Cell Block B', category: 'Placement', organizer: 'Placement Manager', status: 'upcoming' },
  { title: 'Annual Cultural & Sports Fest', description: 'Music, dance, athletics, and department championship trophy.', date: '2027-01-20', time: '04:00 PM', venue: 'Open Air Theatre', category: 'Cultural', organizer: 'Events Manager', status: 'upcoming' },
];

const DEMO_MESSAGES = [
  { sender: 'System Administrator', senderRole: 'admin', target: 'all', type: 'announcement', subject: 'Welcome to Vu UniVerse360', message: 'All 7 engineering departments (CSE, ECE, AIML, IT, EEE, MECH, CIVIL) are live on the fresh database.' },
  { sender: 'Placement Manager', senderRole: 'faculty', target: 'students', type: 'announcement', subject: 'Placement Registration Open', message: 'Final-year students across all branches can now register for the January placement drive.' },
];

const DEMO_TODOS = [
  { text: 'Verify faculty assignments for all 7 departments', target: 'all', dueDate: '2026-12-24', completed: false },
  { text: 'Publish Semester 5 examination timetable', target: 'students', dueDate: '2026-12-26', completed: false },
  { text: 'Review pending fee receipts and scholarships', target: 'admin', dueDate: '2026-12-30', completed: false },
];

const TABLES = [
  'admins', 'students', 'faculty', 'courses', 'enrollments', 'attendance',
  'marks', 'materials', 'messages', 'password_resets', 'todos', 'events',
  'exams', 'fees', 'hostel', 'library', 'transport', 'transport_meta',
  'placements', 'admissions', 'achievements', 'academic_pulse', 'skill_boost',
  'schedule', 'roadmaps', 'chat_history', 'student_notes', 'whiteboard',
  'support_tickets',
];

// ---------------------------------------------------------------------
// Real-time SSE Broadcast Hub
// ---------------------------------------------------------------------

const sseClients = new Set();

function broadcastUpdate(resource, action = 'update', id = null, data = null) {
  const payload = JSON.stringify({
    resource,
    action,
    id: id !== null && id !== undefined ? String(id) : null,
    ...(data ? { data } : {}),
    timestamp: new Date().toISOString(),
  });
  const chunk = `data: ${payload}\n\n`;
  for (const clientRes of sseClients) {
    try {
      clientRes.write(chunk);
    } catch (_) {
      sseClients.delete(clientRes);
    }
  }
}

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
  let changed = false;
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
    changed = true;
    console.log(`[DB] Fresh database initialized. Seeded admin account: ${SEED_ADMIN.adminId}`);
  }

  if (ENABLE_DEMO_ACCOUNTS) {
    for (const s of DEMO_STUDENTS) {
      if (!store.students.some((x) => x.sid === s.sid)) {
        store._seq.students = (store._seq.students || 0) + 1;
        const now = new Date().toISOString();
        store.students.push({
          ...s,
          name: s.studentName,
          id: store._seq.students,
          _id: String(store._seq.students),
          password: hashPassword(DEMO_STUDENT_PASSWORD),
          stats: { streak: 1, lastLogin: now },
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    for (const f of DEMO_FACULTY_AND_MANAGERS) {
      if (!store.faculty.some((x) => x.facultyId === f.facultyId)) {
        store._seq.faculty = (store._seq.faculty || 0) + 1;
        const now = new Date().toISOString();
        store.faculty.push({
          ...f,
          name: f.facultyName,
          id: store._seq.faculty,
          _id: String(store._seq.faculty),
          password: hashPassword(DEMO_FACULTY_PASSWORD),
          assignments: f.assignments || [],
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    for (const c of DEMO_COURSES) {
      if (!store.courses.some((x) => x.code === c.code || x.courseCode === c.code)) {
        store._seq.courses = (store._seq.courses || 0) + 1;
        const now = new Date().toISOString();
        store.courses.push({
          ...c,
          courseName: c.name,
          courseCode: c.code,
          id: store._seq.courses,
          _id: String(store._seq.courses),
          modules: [],
          students: [],
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    for (let i = 0; i < DEMO_STUDENTS.length; i++) {
      const s = DEMO_STUDENTS[i];
      if (!store.fees.some((x) => x.studentId === s.sid || x.sid === s.sid)) {
        store._seq.fees = (store._seq.fees || 0) + 1;
        const now = new Date().toISOString();
        const paid = i % 3 === 0 ? 120000 : (i % 3 === 1 ? 80000 : 40000);
        store.fees.push({
          id: store._seq.fees,
          _id: String(store._seq.fees),
          studentId: s.sid,
          sid: s.sid,
          studentName: s.studentName,
          branch: s.branch,
          year: s.year,
          amount: 120000,
          paidAmount: paid,
          feeType: 'Tuition',
          semester: String(Number(s.year) * 2 - 1),
          status: paid >= 120000 ? 'paid' : 'partial',
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    if (store.events.length === 0) {
      for (const e of DEMO_EVENTS) {
        store._seq.events = (store._seq.events || 0) + 1;
        const now = new Date().toISOString();
        store.events.push({ ...e, id: store._seq.events, _id: String(store._seq.events), createdAt: now, updatedAt: now });
        changed = true;
      }
    }

    if (store.messages.length === 0) {
      for (const m of DEMO_MESSAGES) {
        store._seq.messages = (store._seq.messages || 0) + 1;
        const now = new Date().toISOString();
        store.messages.push({ ...m, date: now, id: store._seq.messages, _id: String(store._seq.messages), createdAt: now, updatedAt: now });
        changed = true;
      }
    }

    if (store.todos.length === 0) {
      for (const t of DEMO_TODOS) {
        store._seq.todos = (store._seq.todos || 0) + 1;
        const now = new Date().toISOString();
        store.todos.push({ ...t, title: t.text, id: store._seq.todos, _id: String(store._seq.todos), createdAt: now, updatedAt: now });
        changed = true;
      }
    }
  }

  if (changed) {
    saveStore();
    console.log(`[DB] Seeded campus data (admins=${store.admins.length}, students=${store.students.length}, faculty/managers=${store.faculty.length}, courses=${store.courses.length}, fees=${store.fees.length})`);
  }
}

async function ensureMysqlSeed() {
  const [rows] = await mysqlPool.query('SELECT COUNT(*) AS cnt FROM admins');
  if (Number(rows[0]?.cnt || 0) === 0) {
    await mysqlPool.query(
      'INSERT INTO admins (adminId, email, password, name, role, isAdmin) VALUES (?, ?, ?, ?, ?, 1)',
      [SEED_ADMIN.adminId, SEED_ADMIN.email, hashPassword(SEED_ADMIN.password), SEED_ADMIN.name, 'admin']
    );
  }
  if (ENABLE_DEMO_ACCOUNTS) {
    for (const s of DEMO_STUDENTS) {
      const [exists] = await mysqlPool.query('SELECT id FROM students WHERE sid = ? LIMIT 1', [s.sid]);
      if (exists.length === 0) {
        await mysqlPool.query(
          'INSERT INTO students (sid, studentName, email, password, branch, year, section, avatar, role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [s.sid, s.studentName, s.email, hashPassword(DEMO_STUDENT_PASSWORD), s.branch, s.year, s.section, s.avatar, 'student']
        );
      }
    }
    for (const f of DEMO_FACULTY_AND_MANAGERS) {
      const [exists] = await mysqlPool.query('SELECT id FROM faculty WHERE facultyId = ? LIMIT 1', [f.facultyId]);
      if (exists.length === 0) {
        await mysqlPool.query(
          'INSERT INTO faculty (facultyId, facultyName, name, email, password, branch, department, designation, role, isAchievementManager, assignments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [f.facultyId, f.facultyName, f.facultyName, f.email, hashPassword(DEMO_FACULTY_PASSWORD), f.branch, f.department, f.designation, f.role, f.isAchievementManager ? 1 : 0, '[]']
        );
      }
    }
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
      await ensureMysqlSeed();
      return;
    } catch (err) {
      console.warn(`[DB] MySQL unavailable (${err.message}); using fresh local database.`);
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
  if (copy.data && typeof copy.data === 'string') {
    try { copy.data = JSON.parse(copy.data); } catch (_) {}
  }
  if (copy.assignments && typeof copy.assignments === 'string') {
    try { copy.assignments = JSON.parse(copy.assignments); } catch (_) {}
  }
  if (copy.modules && typeof copy.modules === 'string') {
    try { copy.modules = JSON.parse(copy.modules); } catch (_) {}
  }
  return copy;
}

function insertRow(table, data) {
  store._seq[table] = (store._seq[table] || 0) + 1;
  const now = new Date().toISOString();
  const row = {
    ...data,
    id: store._seq[table],
    _id: String(store._seq[table]),
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
  store[table].unshift(row);
  saveStore();
  return row;
}

function normalizeStudent(body) {
  const out = { ...body };
  if (out.name && !out.studentName) out.studentName = out.name;
  if (out.studentName && !out.name) out.name = out.studentName;
  if (out.email) out.email = String(out.email).trim().toLowerCase();
  if (out.sid) out.sid = String(out.sid).trim();
  if (out.branch === undefined && out.department) out.branch = out.department;
  return out;
}

function normalizeFaculty(body) {
  const out = { ...body };
  if (out.name && !out.facultyName) out.facultyName = out.name;
  if (out.facultyName && !out.name) out.name = out.facultyName;
  if (out.department && !out.branch) out.branch = out.department;
  if (out.branch && !out.department) out.department = out.branch;
  if (out.email) out.email = String(out.email).trim().toLowerCase();
  if (out.facultyId) out.facultyId = String(out.facultyId).trim();
  if (typeof out.assignments === 'string') {
    try { out.assignments = JSON.parse(out.assignments); } catch (_) { out.assignments = []; }
  }
  if (!Array.isArray(out.assignments) && out.assignments === undefined) out.assignments = [];
  return out;
}

function normalizeCourse(body) {
  const out = { ...body };
  if (out.name && !out.courseName) out.courseName = out.name;
  if (out.courseName && !out.name) out.name = out.courseName;
  if (out.code && !out.courseCode) out.courseCode = out.code;
  if (out.courseCode && !out.code) out.code = out.courseCode;
  return out;
}

// ---------------------------------------------------------------------
// HTTP, JSON, & Multipart Upload Helpers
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
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
  });
  res.end(JSON.stringify(data));
}

function sendError(res, status, message, error) {
  const names = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 501: 'Not Implemented' };
  sendJson(res, { success: false, statusCode: status, error: error || names[status] || 'Internal Server Error', message }, status);
}

function readRawBuffer(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        return resolve(Buffer.alloc(0));
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', () => resolve(Buffer.alloc(0)));
  });
}

function saveUploadedFile(originalName, contentBuf, subdir = 'materials') {
  const allowed = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv']);
  const ext = path.extname(originalName || '').replace('.', '').toLowerCase() || 'bin';
  if (!allowed.has(ext)) return null;
  const targetDir = path.join(UPLOAD_DIR, subdir);
  fs.mkdirSync(targetDir, { recursive: true });
  const safeName = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(targetDir, safeName), contentBuf);
  return { url: `/uploads/${subdir}/${safeName}`, fileName: originalName || safeName };
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) return { fields: {}, files: [] };
  const boundary = Buffer.from(`--${(match[1] || match[2]).trim()}`);
  const fields = {};
  const files = [];

  let pos = buffer.indexOf(boundary);
  while (pos !== -1) {
    pos += boundary.length;
    if (buffer.slice(pos, pos + 2).toString() === '--') break;
    if (buffer.slice(pos, pos + 2).toString() === '\r\n') pos += 2;
    const nextPos = buffer.indexOf(boundary, pos);
    if (nextPos === -1) break;
    let part = buffer.slice(pos, nextPos);
    if (part.slice(-2).toString() === '\r\n') part = part.slice(0, -2);
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) { pos = nextPos; continue; }
    const headerStr = part.slice(0, headerEnd).toString('utf8');
    const bodyBuf = part.slice(headerEnd + 4);
    const nameMatch = /name="([^"]+)"/i.exec(headerStr);
    const fileMatch = /filename="([^"]*)"/i.exec(headerStr);
    if (nameMatch) {
      const fieldName = nameMatch[1];
      if (fileMatch && fileMatch[1]) {
        files.push({ fieldName, originalName: fileMatch[1], buffer: bodyBuf });
      } else {
        fields[fieldName] = bodyBuf.toString('utf8');
      }
    }
    pos = nextPos;
  }
  return { fields, files };
}

async function readRequestData(req) {
  const ct = String(req.headers['content-type'] || '');
  const buf = await readRawBuffer(req);
  if (ct.includes('multipart/form-data')) {
    return parseMultipart(buf, ct);
  }
  const str = buf.toString('utf8').trim();
  if (!str) return { fields: {}, files: [] };
  try {
    return { fields: JSON.parse(str), files: [] };
  } catch (_) {
    return { fields: {}, files: [] };
  }
}

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return req.headers['x-admin-token'] || req.headers['x-faculty-token'] || req.headers['x-student-token'] || null;
}

function requireAuth(req, res) {
  const payload = verifyJwt(extractToken(req));
  if (!payload) { sendError(res, 401, 'Authentication required'); return null; }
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
// Auth Helpers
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
    success: true, token, role: 'admin', userType: 'admin',
    adminData: {
      id: String(admin.id), _id: String(admin.id), adminId: admin.adminId,
      name: admin.name || 'Administrator', email: admin.email || null,
      role: admin.role || 'admin', profilePic: admin.profilePic || admin.profileImage || null,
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
    success: true, token, role: faculty.role || 'faculty', userType: 'faculty',
    facultyData: {
      id: String(faculty.id), _id: String(faculty.id), facultyId: faculty.facultyId,
      name: faculty.facultyName || faculty.name, facultyName: faculty.facultyName || faculty.name,
      email: faculty.email, department: faculty.branch || faculty.department,
      designation: faculty.designation, role: faculty.role || 'Faculty', assignments,
      profilePic: faculty.profilePic || faculty.image || null,
    },
  };
}

async function tryStudentLogin(identifier, password) {
  const student = await findByIdentifier('students', identifier);
  if (!student || !verifyPassword(password, student.password)) return null;
  const token = signJwt({ id: student.sid, role: 'student' });
  return {
    success: true, token, role: 'student', userType: 'student',
    studentData: {
      id: String(student.id), _id: String(student.id), sid: student.sid,
      studentName: student.studentName || student.name, email: student.email,
      branch: student.branch, year: student.year, section: student.section,
      profileImage: student.profileImage || null,
      profilePic: student.profilePic || student.profileImage || student.avatar || null,
      avatar: student.avatar || 'Midnight', phone: student.phone || null,
      gender: student.gender || null, bio: student.bio || null, address: student.address || null,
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
  curriculum: 'courses',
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

const MIME_MAP = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.webp': 'image/webp', '.pdf': 'application/pdf', '.txt': 'text/plain', '.csv': 'text/csv',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

async function handleRequest(req, res) {
  setCors(req, res);
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';

  // Serve uploaded static assets safely
  if (method === 'GET' && pathname.startsWith('/uploads/')) {
    const rel = decodeURIComponent(pathname.slice('/uploads/'.length)).replace(/\.\.+/g, '');
    const full = path.join(UPLOAD_DIR, rel);
    if (full.startsWith(path.resolve(UPLOAD_DIR)) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream', 'Cross-Origin-Resource-Policy': 'cross-origin' });
      fs.createReadStream(full).pipe(res);
      return;
    }
    return sendError(res, 404, 'File not found');
  }

  const apiIdx = pathname.indexOf('/api');
  const route = apiIdx >= 0 ? pathname.slice(apiIdx + 4).replace(/^\/+/, '') : pathname.replace(/^\/+/, '');
  const segments = route ? route.split('/').map((s) => decodeURIComponent(s)) : [];
  const query = Object.fromEntries(parsed.searchParams.entries());

  try {
    // Health & test
    if (method === 'GET' && route === 'test') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('backend works!');
      return;
    }

    if (method === 'GET' && route === 'system/health') {
      if (mysqlPool) await mysqlPool.query('SELECT 1');
      return sendJson(res, {
        status: 'up', timestamp: new Date().toISOString(), database: 'connected',
        driver: activeDriver, sseClients: sseClients.size,
        uptime: `${Math.round(process.uptime())} seconds`, version: '2.1.0-fresh',
      });
    }

    // Real-time SSE Stream
    if (method === 'GET' && (route === 'stream' || route === 'sse')) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`data: ${JSON.stringify({ resource: 'system', action: 'connected', driver: activeDriver })}\n\n`);
      sseClients.add(res);
      const timer = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (_) { clearInterval(timer); sseClients.delete(res); }
      }, 20000);
      req.on('close', () => { clearInterval(timer); sseClients.delete(res); });
      return;
    }

    // Auth
    if (method === 'POST' && route === 'admin/login') {
      const { fields: body } = await readRequestData(req);
      const id = String(body.adminId || body.identifier || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Admin ID and password are required');
      const result = await tryAdminLogin(id, pw);
      if (!result) return sendError(res, 401, 'Invalid Admin ID or password');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'faculty/login') {
      const { fields: body } = await readRequestData(req);
      const id = String(body.facultyId || body.email || body.identifier || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Faculty ID and password are required');
      const result = await tryFacultyLogin(id, pw);
      if (!result) return sendError(res, 401, 'Invalid Faculty ID or password');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'students/login') {
      const { fields: body } = await readRequestData(req);
      const id = String(body.sid || body.email || body.identifier || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Student ID and password are required');
      const result = await tryStudentLogin(id, pw);
      if (!result) return sendError(res, 401, 'Invalid Student ID or password');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'login') {
      const { fields: body } = await readRequestData(req);
      const id = String(body.identifier || body.email || body.adminId || body.facultyId || body.sid || '').trim();
      const pw = String(body.password || '');
      if (!id || !pw) return sendError(res, 400, 'Identifier and password are required');
      const result = (await tryAdminLogin(id, pw)) || (await tryFacultyLogin(id, pw)) || (await tryStudentLogin(id, pw));
      if (!result) return sendError(res, 401, 'Invalid credentials: User not found in any role (Admin, Faculty, or Student)');
      return sendJson(res, result);
    }

    if (method === 'POST' && route === 'students/register') {
      const { fields: body } = await readRequestData(req);
      for (const f of ['studentName', 'sid', 'email', 'password', 'year', 'section', 'branch']) {
        if (!String(body[f] || '').trim()) return sendError(res, 400, `Missing required field: ${f}`);
      }
      const norm = normalizeStudent(body);
      if (await findByIdentifier('students', norm.sid) || await findByIdentifier('students', norm.email)) {
        return sendError(res, 409, 'A student with this Student ID or email already exists');
      }
      const hashed = hashPassword(body.password);
      let row;
      if (mysqlPool) {
        const [ins] = await mysqlPool.query(
          'INSERT INTO students (studentName, sid, email, password, year, section, branch, avatar, role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [norm.studentName, norm.sid, norm.email, hashed, String(norm.year), String(norm.section), String(norm.branch), norm.avatar || 'Midnight', 'student']
        );
        row = { ...norm, id: ins.insertId, _id: String(ins.insertId), role: 'student' };
      } else {
        row = insertRow('students', {
          studentName: norm.studentName, name: norm.studentName, sid: norm.sid, email: norm.email,
          password: hashed, year: String(norm.year), section: String(norm.section),
          branch: String(norm.branch), avatar: norm.avatar || 'Midnight', role: 'student',
          stats: { streak: 1, lastLogin: new Date().toISOString() },
        });
      }
      broadcastUpdate('students', 'create', row.id, sanitize(row));
      const token = signJwt({ id: norm.sid, role: 'student' });
      return sendJson(res, { success: true, token, studentData: sanitize(row) }, 201);
    }

    // Password Reset
    if (method === 'POST' && route === 'forgot-password') {
      const { fields: body } = await readRequestData(req);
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
      broadcastUpdate('messages', 'create');
      return sendJson(res, { success: true, message: 'Verification code saved to your inbox.', email: user.email });
    }

    if (method === 'POST' && route === 'reset-password') {
      const { fields: body } = await readRequestData(req);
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
      const countTables = ['students', 'faculty', 'courses', 'enrollments', 'attendance', 'exams', 'materials', 'messages', 'todos', 'fees', 'events', 'achievements'];
      const counts = {};
      if (mysqlPool) {
        for (const t of countTables) {
          const [r] = await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``);
          counts[t] = Number(r[0]?.cnt || 0);
        }
        const [st] = await mysqlPool.query('SELECT * FROM students ORDER BY id DESC LIMIT 10');
        const [fa] = await mysqlPool.query('SELECT * FROM faculty ORDER BY id DESC LIMIT 10');
        const [fe] = await mysqlPool.query('SELECT COALESCE(SUM(paidAmount), 0) AS rev FROM fees');
        counts.revenue = Number(fe[0]?.rev || 0);
        return sendJson(res, { status: 'connected', database: activeDriver, counts, samples: { students: st.map(sanitize), faculty: fa.map(sanitize) } });
      }
      for (const t of countTables) counts[t] = store[t].length;
      counts.revenue = store.fees.reduce((acc, f) => acc + Number(f.paidAmount || f.paid || 0), 0);
      return sendJson(res, {
        status: 'connected', database: activeDriver, counts,
        samples: {
          students: store.students.slice(0, 10).map(sanitize),
          faculty: store.faculty.slice(0, 10).map(sanitize),
          todos: store.todos.slice(0, 10).map(sanitize),
          messages: store.messages.slice(0, 10).map(sanitize),
        },
      });
    }

    if (method === 'POST' && (route === 'admin/sync-database' || route === 'admin/sync-relationships')) {
      if (!requireAdmin(req, res)) return;
      broadcastUpdate('students', 'sync');
      broadcastUpdate('faculty', 'sync');
      broadcastUpdate('courses', 'sync');
      return sendJson(res, { success: true, message: `Database synced (${activeDriver}).`, created: 0 });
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
      const { fields: body } = await readRequestData(req);
      const ids = Array.isArray(body.studentIds) ? body.studentIds.map(String) : [];
      if (mysqlPool) {
        let deleted = 0;
        for (const sid of ids) {
          const [r] = await mysqlPool.query('DELETE FROM students WHERE sid = ? OR id = ?', [sid, sid]);
          deleted += r.affectedRows || 0;
        }
        broadcastUpdate('students', 'delete');
        return sendJson(res, { success: true, deleted });
      }
      const before = store.students.length;
      store.students = store.students.filter((s) => !ids.includes(String(s.sid)) && !ids.includes(String(s.id)));
      saveStore();
      broadcastUpdate('students', 'delete');
      return sendJson(res, { success: true, deleted: before - store.students.length });
    }

    if (method === 'GET' && route.startsWith('admin/class-attendance/') && segments.length >= 5) {
      if (!requireStaff(req, res)) return;
      const [, , year, section, branch] = segments;
      const rows = mysqlPool
        ? (await mysqlPool.query('SELECT * FROM attendance WHERE year = ? AND section = ? AND branch = ?', [year, section, branch]))[0]
        : store.attendance.filter((a) => String(a.year) === String(year) && String(a.section) === String(section) && String(a.branch) === String(branch));
      return sendJson(res, { success: true, records: rows.map(sanitize) });
    }

    if (method === 'GET' && route === 'attendance/all') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM attendance ORDER BY id DESC LIMIT 1000'))[0] : store.attendance;
      return sendJson(res, rows.map(sanitize));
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

    // Analytics Sub-Routes
    if (method === 'GET' && route.startsWith('analytics/')) {
      if (!requireAuth(req, res)) return;
      const counts = {};
      for (const t of ['students', 'faculty', 'courses', 'attendance', 'exams', 'materials', 'events', 'achievements']) {
        counts[t] = mysqlPool ? Number((await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``))[0][0].cnt || 0) : store[t].length;
      }
      const attRows = mysqlPool ? (await mysqlPool.query('SELECT * FROM attendance LIMIT 1000'))[0] : store.attendance;
      const present = attRows.filter((a) => a.status === 'Present').length;
      return sendJson(res, {
        success: true,
        counts,
        overallAttendance: attRows.length ? Math.round((present / attRows.length) * 1000) / 10 : 0,
        source: activeDriver,
        data: [],
      });
    }

    // Special Public & Sub-Routes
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

    if (method === 'GET' && segments[0] === 'achievements' && segments[1] === 'all' && segments[2] === 'list') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM achievements ORDER BY id DESC LIMIT 500'))[0] : store.achievements;
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && segments[0] === 'achievements' && segments[1] === 'student' && segments[2]) {
      if (!requireAuth(req, res)) return;
      const sid = segments[2];
      const rows = mysqlPool
        ? (await mysqlPool.query('SELECT * FROM achievements WHERE studentId = ? ORDER BY id DESC', [sid]))[0]
        : store.achievements.filter((a) => String(a.studentId || a.sid || '') === sid);
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'PUT' && segments[0] === 'achievements' && segments[1] && (segments[2] === 'approve' || segments[2] === 'reject')) {
      if (!requireStaff(req, res)) return;
      const id = segments[1];
      const status = segments[2] === 'approve' ? 'Approved' : 'Rejected';
      const { fields: body } = await readRequestData(req);
      if (mysqlPool) {
        await mysqlPool.query('UPDATE achievements SET status = ? WHERE id = ?', [status, id]);
      } else {
        const item = store.achievements.find((a) => String(a.id) === id || String(a._id) === id);
        if (!item) return sendError(res, 404, 'Achievement not found');
        item.status = status;
        if (body.reason) item.reason = body.reason;
        item.updatedAt = new Date().toISOString();
        saveStore();
      }
      broadcastUpdate('achievements', 'update', id);
      return sendJson(res, { success: true, status });
    }

    if (method === 'GET' && route === 'exams/all') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM exams ORDER BY id DESC LIMIT 500'))[0] : store.exams;
      return sendJson(res, rows.map(sanitize));
    }

    if (method === 'GET' && route === 'hostel/maintenance') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool
        ? (await mysqlPool.query("SELECT * FROM hostel WHERE status = 'maintenance' ORDER BY id DESC"))[0]
        : store.hostel.filter((h) => h.status === 'maintenance');
      return sendJson(res, rows.map(sanitize));
    }

    if (segments[0] === 'transport' && ['routes', 'vehicles', 'drivers'].includes(segments[1])) {
      const kind = segments[1];
      const id = segments[2] || null;
      if (method === 'GET') {
        if (!requireAuth(req, res)) return;
        const rows = mysqlPool
          ? (await mysqlPool.query('SELECT * FROM transport_meta WHERE kind = ? ORDER BY id DESC', [kind]))[0]
          : store.transport_meta.filter((x) => x.kind === kind);
        return sendJson(res, rows.map(sanitize));
      }
      if (method === 'POST') {
        if (!requireStaff(req, res)) return;
        const { fields: body } = await readRequestData(req);
        let row;
        if (mysqlPool) {
          const [ins] = await mysqlPool.query('INSERT INTO transport_meta (kind, title, status, data) VALUES (?, ?, ?, ?)',
            [kind, body.title || body.name || kind, body.status || 'active', JSON.stringify(body)]);
          row = { ...body, id: ins.insertId, _id: String(ins.insertId), kind };
        } else {
          row = insertRow('transport_meta', { ...body, kind });
        }
        broadcastUpdate('transport', 'create', row.id);
        return sendJson(res, sanitize(row), 201);
      }
      if (method === 'DELETE' && id) {
        if (!requireStaff(req, res)) return;
        if (mysqlPool) await mysqlPool.query('DELETE FROM transport_meta WHERE id = ? AND kind = ?', [id, kind]);
        else {
          store.transport_meta = store.transport_meta.filter((x) => !(x.kind === kind && (String(x.id) === id || String(x._id) === id)));
          saveStore();
        }
        broadcastUpdate('transport', 'delete', id);
        return sendJson(res, { success: true });
      }
    }

    if (method === 'GET' && route === 'teaching-assignments') {
      if (!requireAuth(req, res)) return;
      const rows = mysqlPool ? (await mysqlPool.query('SELECT * FROM faculty ORDER BY id DESC'))[0] : store.faculty;
      return sendJson(res, rows.map(sanitize));
    }

    // Faculty Sub-Routes
    if (segments[0] === 'faculty' && segments[1] === 'by-role' && segments[2]) {
      const role = ROLE_SLUG_MAP[segments[2]] || segments[2];
      const rows = mysqlPool
        ? (await mysqlPool.query('SELECT * FROM faculty WHERE role = ?', [role]))[0]
        : store.faculty.filter((f) => f.role === role);
      return sendJson(res, { success: true, managers: rows.map(sanitize) });
    }

    if (method === 'PATCH' && segments[0] === 'faculty' && segments[1] && segments[2] === 'role') {
      if (!requireAdmin(req, res)) return;
      const fid = segments[1];
      const { fields: body } = await readRequestData(req);
      if (mysqlPool) {
        await mysqlPool.query('UPDATE faculty SET role = ? WHERE facultyId = ? OR id = ?', [body.role || 'Faculty', fid, fid]);
      } else {
        const item = store.faculty.find((f) => f.facultyId === fid || String(f.id) === fid);
        if (!item) return sendError(res, 404, 'Faculty not found');
        Object.assign(item, body, { updatedAt: new Date().toISOString() });
        saveStore();
      }
      broadcastUpdate('faculty', 'update', fid);
      return sendJson(res, { success: true });
    }

    // Bulk Imports (Students, Faculty, Marks)
    if (method === 'POST' && (route === 'students/bulk' || route === 'faculty/bulk')) {
      if (!requireStaff(req, res)) return;
      const { fields: body } = await readRequestData(req);
      const isStudents = route === 'students/bulk';
      const tbl = isStudents ? 'students' : 'faculty';
      const list = Array.isArray(body[tbl]) ? body[tbl] : (Array.isArray(body) ? body : []);
      let count = 0;
      for (const raw of list) {
        const item = isStudents ? normalizeStudent(raw) : normalizeFaculty(raw);
        const key = isStudents ? item.sid : item.facultyId;
        if (!key) continue;
        if (!mysqlPool) {
          const idCol = isStudents ? 'sid' : 'facultyId';
          const existing = store[tbl].find((x) => x[idCol] === key);
          if (existing) {
            const { password, ...rest } = item;
            Object.assign(existing, rest, { updatedAt: new Date().toISOString() });
            if (password) existing.password = hashPassword(password);
          } else {
            insertRow(tbl, {
              ...item,
              password: hashPassword(item.password || (isStudents ? 'Student@123' : 'Faculty@123')),
              role: item.role || (isStudents ? 'student' : 'Faculty'),
            });
          }
          count++;
        }
      }
      if (!mysqlPool) saveStore();
      broadcastUpdate(tbl, 'bulk');
      return sendJson(res, { success: true, count }, 201);
    }

    if (method === 'POST' && route === 'marks/bulk-save') {
      if (!requireStaff(req, res)) return;
      const { fields: body } = await readRequestData(req);
      const records = Array.isArray(body.marks) ? body.marks : (Array.isArray(body.records) ? body.records : []);
      for (const m of records) {
        if (!mysqlPool) insertRow('marks', m);
      }
      broadcastUpdate('marks', 'bulk');
      return sendJson(res, { success: true, saved: records.length }, 201);
    }

    // Students & Faculty CRUD
    if (segments[0] === 'students' || segments[0] === 'faculty') {
      const tbl = segments[0];
      const sub = segments[1] || null;
      const idKey = tbl === 'students' ? 'sid' : 'facultyId';

      if (method === 'GET' && !sub) {
        if (!requireAuth(req, res)) return;
        let rows = mysqlPool ? (await mysqlPool.query(`SELECT * FROM \`${tbl}\` ORDER BY id DESC`))[0] : store[tbl];
        if (query.branch) rows = rows.filter((r) => String(r.branch || r.department || '').toLowerCase() === query.branch.toLowerCase());
        if (query.year) rows = rows.filter((r) => String(r.year || '') === String(query.year));
        if (query.section) rows = rows.filter((r) => String(r.section || '').toLowerCase() === query.section.toLowerCase());
        return sendJson(res, rows.map(sanitize));
      }
      if (method === 'GET' && sub && !segments[2]) {
        if (!requireAuth(req, res)) return;
        let row = await findByIdentifier(tbl, sub);
        if (!row && !mysqlPool) row = store[tbl].find((x) => String(x.id) === String(sub) || String(x._id) === String(sub));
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
      if (method === 'POST' && sub === 'profile-pic' && segments[2] === 'upload') {
        const user = requireAuth(req, res);
        if (!user) return;
        const { fields, files } = await readRequestData(req);
        const sid = String(fields.sid || user.id || '');
        if (!sid || files.length === 0) return sendError(res, 400, 'Student ID and image file required');
        const saved = saveUploadedFile(files[0].originalName, files[0].buffer, 'profiles');
        if (!saved) return sendError(res, 400, 'Unsupported file type');
        if (mysqlPool) {
          await mysqlPool.query('UPDATE students SET profilePic = ?, profileImage = ? WHERE sid = ?', [saved.url, saved.url, sid]);
        } else {
          const item = store.students.find((s) => s.sid === sid || String(s.id) === sid);
          if (item) { item.profilePic = saved.url; item.profileImage = saved.url; saveStore(); }
        }
        broadcastUpdate('students', 'update', sid);
        return sendJson(res, { success: true, url: saved.url, profilePic: saved.url, profileImage: saved.url });
      }
      if (method === 'POST' && !sub) {
        if (!requireStaff(req, res)) return;
        const { fields: raw } = await readRequestData(req);
        const body = tbl === 'students' ? normalizeStudent(raw) : normalizeFaculty(raw);
        if (!body[idKey]) return sendError(res, 400, `${idKey} is required`);
        const dup = await findByIdentifier(tbl, body[idKey]);
        if (dup) return sendError(res, 409, `${tbl === 'students' ? 'Student' : 'Faculty'} with ID "${body[idKey]}" already exists`);
        const hashed = hashPassword(body.password || (tbl === 'students' ? 'Student@123' : 'Faculty@123'));
        let created;
        if (mysqlPool) {
          if (tbl === 'students') {
            const [ins] = await mysqlPool.query(
              'INSERT INTO students (sid, studentName, email, password, branch, year, section, phone, gender, role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [body.sid, body.studentName || body.sid, body.email || `${body.sid}@vignan.ac.in`, hashed, body.branch || 'CSE', body.year || '1', body.section || 'A', body.phone || null, body.gender || null, 'student']
            );
            created = { ...body, id: ins.insertId, _id: String(ins.insertId), role: 'student' };
          } else {
            const [ins] = await mysqlPool.query(
              'INSERT INTO faculty (facultyId, facultyName, name, email, password, branch, department, designation, phone, role, assignments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [body.facultyId, body.facultyName || body.facultyId, body.facultyName || body.facultyId, body.email || null, hashed, body.branch || null, body.department || null, body.designation || null, body.phone || null, body.role || 'Faculty', JSON.stringify(body.assignments || [])]
            );
            created = { ...body, id: ins.insertId, _id: String(ins.insertId) };
          }
        } else {
          created = insertRow(tbl, { ...body, password: hashed, role: body.role || (tbl === 'students' ? 'student' : 'Faculty') });
        }
        broadcastUpdate(tbl, 'create', created.id, sanitize(created));
        return sendJson(res, sanitize(created), 201);
      }
      if ((method === 'PUT' || method === 'PATCH') && sub) {
        if (!requireAuth(req, res)) return;
        const { fields: raw } = await readRequestData(req);
        const body = tbl === 'students' ? normalizeStudent(raw) : normalizeFaculty(raw);
        const targetId = (sub === 'profile' || sub === 'admission-details') ? segments[2] : sub;
        let updated;
        if (!mysqlPool) {
          const item = store[tbl].find((x) => String(x.id) === String(targetId) || String(x._id) === String(targetId) || x[idKey] === String(targetId));
          if (!item) return sendError(res, 404, 'Record not found');
          const { password, id: _ignoreId, _id: _ignoreMongoId, ...rest } = body;
          Object.assign(item, rest, { updatedAt: new Date().toISOString() });
          if (password) item.password = hashPassword(password);
          saveStore();
          updated = item;
        } else {
          if (sub === 'admission-details') {
            await mysqlPool.query('UPDATE students SET admissionMode = ? WHERE sid = ?', [body.admissionType || 'V-SAT', targetId]);
          }
          updated = { ...body, [idKey]: targetId };
        }
        broadcastUpdate(tbl, 'update', targetId);
        return sendJson(res, sanitize(updated));
      }
      if (method === 'DELETE' && sub) {
        if (!requireAdmin(req, res)) return;
        if (mysqlPool) {
          await mysqlPool.query(`DELETE FROM \`${tbl}\` WHERE id = ? OR \`${idKey}\` = ?`, [sub, sub]);
        } else {
          const before = store[tbl].length;
          store[tbl] = store[tbl].filter((x) => String(x.id) !== String(sub) && String(x._id) !== String(sub) && x[idKey] !== String(sub));
          if (store[tbl].length === before) return sendError(res, 404, 'Record not found');
          saveStore();
        }
        broadcastUpdate(tbl, 'delete', sub);
        return sendJson(res, { success: true });
      }
    }

    // Fees upsert by student SID (PUT /api/fees/:sid)
    if (method === 'PUT' && segments[0] === 'fees' && segments[1]) {
      if (!requireStaff(req, res)) return;
      const key = segments[1];
      const { fields: body } = await readRequestData(req);
      let row;
      if (!mysqlPool) {
        const existing = store.fees.find((f) => String(f.id) === key || String(f._id) === key || String(f.studentId || f.sid || '') === key);
        if (existing) {
          Object.assign(existing, body, { updatedAt: new Date().toISOString() });
          saveStore();
          row = existing;
        } else {
          row = insertRow('fees', { ...body, studentId: body.studentId || key, sid: body.sid || key });
        }
      } else {
        row = { ...body, studentId: key };
      }
      broadcastUpdate('fees', 'update', row.id || key);
      return sendJson(res, sanitize(row));
    }

    // Chat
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
        const { fields: body } = await readRequestData(req);
        const msg = String(body.message || body.prompt || '').trim();
        if (!msg) return sendError(res, 400, 'Message is required');
        if (mysqlPool) await mysqlPool.query('INSERT INTO chat_history (userId, role, sender, message) VALUES (?, ?, ?, ?)', [user.id, user.role, 'user', msg]);
        else insertRow('chat_history', { userId: user.id, role: user.role, sender: 'user', message: msg });
        return sendJson(res, { success: true, reply: `Saved to fresh database (${activeDriver}).` });
      }
    }

    // Generic CRUD (handles JSON AND multipart/form-data uploads like materials!)
    const head = segments[0] || '';
    if (CRUD_RESOURCES[head]) {
      const tbl = CRUD_RESOURCES[head];
      const broadcastName = head === 'curriculum' ? 'courses' : head;
      const id = segments[1] || null;
      const matchItem = (x) =>
        String(x.id) === String(id) ||
        String(x._id) === String(id) ||
        (head === 'courses' && (String(x.code || '') === String(id) || String(x.courseCode || '') === String(id)));

      if (method === 'GET') {
        if (!PUBLIC_GET_RESOURCES.has(head) && !requireAuth(req, res)) return;
        if (mysqlPool) {
          if (id) {
            const [r] = await mysqlPool.query(`SELECT * FROM \`${tbl}\` WHERE id = ? LIMIT 1`, [id]);
            if (!r[0]) return sendError(res, 404, 'Record not found');
            return sendJson(res, sanitize(r[0]));
          }
          const [rows] = await mysqlPool.query(`SELECT * FROM \`${tbl}\` ORDER BY id DESC LIMIT 500`);
          return sendJson(res, rows.map(sanitize));
        }
        if (id) {
          const item = store[tbl].find(matchItem);
          if (!item) return sendError(res, 404, 'Record not found');
          return sendJson(res, sanitize(item));
        }
        return sendJson(res, store[tbl].map(sanitize));
      }

      if (method === 'POST') {
        if (!requireAuth(req, res)) return;
        const { fields, files } = await readRequestData(req);
        let payload = head === 'courses' || head === 'curriculum' ? normalizeCourse(fields) : { ...fields };
        if (files.length > 0) {
          const saved = saveUploadedFile(files[0].originalName, files[0].buffer, tbl);
          if (saved) {
            payload.url = saved.url;
            payload.fileUrl = saved.url;
            payload.fileName = saved.fileName;
          }
        }
        if (head === 'messages' && !payload.date) payload.date = new Date().toISOString();
        if (head === 'todos' && payload.completed === undefined) payload.completed = false;
        let row;
        if (!mysqlPool) {
          row = insertRow(tbl, payload);
        } else {
          row = { ...payload, id: '0' };
        }
        broadcastUpdate(broadcastName, 'create', row.id, sanitize(row));
        return sendJson(res, sanitize(row), 201);
      }

      if ((method === 'PUT' || method === 'PATCH') && id) {
        if (!requireAuth(req, res)) return;
        const { fields, files } = await readRequestData(req);
        let payload = head === 'courses' || head === 'curriculum' ? normalizeCourse(fields) : { ...fields };
        if (files.length > 0) {
          const saved = saveUploadedFile(files[0].originalName, files[0].buffer, tbl);
          if (saved) {
            payload.url = saved.url;
            payload.fileUrl = saved.url;
            payload.fileName = saved.fileName;
          }
        }
        if (!mysqlPool) {
          const item = store[tbl].find(matchItem);
          if (!item) return sendError(res, 404, 'Record not found');
          const { id: _i, _id: _mi, ...rest } = payload;
          Object.assign(item, rest, { updatedAt: new Date().toISOString() });
          saveStore();
          broadcastUpdate(broadcastName, 'update', item.id);
          return sendJson(res, sanitize(item));
        }
        broadcastUpdate(broadcastName, 'update', id);
        return sendJson(res, { success: true, ...payload });
      }

      if (method === 'DELETE' && id) {
        if (!requireStaff(req, res)) return;
        if (!mysqlPool) {
          const before = store[tbl].length;
          store[tbl] = store[tbl].filter((x) => !matchItem(x));
          if (store[tbl].length === before) return sendError(res, 404, 'Record not found');
          saveStore();
        } else {
          await mysqlPool.query(`DELETE FROM \`${tbl}\` WHERE id = ?`, [id]);
        }
        broadcastUpdate(broadcastName, 'delete', id);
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
    console.log(`✅ Vu UniVerse360 Fresh Server (zero MongoDB, real-time SSE) running on port ${PORT} [driver=${activeDriver}]`);
  });
});
