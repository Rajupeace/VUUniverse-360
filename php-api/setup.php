<?php
/**
 * One-time CLI Setup Script:
 *   1. Imports database/vu_universe360_mysql.sql into MySQL
 *   2. Creates or updates an Admin user with bcrypt hashing
 *
 * Usage:
 *   php setup.php --admin-id="ADMIN_ID" --password="STRONG_PASSWORD" --email="admin@example.com" --name="System Admin"
 * Or set ADMIN_ID, ADMIN_PASSWORD, ADMIN_EMAIL, ADMIN_NAME in environment / php-api/.env.
 */

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('This setup script can only be run from the command line.');
}

$config = require __DIR__ . '/config/config.php';

$options = getopt('', ['admin-id:', 'password:', 'email::', 'name::']);
$adminId = trim((string) ($options['admin-id'] ?? getenv('ADMIN_ID') ?: ''));
$password = (string) ($options['password'] ?? getenv('ADMIN_PASSWORD') ?: '');
$email = strtolower(trim((string) ($options['email'] ?? getenv('ADMIN_EMAIL') ?: '')));
$name = trim((string) ($options['name'] ?? getenv('ADMIN_NAME') ?: 'Administrator'));

$db = $config['db'];
$serverDsn = sprintf('mysql:host=%s;port=%d;charset=%s', $db['host'], $db['port'], $db['charset']);
$pdo = new PDO($serverDsn, $db['user'], $db['pass'], [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);

$schemaFile = dirname(__DIR__) . '/database/vu_universe360_mysql.sql';
if (!is_file($schemaFile)) {
    fwrite(STDERR, "Schema file not found: {$schemaFile}\n");
    exit(1);
}

echo "Importing fresh MySQL schema...\n";
$sql = (string) file_get_contents($schemaFile);
$pdo->exec($sql);
$pdo->exec('USE `' . str_replace('`', '', $db['name']) . '`');
echo "Schema imported into database `{$db['name']}`.\n";

if ($adminId !== '' && $password !== '') {
    $hash = password_hash($password, PASSWORD_BCRYPT);
    $stmt = $pdo->prepare(
        'INSERT INTO admins (adminId, email, password, name, role, isAdmin)
         VALUES (:adminId, :email, :password, :name, :role, 1)
         ON DUPLICATE KEY UPDATE
           email = VALUES(email),
           password = VALUES(password),
           name = VALUES(name),
           role = VALUES(role),
           isAdmin = 1'
    );
    $stmt->execute([
        ':adminId'  => $adminId,
        ':email'    => $email !== '' ? $email : null,
        ':password' => $hash,
        ':name'     => $name,
        ':role'     => 'admin',
    ]);
    echo "Admin account `{$adminId}` created/updated successfully.\n";
} else {
    echo "No --admin-id / --password provided; schema created without adding an admin.\n";
    echo "Re-run: php setup.php --admin-id=\"YOUR_ID\" --password=\"YOUR_PASSWORD\" --email=\"admin@domain.com\"\n";
}
