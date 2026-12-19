<?php
/**
 * Vu UniVerse360 - Fresh PHP + MySQL Backend API (Zero MongoDB)
 * Uses PDO MySQL, bcrypt password hashing, and HS256 JWT auth.
 */

declare(strict_types=1);

$config = require __DIR__ . '/config/config.php';
require __DIR__ . '/config/database.php';
require __DIR__ . '/helpers/jwt.php';
require __DIR__ . '/helpers/response.php';

applyCorsHeaders($config['cors']);

if (!$config['app']['debug']) {
    ini_set('display_errors', '0');
    error_reporting(E_ALL);
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$requestUri = $_SERVER['REQUEST_URI'] ?? '/';
$path = parse_url($requestUri, PHP_URL_PATH) ?: '/';
$path = '/' . trim($path, '/');

// Strip optional leading subdirectory prefix before /api
$apiPos = strpos($path, '/api');
if ($apiPos !== false) {
    $path = substr($path, $apiPos);
}
$route = $path === '/api' ? '' : (str_starts_with($path, '/api/') ? substr($path, 5) : ltrim($path, '/'));
$segments = $route === '' ? [] : explode('/', $route);

// Lightweight test route (no DB required)
if ($method === 'GET' && $route === 'test') {
    header('Content-Type: text/plain; charset=utf-8');
    echo 'backend works!';
    exit;
}

// SSE graceful stub (prevents frontend polling errors)
if ($method === 'GET' && in_array($route, ['sse', 'stream'], true)) {
    header('Content-Type: text/event-stream');
    header('Cache-Control: no-cache');
    echo "event: ping\ndata: {\"status\":\"ok\",\"driver\":\"php-mysql\"}\n\n";
    exit;
}

$pdo = Database::getConnection($config['db'], $config['seedAdmin']);

// ---------------------------------------------------------------------
// Auth Helpers
// ---------------------------------------------------------------------

function attemptAdminLogin(PDO $pdo, array $config, string $identifier, string $password): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM admins WHERE adminId = :id OR email = :email LIMIT 1');
    $stmt->execute([':id' => $identifier, ':email' => strtolower($identifier)]);
    $admin = $stmt->fetch();
    if (!$admin || !normalizePasswordMatch($password, (string) $admin['password'])) {
        return null;
    }

    $token = jwtSign(['id' => $admin['adminId'], 'role' => 'admin'], $config['jwt']['secret'], $config['jwt']['ttlSeconds']);
    $upd = $pdo->prepare('UPDATE admins SET adminToken = :token, tokenIssuedAt = :ts WHERE id = :id');
    $upd->execute([':token' => $token, ':ts' => gmdate('Y-m-d H:i:s'), ':id' => $admin['id']]);

    return [
        'success'   => true,
        'token'     => $token,
        'role'      => 'admin',
        'userType'  => 'admin',
        'adminData' => [
            'id'         => (string) $admin['id'],
            '_id'        => (string) $admin['id'],
            'adminId'    => $admin['adminId'],
            'name'       => $admin['name'] ?: 'Administrator',
            'email'      => $admin['email'],
            'role'       => $admin['role'] ?: 'admin',
            'profilePic' => $admin['profilePic'] ?: $admin['profileImage'],
        ],
    ];
}

function attemptFacultyLogin(PDO $pdo, array $config, string $identifier, string $password): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM faculty WHERE facultyId = :id OR LOWER(email) = :email LIMIT 1');
    $stmt->execute([':id' => $identifier, ':email' => strtolower($identifier)]);
    $faculty = $stmt->fetch();
    if (!$faculty || !normalizePasswordMatch($password, (string) $faculty['password'])) {
        return null;
    }

    $token = jwtSign(['id' => $faculty['facultyId'], 'role' => 'faculty'], $config['jwt']['secret'], $config['jwt']['ttlSeconds']);
    $assignments = isset($faculty['assignments']) && is_string($faculty['assignments'])
        ? json_decode($faculty['assignments'], true)
        : [];

    return [
        'success'     => true,
        'token'       => $token,
        'role'        => $faculty['role'] ?: 'faculty',
        'userType'    => 'faculty',
        'facultyData' => [
            'id'          => (string) $faculty['id'],
            '_id'         => (string) $faculty['id'],
            'facultyId'   => $faculty['facultyId'],
            'name'        => $faculty['facultyName'] ?: $faculty['name'],
            'facultyName' => $faculty['facultyName'],
            'email'       => $faculty['email'],
            'department'  => $faculty['branch'] ?: $faculty['department'],
            'designation' => $faculty['designation'],
            'role'        => $faculty['role'] ?: 'Faculty',
            'assignments' => is_array($assignments) ? $assignments : [],
            'profilePic'  => $faculty['profilePic'] ?: $faculty['image'],
        ],
    ];
}

function attemptStudentLogin(PDO $pdo, array $config, string $identifier, string $password): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM students WHERE sid = :sid OR LOWER(email) = :email LIMIT 1');
    $stmt->execute([':sid' => $identifier, ':email' => strtolower($identifier)]);
    $student = $stmt->fetch();
    if (!$student || !normalizePasswordMatch($password, (string) $student['password'])) {
        return null;
    }

    // Update login streak
    $stats = is_string($student['stats']) ? (json_decode($student['stats'], true) ?: []) : [];
    $streak = (int) ($stats['streak'] ?? 0);
    $lastLogin = $stats['lastLogin'] ?? null;
    $today = new DateTimeImmutable('today');
    if ($lastLogin) {
        try {
            $last = (new DateTimeImmutable($lastLogin))->setTime(0, 0);
            $diff = (int) $last->diff($today)->format('%r%a');
            $streak = $diff === 1 ? $streak + 1 : ($diff > 1 ? 1 : max(1, $streak));
        } catch (Exception) {
            $streak = 1;
        }
    } else {
        $streak = 1;
    }
    $stats['streak'] = $streak;
    $stats['lastLogin'] = gmdate('c');

    $upd = $pdo->prepare('UPDATE students SET stats = :stats WHERE id = :id');
    $upd->execute([':stats' => json_encode($stats), ':id' => $student['id']]);

    $token = jwtSign(['id' => $student['sid'], 'role' => 'student'], $config['jwt']['secret'], $config['jwt']['ttlSeconds']);

    return [
        'success'     => true,
        'token'       => $token,
        'role'        => 'student',
        'userType'    => 'student',
        'studentData' => [
            'id'           => (string) $student['id'],
            '_id'          => (string) $student['id'],
            'sid'          => $student['sid'],
            'studentName'  => $student['studentName'],
            'email'        => $student['email'],
            'branch'       => $student['branch'],
            'year'         => $student['year'],
            'section'      => $student['section'],
            'profileImage' => $student['profileImage'],
            'profilePic'   => $student['profilePic'] ?: $student['profileImage'] ?: $student['avatar'],
            'avatar'       => $student['avatar'],
            'phone'        => $student['phone'],
            'gender'       => $student['gender'],
            'bio'          => $student['bio'],
            'address'      => $student['address'],
            'stats'        => $stats,
            'role'         => 'student',
        ],
    ];
}

// ---------------------------------------------------------------------
// Generic Table CRUD Helper (Strict Allowlist)
// ---------------------------------------------------------------------

function handleGenericCrud(PDO $pdo, array $config, string $table, array $allowedCols, array $segments, string $method, bool $publicGet = false): void
{
    $id = $segments[1] ?? null;

    if ($method === 'GET') {
        if (!$publicGet) {
            requireAuth($config);
        }
        if ($id !== null) {
            $stmt = $pdo->prepare("SELECT * FROM `{$table}` WHERE id = :id LIMIT 1");
            $stmt->execute([':id' => $id]);
            $row = $stmt->fetch();
            if (!$row) {
                sendError(404, 'Record not found');
            }
            sendJson(withIdAliases($row, ['data']));
        }
        $stmt = $pdo->query("SELECT * FROM `{$table}` ORDER BY id DESC LIMIT 500");
        $rows = array_map(fn($r) => withIdAliases($r, ['data']), $stmt->fetchAll());
        sendJson($rows);
    }

    if ($method === 'POST') {
        requireStaff($config);
        $body = getJsonBody();
        $cols = [];
        $placeholders = [];
        $params = [];
        $extra = [];

        foreach ($body as $k => $v) {
            if (in_array($k, $allowedCols, true)) {
                $cols[] = "`{$k}`";
                $placeholders[] = ":{$k}";
                $params[":{$k}"] = is_array($v) ? json_encode($v) : $v;
            } else {
                $extra[$k] = $v;
            }
        }
        if (in_array('data', $allowedCols, true) && !array_key_exists(':data', $params) && !empty($extra)) {
            $cols[] = '`data`';
            $placeholders[] = ':data';
            $params[':data'] = json_encode($extra);
        }
        if (empty($cols)) {
            sendError(400, 'No valid fields supplied');
        }

        $sql = sprintf("INSERT INTO `%s` (%s) VALUES (%s)", $table, implode(', ', $cols), implode(', ', $placeholders));
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $newId = $pdo->lastInsertId();

        $fetch = $pdo->prepare("SELECT * FROM `{$table}` WHERE id = :id");
        $fetch->execute([':id' => $newId]);
        sendJson(withIdAliases($fetch->fetch() ?: ['id' => $newId], ['data']), 201);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $id !== null) {
        requireStaff($config);
        $body = getJsonBody();
        $sets = [];
        $params = [':id' => $id];
        foreach ($body as $k => $v) {
            if (in_array($k, $allowedCols, true)) {
                $sets[] = "`{$k}` = :{$k}";
                $params[":{$k}"] = is_array($v) ? json_encode($v) : $v;
            }
        }
        if (empty($sets)) {
            sendError(400, 'No valid fields supplied');
        }
        $sql = sprintf("UPDATE `%s` SET %s WHERE id = :id", $table, implode(', ', $sets));
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $fetch = $pdo->prepare("SELECT * FROM `{$table}` WHERE id = :id");
        $fetch->execute([':id' => $id]);
        $row = $fetch->fetch();
        if (!$row) {
            sendError(404, 'Record not found');
        }
        sendJson(withIdAliases($row, ['data']));
    }

    if ($method === 'DELETE' && $id !== null) {
        requireStaff($config);
        $stmt = $pdo->prepare("DELETE FROM `{$table}` WHERE id = :id");
        $stmt->execute([':id' => $id]);
        sendJson(['success' => true, 'deleted' => $stmt->rowCount() > 0]);
    }

    sendError(404, 'Route not found');
}

// ---------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------

try {
    // System Health
    if ($method === 'GET' && $route === 'system/health') {
        $pdo->query('SELECT 1');
        sendJson([
            'status'    => 'up',
            'timestamp' => gmdate('c'),
            'database'  => 'connected',
            'driver'    => $config['db']['driver'] . '-pdo',
            'version'   => '2.0.0-php',
        ]);
    }

    // Auth Routes
    if ($method === 'POST' && $route === 'admin/login') {
        $body = getJsonBody();
        $id = trim((string) ($body['adminId'] ?? $body['identifier'] ?? ''));
        $pw = (string) ($body['password'] ?? '');
        if ($id === '' || $pw === '') {
            sendError(400, 'Admin ID and password are required');
        }
        $res = attemptAdminLogin($pdo, $config, $id, $pw);
        if (!$res) {
            sendError(401, 'Invalid Admin ID or password');
        }
        sendJson($res);
    }

    if ($method === 'POST' && $route === 'faculty/login') {
        $body = getJsonBody();
        $id = trim((string) ($body['facultyId'] ?? $body['email'] ?? $body['identifier'] ?? ''));
        $pw = (string) ($body['password'] ?? '');
        if ($id === '' || $pw === '') {
            sendError(400, 'Faculty ID and password are required');
        }
        $res = attemptFacultyLogin($pdo, $config, $id, $pw);
        if (!$res) {
            sendError(401, 'Invalid Faculty ID or password');
        }
        sendJson($res);
    }

    if ($method === 'POST' && $route === 'students/login') {
        $body = getJsonBody();
        $id = trim((string) ($body['sid'] ?? $body['email'] ?? $body['identifier'] ?? ''));
        $pw = (string) ($body['password'] ?? '');
        if ($id === '' || $pw === '') {
            sendError(400, 'Student ID and password are required');
        }
        $res = attemptStudentLogin($pdo, $config, $id, $pw);
        if (!$res) {
            sendError(401, 'Invalid Student ID or password');
        }
        sendJson($res);
    }

    if ($method === 'POST' && $route === 'login') {
        $body = getJsonBody();
        $id = trim((string) ($body['identifier'] ?? $body['email'] ?? $body['adminId'] ?? $body['facultyId'] ?? $body['sid'] ?? ''));
        $pw = (string) ($body['password'] ?? '');
        if ($id === '' || $pw === '') {
            sendError(400, 'Identifier and password are required');
        }
        $res = attemptAdminLogin($pdo, $config, $id, $pw)
            ?? attemptFacultyLogin($pdo, $config, $id, $pw)
            ?? attemptStudentLogin($pdo, $config, $id, $pw);
        if (!$res) {
            sendError(401, 'Invalid credentials: User not found in any role (Admin, Faculty, or Student)');
        }
        sendJson($res);
    }

    if ($method === 'POST' && $route === 'students/register') {
        $body = getJsonBody();
        foreach (['studentName', 'sid', 'email', 'password', 'year', 'section', 'branch'] as $field) {
            if (empty(trim((string) ($body[$field] ?? '')))) {
                sendError(400, "Missing required field: {$field}");
            }
        }
        $email = strtolower(trim((string) $body['email']));
        $sid = trim((string) $body['sid']);

        $chk = $pdo->prepare('SELECT id FROM students WHERE sid = :sid OR LOWER(email) = :email LIMIT 1');
        $chk->execute([':sid' => $sid, ':email' => $email]);
        if ($chk->fetch()) {
            sendError(409, 'A student with this Student ID or email already exists');
        }

        $stats = [
            'streak' => 1,
            'lastLogin' => gmdate('c'),
            'aiUsageCount' => 0,
            'tasksCompleted' => 0,
        ];
        $hash = password_hash((string) $body['password'], PASSWORD_BCRYPT);
        $stmt = $pdo->prepare(
            'INSERT INTO students (studentName, sid, email, password, year, section, branch, avatar, stats, role)
             VALUES (:name, :sid, :email, :pw, :year, :section, :branch, :avatar, :stats, :role)'
        );
        $stmt->execute([
            ':name'    => trim((string) $body['studentName']),
            ':sid'     => $sid,
            ':email'   => $email,
            ':pw'      => $hash,
            ':year'    => trim((string) $body['year']),
            ':section' => trim((string) $body['section']),
            ':branch'  => trim((string) $body['branch']),
            ':avatar'  => trim((string) ($body['avatar'] ?? 'Midnight')),
            ':stats'   => json_encode($stats),
            ':role'    => 'student',
        ]);
        $newId = (string) $pdo->lastInsertId();
        $token = jwtSign(['id' => $sid, 'role' => 'student'], $config['jwt']['secret'], $config['jwt']['ttlSeconds']);

        sendJson([
            'success'     => true,
            'token'       => $token,
            'studentData' => [
                'id'          => $newId,
                '_id'         => $newId,
                'sid'         => $sid,
                'studentName' => trim((string) $body['studentName']),
                'email'       => $email,
                'branch'      => trim((string) $body['branch']),
                'year'        => trim((string) $body['year']),
                'section'     => trim((string) $body['section']),
                'avatar'      => trim((string) ($body['avatar'] ?? 'Midnight')),
                'role'        => 'student',
            ],
        ], 201);
    }

    // Password Reset Flow
    if ($method === 'POST' && $route === 'forgot-password') {
        $body = getJsonBody();
        $identifier = trim((string) ($body['identifier'] ?? ''));
        $role = strtolower(trim((string) ($body['role'] ?? 'student')));
        if ($identifier === '') {
            sendError(400, 'Identifier is required');
        }

        $email = '';
        $userId = '';
        if (str_contains($role, 'admin')) {
            $s = $pdo->prepare('SELECT adminId, email FROM admins WHERE adminId = :id OR LOWER(email) = :email LIMIT 1');
            $s->execute([':id' => $identifier, ':email' => strtolower($identifier)]);
            if ($u = $s->fetch()) {
                $userId = $u['adminId'];
                $email = $u['email'] ?: '';
            }
        } elseif (str_contains($role, 'faculty')) {
            $s = $pdo->prepare('SELECT facultyId, email FROM faculty WHERE facultyId = :id OR LOWER(email) = :email LIMIT 1');
            $s->execute([':id' => $identifier, ':email' => strtolower($identifier)]);
            if ($u = $s->fetch()) {
                $userId = $u['facultyId'];
                $email = $u['email'] ?: '';
            }
        } else {
            $s = $pdo->prepare('SELECT sid, email FROM students WHERE sid = :id OR LOWER(email) = :email LIMIT 1');
            $s->execute([':id' => $identifier, ':email' => strtolower($identifier)]);
            if ($u = $s->fetch()) {
                $userId = $u['sid'];
                $email = $u['email'] ?: '';
            }
        }

        if ($userId === '' || $email === '') {
            sendError(400, 'User not found or email not registered');
        }

        $otp = (string) random_int(100000, 999999);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 600);
        $ins = $pdo->prepare(
            'INSERT INTO password_resets (email, userId, role, otp, expiresAt) VALUES (:email, :uid, :role, :otp, :exp)'
        );
        $ins->execute([
            ':email' => strtolower($email),
            ':uid'   => $userId,
            ':role'  => $role,
            ':otp'   => $otp,
            ':exp'   => $expiresAt,
        ]);

        // Also store in virtual inbox
        $mail = $pdo->prepare(
            'INSERT INTO messages (sender, senderRole, target, type, subject, message, expiresAt)
             VALUES (:sender, :srole, :target, :type, :subject, :msg, :exp)'
        );
        $mail->execute([
            ':sender'  => 'VU Security',
            ':srole'   => 'security',
            ':target'  => strtolower($email),
            ':type'    => 'otp',
            ':subject' => 'Password Reset Code - Vu UniVerse360',
            ':msg'     => "<p>Your password reset code is <strong>{$otp}</strong>. It expires in 10 minutes.</p>",
            ':exp'     => $expiresAt,
        ]);

        sendJson([
            'success' => true,
            'message' => 'Verification code generated and saved to your registered inbox.',
            'email'   => $email,
        ]);
    }

    if ($method === 'POST' && $route === 'reset-password') {
        $body = getJsonBody();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $otp = trim((string) ($body['otp'] ?? ''));
        $newPassword = (string) ($body['newPassword'] ?? '');

        if ($email === '' || $otp === '' || strlen($newPassword) < 6) {
            sendError(400, 'Valid email, OTP, and password (min 6 chars) are required');
        }

        $s = $pdo->prepare(
            'SELECT * FROM password_resets WHERE email = :email AND otp = :otp AND used = 0 AND expiresAt >= :now ORDER BY id DESC LIMIT 1'
        );
        $s->execute([':email' => $email, ':otp' => $otp, ':now' => gmdate('Y-m-d H:i:s')]);
        $reset = $s->fetch();
        if (!$reset) {
            sendError(400, 'Invalid or expired OTP');
        }

        $hash = password_hash($newPassword, PASSWORD_BCRYPT);
        $role = strtolower($reset['role']);
        if (str_contains($role, 'admin')) {
            $u = $pdo->prepare('UPDATE admins SET password = :pw WHERE adminId = :uid');
        } elseif (str_contains($role, 'faculty')) {
            $u = $pdo->prepare('UPDATE faculty SET password = :pw WHERE facultyId = :uid');
        } else {
            $u = $pdo->prepare('UPDATE students SET password = :pw WHERE sid = :uid');
        }
        $u->execute([':pw' => $hash, ':uid' => $reset['userId']]);

        $pdo->prepare('UPDATE password_resets SET used = 1 WHERE id = :id')->execute([':id' => $reset['id']]);
        sendJson(['success' => true, 'message' => 'Password updated successfully in MySQL']);
    }

    // Admin Dashboard Status
    if ($method === 'GET' && $route === 'admin/dashboard-status') {
        requireStaff($config);
        $counts = [];
        foreach (['students', 'faculty', 'courses', 'enrollments', 'attendance', 'exams', 'materials'] as $tbl) {
            $counts[$tbl] = (int) $pdo->query("SELECT COUNT(*) FROM `{$tbl}`")->fetchColumn();
        }
        $recentStudents = $pdo->query('SELECT id, sid, studentName, branch, year, section FROM students ORDER BY id DESC LIMIT 10')->fetchAll();
        $recentFaculty = $pdo->query('SELECT id, facultyId, facultyName, department, role FROM faculty ORDER BY id DESC LIMIT 10')->fetchAll();

        sendJson([
            'status'   => 'connected',
            'database' => $config['db']['driver'],
            'counts'   => $counts,
            'samples'  => [
                'students' => array_map(fn($r) => withIdAliases($r), $recentStudents),
                'faculty'  => array_map(fn($r) => withIdAliases($r), $recentFaculty),
            ],
        ]);
    }

    if ($method === 'POST' && in_array($route, ['admin/sync-database', 'admin/sync-relationships'], true)) {
        requireAdmin($config);
        sendJson(['success' => true, 'message' => 'MySQL relationships are active and consistent.', 'created' => 0]);
    }

    if ($method === 'GET' && $route === 'admin/enrollments-report') {
        requireStaff($config);
        $rows = $pdo->query('SELECT * FROM enrollments ORDER BY id DESC LIMIT 500')->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r), $rows));
    }

    if ($method === 'GET' && str_starts_with($route, 'admin/class-roster/') && count($segments) >= 5) {
        requireStaff($config);
        [, , $year, $section, $branch] = $segments;
        $s = $pdo->prepare('SELECT * FROM students WHERE year = :y AND section = :s AND branch = :b ORDER BY sid ASC');
        $s->execute([':y' => $year, ':s' => $section, ':b' => $branch]);
        $students = array_map(fn($r) => withIdAliases($r, ['stats', 'roadmapProgress']), $s->fetchAll());
        sendJson(['classInfo' => ['year' => $year, 'section' => $section, 'branch' => $branch], 'totalStudents' => count($students), 'students' => $students, 'source' => 'mysql']);
    }

    if ($method === 'GET' && $route === 'admin/marks/overview') {
        requireStaff($config);
        $rows = $pdo->query('SELECT * FROM marks ORDER BY id DESC LIMIT 500')->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r), $rows));
    }

    if ($method === 'GET' && $route === 'admin/student-distribution') {
        requireStaff($config);
        $rows = $pdo->query('SELECT * FROM students ORDER BY year ASC, section ASC, branch ASC, sid ASC')->fetchAll();
        $grouped = [];
        foreach ($rows as $row) {
            $s = withIdAliases($row, ['stats', 'roadmapProgress']);
            $y = (string) ($s['year'] ?? '0');
            $sec = (string) ($s['section'] ?? 'A');
            $br = (string) ($s['branch'] ?? 'GEN');
            $grouped[$y][$sec][$br][] = $s;
        }
        $distribution = [];
        foreach ($grouped as $y => $sections) {
            $secList = [];
            $yearTotal = 0;
            foreach ($sections as $sec => $branches) {
                $brList = [];
                $secTotal = 0;
                foreach ($branches as $br => $students) {
                    $cnt = count($students);
                    $secTotal += $cnt;
                    $brList[] = ['branch' => $br, 'count' => $cnt, 'students' => $students];
                }
                $yearTotal += $secTotal;
                $secList[] = ['section' => $sec, 'count' => $secTotal, 'branches' => $brList];
            }
            $distribution[] = ['_id' => $y, 'total' => $yearTotal, 'sections' => $secList];
        }
        sendJson(['success' => true, 'distribution' => $distribution, 'totalStudents' => count($rows)]);
    }

    if ($method === 'POST' && $route === 'admin/bulk-delete-students') {
        requireAdmin($config);
        $body = getJsonBody();
        $ids = is_array($body['studentIds'] ?? null) ? $body['studentIds'] : [];
        if (empty($ids)) {
            sendError(400, 'studentIds array is required');
        }
        $deleted = 0;
        $del = $pdo->prepare('DELETE FROM students WHERE sid = :sid OR id = :id');
        foreach ($ids as $sid) {
            $del->execute([':sid' => (string) $sid, ':id' => (string) $sid]);
            $deleted += $del->rowCount();
        }
        sendJson(['success' => true, 'deleted' => $deleted]);
    }

    if ($method === 'GET' && str_starts_with($route, 'reports/')) {
        requireStaff($config);
        $type = $segments[1] ?? 'summary';
        if ($type === 'summary') {
            $totalStudents = (int) $pdo->query('SELECT COUNT(*) FROM students')->fetchColumn();
            $att = $pdo->query("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present FROM attendance")->fetch() ?: ['total' => 0, 'present' => 0];
            $t = (int) $att['total'];
            $p = (int) $att['present'];
            sendJson([
                'success'           => true,
                'totalStudents'     => $totalStudents,
                'totalClasses'      => $t,
                'totalPresent'      => $p,
                'attendanceRate'    => $t > 0 ? round(($p / $t) * 100, 1) : 0,
                'driver'            => $config['db']['driver'],
            ]);
        }
        if ($type === 'excel') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="attendance-report.csv"');
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Date', 'Student ID', 'Student Name', 'Subject', 'Branch', 'Year', 'Section', 'Status']);
            $rows = $pdo->query('SELECT date, studentId, studentName, subject, branch, year, section, status FROM attendance ORDER BY date DESC LIMIT 1000')->fetchAll();
            foreach ($rows as $r) {
                fputcsv($out, array_values($r));
            }
            fclose($out);
            exit;
        }
        sendError(501, 'PDF export requires a PDF library; use CSV/Excel export instead.');
    }

    // Students Resource
    if (($segments[0] ?? '') === 'students') {
        $sub = $segments[1] ?? null;
        if ($method === 'POST' && $sub === 'bulk') {
            requireStaff($config);
            $body = getJsonBody();
            $list = is_array($body['students'] ?? null) ? $body['students'] : (array_is_list($body) ? $body : []);
            $inserted = 0;
            $find = $pdo->prepare('SELECT id FROM students WHERE sid = :sid OR LOWER(email) = :email LIMIT 1');
            $upd = $pdo->prepare('UPDATE students SET studentName = :name, branch = :branch, year = :year, section = :section WHERE id = :id');
            $ins = $pdo->prepare(
                'INSERT INTO students (sid, studentName, email, password, branch, year, section, phone, gender, avatar, role)
                 VALUES (:sid, :name, :email, :pw, :branch, :year, :section, :phone, :gender, :avatar, :role)'
            );
            foreach ($list as $item) {
                $sid = trim((string) ($item['sid'] ?? ''));
                $email = strtolower(trim((string) ($item['email'] ?? '')));
                if ($sid === '' || $email === '') {
                    continue;
                }
                $find->execute([':sid' => $sid, ':email' => $email]);
                $existing = $find->fetch();
                if ($existing) {
                    $upd->execute([
                        ':name'    => trim((string) ($item['studentName'] ?? $item['name'] ?? $sid)),
                        ':branch'  => trim((string) ($item['branch'] ?? 'CSE')),
                        ':year'    => trim((string) ($item['year'] ?? '1')),
                        ':section' => trim((string) ($item['section'] ?? 'A')),
                        ':id'      => $existing['id'],
                    ]);
                } else {
                    $ins->execute([
                        ':sid'     => $sid,
                        ':name'    => trim((string) ($item['studentName'] ?? $item['name'] ?? $sid)),
                        ':email'   => $email,
                        ':pw'      => password_hash((string) ($item['password'] ?? 'Student@123'), PASSWORD_BCRYPT),
                        ':branch'  => trim((string) ($item['branch'] ?? 'CSE')),
                        ':year'    => trim((string) ($item['year'] ?? '1')),
                        ':section' => trim((string) ($item['section'] ?? 'A')),
                        ':phone'   => $item['phone'] ?? null,
                        ':gender'  => $item['gender'] ?? null,
                        ':avatar'  => $item['avatar'] ?? 'Midnight',
                        ':role'    => 'student',
                    ]);
                }
                $inserted++;
            }
            sendJson(['success' => true, 'count' => $inserted], 201);
        }
        if ($method === 'POST' && $sub === 'profile-pic' && ($segments[2] ?? '') === 'upload') {
            $user = requireAuth($config);
            $sid = trim((string) ($_POST['sid'] ?? $user['id'] ?? ''));
            if ($sid === '' || (!isset($_FILES['file']) && !isset($_FILES['profilePic']) && !isset($_FILES['image']))) {
                sendError(400, 'Student ID and image file are required');
            }
            $file = $_FILES['file'] ?? $_FILES['profilePic'] ?? $_FILES['image'];
            if ($file['error'] !== UPLOAD_ERR_OK || $file['size'] > $config['upload']['maxBytes']) {
                sendError(400, 'Invalid or oversized image file');
            }
            $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
            if (!in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true)) {
                sendError(400, 'Only image files are allowed');
            }
            $dir = rtrim($config['upload']['dir'], '/\\') . DIRECTORY_SEPARATOR . 'profiles';
            if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
                sendError(500, 'Failed to create upload directory');
            }
            $safeName = bin2hex(random_bytes(16)) . '.' . $ext;
            if (!move_uploaded_file($file['tmp_name'], $dir . DIRECTORY_SEPARATOR . $safeName)) {
                sendError(500, 'Failed to save profile image');
            }
            $url = "/uploads/profiles/{$safeName}";
            $pdo->prepare('UPDATE students SET profilePic = :url, profileImage = :url2 WHERE sid = :sid')
                ->execute([':url' => $url, ':url2' => $url, ':sid' => $sid]);
            sendJson(['success' => true, 'url' => $url, 'profilePic' => $url, 'profileImage' => $url]);
        }
        if (($method === 'POST' || $method === 'PUT') && $sub === 'update-roadmap') {
            $user = requireAuth($config);
            $body = getJsonBody();
            $sid = trim((string) ($body['sid'] ?? $user['id'] ?? ''));
            $progress = $body['roadmapProgress'] ?? $body['progress'] ?? $body;
            $pdo->prepare('UPDATE students SET roadmapProgress = :rp WHERE sid = :sid')
                ->execute([':rp' => json_encode($progress), ':sid' => $sid]);
            sendJson(['success' => true, 'roadmapProgress' => $progress]);
        }
        if ($method === 'GET' && $sub === null) {
            requireStaff($config);
            $rows = $pdo->query('SELECT * FROM students ORDER BY id DESC')->fetchAll();
            sendJson(array_map(fn($r) => withIdAliases($r, ['stats', 'roadmapProgress']), $rows));
        }
        if ($method === 'GET' && $sub !== null && ($segments[2] ?? '') === '') {
            requireAuth($config);
            $s = $pdo->prepare('SELECT * FROM students WHERE id = :id OR sid = :sid LIMIT 1');
            $s->execute([':id' => $sub, ':sid' => $sub]);
            $row = $s->fetch();
            if (!$row) {
                sendError(404, 'Student not found');
            }
            sendJson(withIdAliases($row, ['stats', 'roadmapProgress']));
        }
        if ($method === 'GET' && $sub !== null && ($segments[2] ?? '') === 'overview') {
            $s = $pdo->prepare('SELECT * FROM students WHERE sid = :sid OR id = :id LIMIT 1');
            $s->execute([':sid' => $sub, ':id' => $sub]);
            $student = $s->fetch();
            if (!$student) {
                sendError(404, 'Student not found');
            }
            $att = $pdo->prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present FROM attendance WHERE studentId = :sid");
            $att->execute([':sid' => $student['sid']]);
            $a = $att->fetch() ?: ['total' => 0, 'present' => 0];
            $total = (int) $a['total'];
            $present = (int) $a['present'];
            sendJson([
                'student' => withIdAliases($student, ['stats']),
                'attendance' => [
                    'totalClasses' => $total,
                    'totalPresent' => $present,
                    'percentage'   => $total > 0 ? round(($present / $total) * 100, 1) : 0,
                ],
            ]);
        }
        if ($method === 'GET' && $sub !== null && ($segments[2] ?? '') === 'courses') {
            $s = $pdo->prepare('SELECT branch, year, section FROM students WHERE sid = :sid OR id = :id LIMIT 1');
            $s->execute([':sid' => $sub, ':id' => $sub]);
            $st = $s->fetch();
            if (!$st) {
                sendJson([]);
            }
            $c = $pdo->prepare('SELECT * FROM courses WHERE branch = :b AND year = :y');
            $c->execute([':b' => $st['branch'], ':y' => $st['year']]);
            sendJson(array_map(fn($r) => withIdAliases($r, ['modules', 'students']), $c->fetchAll()));
        }
        if ($method === 'GET' && $sub !== null && ($segments[2] ?? '') === 'class-attendance') {
            $s = $pdo->prepare('SELECT * FROM attendance WHERE studentId = :sid ORDER BY date DESC');
            $s->execute([':sid' => $sub]);
            sendJson(array_map(fn($r) => withIdAliases($r), $s->fetchAll()));
        }
        if ($method === 'POST' && $sub === null) {
            requireStaff($config);
            $body = getJsonBody();
            $pw = password_hash((string) ($body['password'] ?? 'Student@123'), PASSWORD_BCRYPT);
            $s = $pdo->prepare(
                'INSERT INTO students (sid, studentName, email, password, branch, year, section, phone, gender, bio, address, avatar, role)
                 VALUES (:sid, :name, :email, :pw, :branch, :year, :section, :phone, :gender, :bio, :address, :avatar, :role)'
            );
            $s->execute([
                ':sid'     => trim((string) ($body['sid'] ?? '')),
                ':name'    => trim((string) ($body['studentName'] ?? $body['name'] ?? '')),
                ':email'   => strtolower(trim((string) ($body['email'] ?? ''))),
                ':pw'      => $pw,
                ':branch'  => trim((string) ($body['branch'] ?? 'CSE')),
                ':year'    => trim((string) ($body['year'] ?? '1')),
                ':section' => trim((string) ($body['section'] ?? 'A')),
                ':phone'   => $body['phone'] ?? null,
                ':gender'  => $body['gender'] ?? null,
                ':bio'     => $body['bio'] ?? null,
                ':address' => $body['address'] ?? null,
                ':avatar'  => $body['avatar'] ?? 'Midnight',
                ':role'    => 'student',
            ]);
            $id = $pdo->lastInsertId();
            $r = $pdo->prepare('SELECT * FROM students WHERE id = :id');
            $r->execute([':id' => $id]);
            sendJson(withIdAliases($r->fetch() ?: ['id' => $id], ['stats']), 201);
        }
        if ($method === 'PUT' && $sub === 'admission-details' && isset($segments[2])) {
            $user = requireAuth($config);
            $sid = $segments[2];
            if (strtolower((string) $user['role']) === 'student' && $user['id'] !== $sid) {
                sendError(403, 'Cannot update another student admission details');
            }
            $body = getJsonBody();
            $mode = trim((string) ($body['admissionType'] ?? $body['admissionMode'] ?? ''));
            $stmt = $pdo->prepare('UPDATE students SET admissionMode = :mode WHERE sid = :sid');
            $stmt->execute([':mode' => $mode !== '' ? $mode : 'V-SAT', ':sid' => $sid]);
            sendJson(['success' => true, 'message' => 'Admission details updated successfully']);
        }
        if ($method === 'PUT' && $sub === 'profile' && isset($segments[2])) {
            $user = requireAuth($config);
            $sid = $segments[2];
            if (strtolower((string) $user['role']) === 'student' && $user['id'] !== $sid) {
                sendError(403, 'Cannot update another student profile');
            }
            $body = getJsonBody();
            $allowed = ['studentName', 'phone', 'gender', 'bio', 'address', 'profileImage', 'profilePic', 'avatar'];
            $sets = [];
            $params = [':sid' => $sid];
            foreach ($allowed as $col) {
                if (array_key_exists($col, $body)) {
                    $sets[] = "`{$col}` = :{$col}";
                    $params[":{$col}"] = $body[$col];
                }
            }
            if (!empty($sets)) {
                $pdo->prepare('UPDATE students SET ' . implode(', ', $sets) . ' WHERE sid = :sid')->execute($params);
            }
            $r = $pdo->prepare('SELECT * FROM students WHERE sid = :sid LIMIT 1');
            $r->execute([':sid' => $sid]);
            $row = $r->fetch();
            if (!$row) {
                sendError(404, 'Student not found');
            }
            sendJson(['success' => true, 'student' => withIdAliases($row, ['stats'])]);
        }
        if ($method === 'PUT' && $sub === 'change-password' && isset($segments[2])) {
            $sid = $segments[2];
            $body = getJsonBody();
            $oldPw = (string) ($body['currentPassword'] ?? $body['oldPassword'] ?? '');
            $newPw = (string) ($body['newPassword'] ?? '');
            if (strlen($newPw) < 6) {
                sendError(400, 'New password must be at least 6 characters');
            }
            $r = $pdo->prepare('SELECT * FROM students WHERE sid = :sid LIMIT 1');
            $r->execute([':sid' => $sid]);
            $student = $r->fetch();
            if (!$student || !normalizePasswordMatch($oldPw, (string) $student['password'])) {
                sendError(401, 'Current password is incorrect');
            }
            $pdo->prepare('UPDATE students SET password = :pw WHERE id = :id')
                ->execute([':pw' => password_hash($newPw, PASSWORD_BCRYPT), ':id' => $student['id']]);
            sendJson(['success' => true, 'message' => 'Password updated successfully']);
        }
        if (($method === 'PUT' || $method === 'PATCH') && $sub !== null) {
            requireStaff($config);
            $body = getJsonBody();
            $allowed = ['studentName', 'email', 'branch', 'year', 'section', 'phone', 'gender', 'bio', 'address', 'profileImage', 'profilePic', 'avatar'];
            $sets = [];
            $params = [':id' => $sub, ':sid' => $sub];
            foreach ($allowed as $col) {
                if (array_key_exists($col, $body)) {
                    $sets[] = "`{$col}` = :{$col}";
                    $params[":{$col}"] = $body[$col];
                }
            }
            if (!empty($body['password'])) {
                $sets[] = '`password` = :password';
                $params[':password'] = password_hash((string) $body['password'], PASSWORD_BCRYPT);
            }
            if (empty($sets)) {
                sendError(400, 'No valid fields supplied');
            }
            $pdo->prepare('UPDATE students SET ' . implode(', ', $sets) . ' WHERE id = :id OR sid = :sid')->execute($params);
            $r = $pdo->prepare('SELECT * FROM students WHERE id = :id OR sid = :sid LIMIT 1');
            $r->execute([':id' => $sub, ':sid' => $sub]);
            $row = $r->fetch();
            if (!$row) {
                sendError(404, 'Student not found');
            }
            sendJson(withIdAliases($row, ['stats']));
        }
        if ($method === 'DELETE' && $sub !== null) {
            requireAdmin($config);
            $stmt = $pdo->prepare('DELETE FROM students WHERE id = :id OR sid = :sid');
            $stmt->execute([':id' => $sub, ':sid' => $sub]);
            sendJson(['success' => true, 'deleted' => $stmt->rowCount() > 0]);
        }
    }

    // Faculty Resource
    if (($segments[0] ?? '') === 'faculty') {
        $sub = $segments[1] ?? null;
        if ($method === 'GET' && $sub === 'by-role' && isset($segments[2])) {
            $roleMap = [
                'achievement-managers' => 'Achievement Manager',
                'attendance-managers'  => 'Attendance Manager',
                'schedule-managers'    => 'Schedule Manager',
                'admissions-managers'  => 'Admissions Manager',
                'events-managers'      => 'Events Manager',
                'finance-managers'     => 'Finance Manager',
                'hostel-managers'      => 'Hostel Manager',
                'library-managers'     => 'Library Manager',
                'transport-managers'   => 'Transport Manager',
                'placement-managers'   => 'Placement Manager',
                'research-managers'    => 'Research Manager',
            ];
            $role = $roleMap[$segments[2]] ?? $segments[2];
            $s = $pdo->prepare('SELECT * FROM faculty WHERE role = :role');
            $s->execute([':role' => $role]);
            $rows = array_map(fn($r) => withIdAliases($r, ['assignments']), $s->fetchAll());
            sendJson(['success' => true, 'managers' => $rows]);
        }
        if ($method === 'POST' && $sub === 'bulk') {
            requireAdmin($config);
            $body = getJsonBody();
            $list = is_array($body['faculty'] ?? null) ? $body['faculty'] : (array_is_list($body) ? $body : []);
            $inserted = 0;
            $find = $pdo->prepare('SELECT id FROM faculty WHERE facultyId = :fid LIMIT 1');
            $upd = $pdo->prepare('UPDATE faculty SET facultyName = :fname, name = :name, department = :dept, role = :role WHERE id = :id');
            $ins = $pdo->prepare(
                'INSERT INTO faculty (facultyId, facultyName, name, email, password, branch, department, designation, phone, role, assignments)
                 VALUES (:fid, :fname, :name, :email, :pw, :branch, :dept, :desig, :phone, :role, :assignments)'
            );
            foreach ($list as $item) {
                $fid = trim((string) ($item['facultyId'] ?? ''));
                if ($fid === '') {
                    continue;
                }
                $name = trim((string) ($item['facultyName'] ?? $item['name'] ?? $fid));
                $find->execute([':fid' => $fid]);
                $existing = $find->fetch();
                if ($existing) {
                    $upd->execute([
                        ':fname' => $name,
                        ':name'  => $name,
                        ':dept'  => $item['department'] ?? $item['branch'] ?? null,
                        ':role'  => $item['role'] ?? 'Faculty',
                        ':id'    => $existing['id'],
                    ]);
                } else {
                    $ins->execute([
                        ':fid'         => $fid,
                        ':fname'       => $name,
                        ':name'        => $name,
                        ':email'       => !empty($item['email']) ? strtolower(trim((string) $item['email'])) : null,
                        ':pw'          => password_hash((string) ($item['password'] ?? 'Faculty@123'), PASSWORD_BCRYPT),
                        ':branch'      => $item['branch'] ?? $item['department'] ?? null,
                        ':dept'        => $item['department'] ?? $item['branch'] ?? null,
                        ':desig'       => $item['designation'] ?? null,
                        ':phone'       => $item['phone'] ?? null,
                        ':role'        => $item['role'] ?? 'Faculty',
                        ':assignments' => json_encode($item['assignments'] ?? []),
                    ]);
                }
                $inserted++;
            }
            sendJson(['success' => true, 'count' => $inserted], 201);
        }
        if ($sub === 'messages') {
            requireAuth($config);
            if ($method === 'GET') {
                $rows = $pdo->query("SELECT * FROM messages WHERE senderRole = 'faculty' OR LOWER(target) = 'faculty' ORDER BY id DESC LIMIT 100")->fetchAll();
                sendJson(array_map(fn($r) => withIdAliases($r), $rows));
            }
            if ($method === 'POST') {
                $body = getJsonBody();
                $s = $pdo->prepare('INSERT INTO messages (sender, senderRole, target, type, subject, message) VALUES (:sender, :sr, :target, :type, :subject, :msg)');
                $s->execute([
                    ':sender'  => $body['sender'] ?? 'Faculty',
                    ':sr'      => 'faculty',
                    ':target'  => $body['target'] ?? 'all',
                    ':type'    => $body['type'] ?? 'announcement',
                    ':subject' => $body['subject'] ?? 'Faculty Notice',
                    ':msg'     => $body['message'] ?? '',
                ]);
                sendJson(['success' => true, 'id' => (string) $pdo->lastInsertId()], 201);
            }
        }
        if ($method === 'GET' && $sub === null) {
            requireAuth($config);
            $rows = $pdo->query('SELECT * FROM faculty ORDER BY id DESC')->fetchAll();
            sendJson(array_map(fn($r) => withIdAliases($r, ['assignments']), $rows));
        }
        if ($method === 'POST' && $sub === null) {
            requireAdmin($config);
            $body = getJsonBody();
            $pw = password_hash((string) ($body['password'] ?? 'Faculty@123'), PASSWORD_BCRYPT);
            $name = trim((string) ($body['facultyName'] ?? $body['name'] ?? ''));
            $s = $pdo->prepare(
                'INSERT INTO faculty (facultyId, facultyName, name, email, password, branch, department, designation, phone, role, assignments)
                 VALUES (:fid, :fname, :name, :email, :pw, :branch, :dept, :desig, :phone, :role, :assignments)'
            );
            $s->execute([
                ':fid'         => trim((string) ($body['facultyId'] ?? '')),
                ':fname'       => $name,
                ':name'        => $name,
                ':email'       => !empty($body['email']) ? strtolower(trim((string) $body['email'])) : null,
                ':pw'          => $pw,
                ':branch'      => $body['branch'] ?? $body['department'] ?? null,
                ':dept'        => $body['department'] ?? $body['branch'] ?? null,
                ':desig'       => $body['designation'] ?? null,
                ':phone'       => $body['phone'] ?? null,
                ':role'        => $body['role'] ?? 'Faculty',
                ':assignments' => json_encode($body['assignments'] ?? []),
            ]);
            $id = $pdo->lastInsertId();
            $r = $pdo->prepare('SELECT * FROM faculty WHERE id = :id');
            $r->execute([':id' => $id]);
            sendJson(withIdAliases($r->fetch() ?: ['id' => $id], ['assignments']), 201);
        }
        if (($method === 'PUT' || $method === 'PATCH') && $sub !== null) {
            requireAdmin($config);
            $body = getJsonBody();
            $allowed = ['facultyName', 'name', 'email', 'branch', 'department', 'designation', 'phone', 'role', 'profilePic', 'image', 'address', 'gender', 'assignments'];
            $sets = [];
            $params = [':id' => $sub, ':fid' => $sub];
            foreach ($allowed as $col) {
                if (array_key_exists($col, $body)) {
                    $sets[] = "`{$col}` = :{$col}";
                    $params[":{$col}"] = is_array($body[$col]) ? json_encode($body[$col]) : $body[$col];
                }
            }
            if (!empty($body['password'])) {
                $sets[] = '`password` = :password';
                $params[':password'] = password_hash((string) $body['password'], PASSWORD_BCRYPT);
            }
            if (!empty($sets)) {
                $pdo->prepare('UPDATE faculty SET ' . implode(', ', $sets) . ' WHERE id = :id OR facultyId = :fid')->execute($params);
            }
            $r = $pdo->prepare('SELECT * FROM faculty WHERE id = :id OR facultyId = :fid LIMIT 1');
            $r->execute([':id' => $sub, ':fid' => $sub]);
            $row = $r->fetch();
            if (!$row) {
                sendError(404, 'Faculty not found');
            }
            sendJson(withIdAliases($row, ['assignments']));
        }
        if ($method === 'DELETE' && $sub !== null) {
            requireAdmin($config);
            $stmt = $pdo->prepare('DELETE FROM faculty WHERE id = :id OR facultyId = :fid');
            $stmt->execute([':id' => $sub, ':fid' => $sub]);
            sendJson(['success' => true, 'deleted' => $stmt->rowCount() > 0]);
        }
    }

    // Special Public Sub-Routes
    if ($method === 'GET' && $route === 'events/upcoming') {
        $rows = $pdo->query("SELECT * FROM events WHERE status = 'upcoming' OR status IS NULL ORDER BY id DESC LIMIT 50")->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r, ['data']), $rows));
    }

    if ($method === 'GET' && str_starts_with($route, 'messages/inbox/') && isset($segments[2])) {
        $email = strtolower(urldecode($segments[2]));
        $s = $pdo->prepare("SELECT * FROM messages WHERE LOWER(target) = :email OR target = 'all' ORDER BY id DESC LIMIT 50");
        $s->execute([':email' => $email]);
        sendJson(array_map(fn($r) => withIdAliases($r), $s->fetchAll()));
    }

    if ($method === 'GET' && $route === 'fast/student-feed') {
        $branch = $_GET['branch'] ?? '';
        $year = $_GET['year'] ?? '';
        $courses = $pdo->prepare("SELECT * FROM courses WHERE (:b = '' OR branch = :b2) AND (:y = '' OR year = :y2) ORDER BY id DESC LIMIT 50");
        $courses->execute([':b' => $branch, ':b2' => $branch, ':y' => $year, ':y2' => $year]);
        sendJson(array_map(fn($r) => withIdAliases($r, ['modules', 'students']), $courses->fetchAll()));
    }

    // File Upload
    if ($method === 'POST' && $route === 'upload') {
        requireAuth($config);
        if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
            sendError(400, 'No valid file uploaded');
        }
        $file = $_FILES['file'];
        if ($file['size'] > $config['upload']['maxBytes']) {
            sendError(400, 'File exceeds maximum allowed size');
        }
        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (!in_array($ext, $config['upload']['allowed'], true)) {
            sendError(400, 'File type is not permitted');
        }
        $dir = $config['upload']['dir'];
        if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
            sendError(500, 'Failed to create upload directory');
        }
        $safeName = bin2hex(random_bytes(16)) . '.' . $ext;
        $dest = rtrim($dir, '/\\') . DIRECTORY_SEPARATOR . $safeName;
        if (!move_uploaded_file($file['tmp_name'], $dest)) {
            sendError(500, 'Failed to save uploaded file');
        }
        sendJson(['success' => true, 'url' => "/uploads/{$safeName}", 'fileName' => $safeName], 201);
    }

    // Analytics & Dashboard Sub-Routes
    if ($method === 'GET' && $route === 'analytics/dashboard') {
        requireAuth($config);
        $counts = [];
        foreach (['students', 'faculty', 'courses', 'attendance', 'exams', 'materials', 'events', 'achievements'] as $tbl) {
            $counts[$tbl] = (int) $pdo->query("SELECT COUNT(*) FROM `{$tbl}`")->fetchColumn();
        }
        $att = $pdo->query("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present FROM attendance")->fetch() ?: ['total' => 0, 'present' => 0];
        $attPct = ((int) $att['total']) > 0 ? round((((int) $att['present']) / ((int) $att['total'])) * 100, 1) : 0;
        sendJson(['success' => true, 'counts' => $counts, 'overallAttendance' => $attPct, 'source' => 'mysql']);
    }

    if ($method === 'GET' && $route === 'attendance/analysis/sections') {
        requireAuth($config);
        $rows = $pdo->query(
            "SELECT branch, year, section, COUNT(*) AS total,
                    SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present
             FROM attendance GROUP BY branch, year, section"
        )->fetchAll();
        sendJson(array_map(function ($r) {
            $t = (int) $r['total'];
            $p = (int) $r['present'];
            $r['percentage'] = $t > 0 ? round(($p / $t) * 100, 1) : 0;
            return $r;
        }, $rows));
    }

    if ($method === 'GET' && $route === 'attendance/analysis/subjects') {
        requireAuth($config);
        $rows = $pdo->query(
            "SELECT subject, COUNT(*) AS total,
                    SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present
             FROM attendance GROUP BY subject"
        )->fetchAll();
        sendJson(array_map(function ($r) {
            $t = (int) $r['total'];
            $p = (int) $r['present'];
            $r['percentage'] = $t > 0 ? round(($p / $t) * 100, 1) : 0;
            return $r;
        }, $rows));
    }

    // Achievements Sub-Routes
    if ($method === 'GET' && $route === 'achievements/all/list') {
        requireAuth($config);
        $rows = $pdo->query('SELECT * FROM achievements ORDER BY id DESC LIMIT 500')->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r, ['data']), $rows));
    }
    if ($method === 'POST' && $route === 'achievements/submit') {
        requireAuth($config);
        $body = getJsonBody();
        $s = $pdo->prepare('INSERT INTO achievements (studentId, title, category, status, data) VALUES (:sid, :title, :cat, :status, :data)');
        $s->execute([
            ':sid'    => $body['studentId'] ?? $body['sid'] ?? null,
            ':title'  => $body['title'] ?? 'Achievement',
            ':cat'    => $body['category'] ?? 'General',
            ':status' => $body['status'] ?? 'pending',
            ':data'   => json_encode($body),
        ]);
        sendJson(['success' => true, 'id' => (string) $pdo->lastInsertId()], 201);
    }
    if ($method === 'GET' && $route === 'achievements/analytics/comprehensive') {
        requireAuth($config);
        $byCat = $pdo->query('SELECT category, COUNT(*) AS count FROM achievements GROUP BY category')->fetchAll();
        $total = (int) $pdo->query('SELECT COUNT(*) FROM achievements')->fetchColumn();
        sendJson(['success' => true, 'total' => $total, 'byCategory' => $byCat]);
    }

    // Exams Sub-Routes
    if ($method === 'GET' && $route === 'exams/all') {
        requireAuth($config);
        $rows = $pdo->query('SELECT * FROM exams ORDER BY id DESC LIMIT 500')->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r, ['data']), $rows));
    }
    if ($method === 'GET' && $route === 'exams/analytics') {
        requireAuth($config);
        $total = (int) $pdo->query('SELECT COUNT(*) FROM exams')->fetchColumn();
        $byStatus = $pdo->query('SELECT status, COUNT(*) AS count FROM exams GROUP BY status')->fetchAll();
        sendJson(['success' => true, 'total' => $total, 'byStatus' => $byStatus]);
    }
    if ($method === 'POST' && in_array($route, ['exams/create', 'exams/submit'], true)) {
        requireAuth($config);
        $body = getJsonBody();
        $s = $pdo->prepare('INSERT INTO exams (title, subject, branch, year, section, date, duration, status, data) VALUES (:title, :subject, :branch, :year, :section, :date, :duration, :status, :data)');
        $s->execute([
            ':title'    => $body['title'] ?? 'Exam',
            ':subject'  => $body['subject'] ?? null,
            ':branch'   => $body['branch'] ?? null,
            ':year'     => $body['year'] ?? null,
            ':section'  => $body['section'] ?? 'All',
            ':date'     => $body['date'] ?? null,
            ':duration' => $body['duration'] ?? null,
            ':status'   => $route === 'exams/submit' ? 'submitted' : ($body['status'] ?? 'scheduled'),
            ':data'     => json_encode($body),
        ]);
        sendJson(['success' => true, 'id' => (string) $pdo->lastInsertId()], 201);
    }

    // Marks Bulk Save
    if ($method === 'POST' && $route === 'marks/bulk-save') {
        requireStaff($config);
        $body = getJsonBody();
        $records = is_array($body['marks'] ?? null) ? $body['marks'] : (is_array($body['records'] ?? null) ? $body['records'] : []);
        $stmt = $pdo->prepare(
            'INSERT INTO marks (studentId, studentName, subject, examType, marksObtained, maxMarks, grade, branch, year, section, semester, facultyId, remarks)
             VALUES (:sid, :sname, :subj, :type, :obt, :max, :grade, :branch, :year, :sec, :sem, :fid, :rem)'
        );
        $count = 0;
        foreach ($records as $m) {
            if (empty($m['studentId']) || empty($m['subject'])) {
                continue;
            }
            $stmt->execute([
                ':sid'    => $m['studentId'],
                ':sname'  => $m['studentName'] ?? null,
                ':subj'   => $m['subject'],
                ':type'   => $m['examType'] ?? 'Internal',
                ':obt'    => $m['marksObtained'] ?? $m['marks'] ?? 0,
                ':max'    => $m['maxMarks'] ?? 100,
                ':grade'  => $m['grade'] ?? null,
                ':branch' => $m['branch'] ?? null,
                ':year'   => $m['year'] ?? null,
                ':sec'    => $m['section'] ?? null,
                ':sem'    => $m['semester'] ?? null,
                ':fid'    => $m['facultyId'] ?? null,
                ':rem'    => $m['remarks'] ?? null,
            ]);
            $count++;
        }
        sendJson(['success' => true, 'saved' => $count], 201);
    }

    // Fees, Hostel, Placements Action Sub-Routes
    if ($method === 'POST' && $route === 'fees/pay') {
        requireAuth($config);
        $body = getJsonBody();
        $feeId = $body['feeId'] ?? $body['id'] ?? null;
        $amount = (float) ($body['amount'] ?? 0);
        if (!$feeId || $amount <= 0) {
            sendError(400, 'Valid feeId and positive amount are required');
        }
        $pdo->prepare("UPDATE fees SET paidAmount = paidAmount + :amt, status = CASE WHEN paidAmount + :amt2 >= amount THEN 'paid' ELSE 'partial' END WHERE id = :id")
            ->execute([':amt' => $amount, ':amt2' => $amount, ':id' => $feeId]);
        sendJson(['success' => true, 'message' => 'Payment recorded in MySQL']);
    }

    if ($route === 'hostel/maintenance') {
        requireAuth($config);
        if ($method === 'GET') {
            $rows = $pdo->query("SELECT * FROM hostel WHERE status = 'maintenance' ORDER BY id DESC LIMIT 200")->fetchAll();
            sendJson(array_map(fn($r) => withIdAliases($r, ['data']), $rows));
        }
        if ($method === 'POST') {
            $body = getJsonBody();
            $s = $pdo->prepare("INSERT INTO hostel (studentId, title, status, data) VALUES (:sid, :title, 'maintenance', :data)");
            $s->execute([':sid' => $body['studentId'] ?? null, ':title' => $body['title'] ?? 'Maintenance Request', ':data' => json_encode($body)]);
            sendJson(['success' => true, 'id' => (string) $pdo->lastInsertId()], 201);
        }
    }

    if ($method === 'POST' && $route === 'placements/apply') {
        requireAuth($config);
        $body = getJsonBody();
        $s = $pdo->prepare("INSERT INTO placements (title, company, status, data) VALUES (:title, :company, 'applied', :data)");
        $s->execute([':title' => $body['title'] ?? 'Application', ':company' => $body['company'] ?? null, ':data' => json_encode($body)]);
        sendJson(['success' => true, 'id' => (string) $pdo->lastInsertId()], 201);
    }

    // Transport Drivers / Routes / Vehicles
    if (($segments[0] ?? '') === 'transport' && in_array($segments[1] ?? '', ['drivers', 'routes', 'vehicles'], true)) {
        $kind = $segments[1];
        if ($method === 'GET') {
            requireAuth($config);
            $s = $pdo->prepare('SELECT * FROM transport_meta WHERE kind = :k ORDER BY id DESC');
            $s->execute([':k' => $kind]);
            sendJson(array_map(fn($r) => withIdAliases($r, ['data']), $s->fetchAll()));
        }
        if ($method === 'POST') {
            requireStaff($config);
            $body = getJsonBody();
            $s = $pdo->prepare('INSERT INTO transport_meta (kind, title, status, data) VALUES (:k, :title, :status, :data)');
            $s->execute([':k' => $kind, ':title' => $body['title'] ?? $body['name'] ?? $kind, ':status' => $body['status'] ?? 'active', ':data' => json_encode($body)]);
            sendJson(['success' => true, 'id' => (string) $pdo->lastInsertId()], 201);
        }
    }

    // Whiteboard & Teaching Assignments
    if ($method === 'GET' && $route === 'whiteboard/faculty') {
        requireAuth($config);
        $fid = $_GET['facultyId'] ?? null;
        if ($fid) {
            $s = $pdo->prepare('SELECT * FROM whiteboard WHERE facultyId = :fid ORDER BY id DESC');
            $s->execute([':fid' => $fid]);
            sendJson(array_map(fn($r) => withIdAliases($r), $s->fetchAll()));
        }
        $rows = $pdo->query('SELECT * FROM whiteboard ORDER BY id DESC LIMIT 100')->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r), $rows));
    }

    if ($method === 'GET' && $route === 'teaching-assignments') {
        requireAuth($config);
        $rows = $pdo->query('SELECT facultyId, facultyName, department, role, assignments FROM faculty ORDER BY id DESC')->fetchAll();
        sendJson(array_map(fn($r) => withIdAliases($r, ['assignments']), $rows));
    }

    // Chat & AI Agent Stub
    if ($route === 'chat') {
        $user = requireAuth($config);
        if ($method === 'GET') {
            $s = $pdo->prepare('SELECT * FROM chat_history WHERE userId = :uid ORDER BY id ASC LIMIT 200');
            $s->execute([':uid' => $user['id']]);
            sendJson(array_map(fn($r) => withIdAliases($r), $s->fetchAll()));
        }
        if ($method === 'POST') {
            $body = getJsonBody();
            $msg = trim((string) ($body['message'] ?? $body['prompt'] ?? ''));
            if ($msg === '') {
                sendError(400, 'Message is required');
            }
            $s = $pdo->prepare('INSERT INTO chat_history (userId, role, sender, message) VALUES (:uid, :role, :sender, :msg)');
            $s->execute([':uid' => $user['id'], ':role' => $user['role'] ?? 'student', ':sender' => 'user', ':msg' => $msg]);
            sendJson(['success' => true, 'reply' => 'Message saved to MySQL chat history. Connect an AI API key to enable live AI replies.']);
        }
    }

    if ($method === 'POST' && $route === 'agent/reload') {
        requireStaff($config);
        sendJson(['success' => true, 'message' => 'Reload acknowledged (PHP/MySQL mode)']);
    }

    if ($method === 'POST' && $route === 'schedule/seed/section13') {
        requireStaff($config);
        sendJson(['success' => true, 'message' => 'Use MySQL INSERT or admin UI to add schedule entries.']);
    }

    // Core & Campus Resources (CRUD backed by MySQL)
    $crudResources = [
        'courses'         => ['table' => 'courses',         'publicGet' => true,  'cols' => ['name', 'courseName', 'code', 'courseCode', 'branch', 'semester', 'year', 'section', 'credits', 'type', 'modules', 'students']],
        'attendance'      => ['table' => 'attendance',      'publicGet' => false, 'cols' => ['date', 'studentId', 'studentName', 'subject', 'year', 'branch', 'section', 'hour', 'status', 'facultyId', 'facultyName', 'topic', 'remarks']],
        'marks'           => ['table' => 'marks',           'publicGet' => false, 'cols' => ['studentId', 'studentName', 'subject', 'examType', 'marksObtained', 'maxMarks', 'grade', 'branch', 'year', 'section', 'semester', 'facultyId', 'remarks']],
        'materials'       => ['table' => 'materials',       'publicGet' => false, 'cols' => ['title', 'subject', 'branch', 'year', 'section', 'semester', 'type', 'url', 'fileName', 'description', 'uploadedBy', 'facultyName']],
        'messages'        => ['table' => 'messages',        'publicGet' => false, 'cols' => ['sender', 'senderRole', 'senderImage', 'target', 'type', 'subject', 'message', 'expiresAt']],
        'todos'           => ['table' => 'todos',           'publicGet' => false, 'cols' => ['title', 'description', 'ownerId', 'role', 'priority', 'dueDate', 'completed']],
        'events'          => ['table' => 'events',          'publicGet' => true,  'cols' => ['title', 'description', 'date', 'time', 'venue', 'category', 'organizer', 'status', 'data']],
        'exams'           => ['table' => 'exams',           'publicGet' => false, 'cols' => ['title', 'subject', 'branch', 'year', 'section', 'date', 'duration', 'status', 'data']],
        'fees'            => ['table' => 'fees',            'publicGet' => false, 'cols' => ['studentId', 'studentName', 'amount', 'paidAmount', 'feeType', 'semester', 'dueDate', 'status', 'data']],
        'hostel'          => ['table' => 'hostel',          'publicGet' => false, 'cols' => ['studentId', 'title', 'status', 'data']],
        'library'         => ['table' => 'library',         'publicGet' => false, 'cols' => ['studentId', 'title', 'status', 'data']],
        'transport'       => ['table' => 'transport',       'publicGet' => false, 'cols' => ['studentId', 'title', 'status', 'data']],
        'placements'      => ['table' => 'placements',      'publicGet' => false, 'cols' => ['title', 'company', 'status', 'data']],
        'admissions'      => ['table' => 'admissions',      'publicGet' => false, 'cols' => ['applicantName', 'email', 'status', 'data']],
        'achievements'    => ['table' => 'achievements',    'publicGet' => false, 'cols' => ['studentId', 'title', 'category', 'status', 'data']],
        'academic-pulse'  => ['table' => 'academic_pulse',  'publicGet' => true,  'cols' => ['title', 'content', 'isActive', 'data']],
        'skill-boost'     => ['table' => 'skill_boost',     'publicGet' => true,  'cols' => ['title', 'category', 'data']],
        'schedule'        => ['table' => 'schedule',        'publicGet' => false, 'cols' => ['branch', 'year', 'section', 'day', 'data']],
        'roadmap'         => ['table' => 'roadmaps',        'publicGet' => true,  'cols' => ['slug', 'title', 'data']],
        'roadmaps'        => ['table' => 'roadmaps',        'publicGet' => true,  'cols' => ['slug', 'title', 'data']],
        'student-notes'   => ['table' => 'student_notes',   'publicGet' => false, 'cols' => ['studentId', 'title', 'content', 'subject', 'data']],
        'whiteboard'      => ['table' => 'whiteboard',      'publicGet' => false, 'cols' => ['facultyId', 'title', 'subject', 'data']],
        'support'         => ['table' => 'support_tickets', 'publicGet' => false, 'cols' => ['userId', 'role', 'subject', 'message', 'status', 'data']],
    ];

    $head = $segments[0] ?? '';
    if (isset($crudResources[$head])) {
        $def = $crudResources[$head];
        handleGenericCrud($pdo, $config, $def['table'], $def['cols'], $segments, $method, $def['publicGet']);
    }

    sendError(404, "API route not found: {$method} /api/{$route}");
} catch (Throwable $e) {
    $msg = $config['app']['debug'] ? $e->getMessage() : 'Internal server error';
    sendError(500, $msg);
}
