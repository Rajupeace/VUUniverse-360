<?php
/**
 * Vu UniVerse360 - PHP API Configuration
 * Pure PHP PDO configuration: MySQL/MariaDB or zero-setup SQLite (zero MongoDB).
 */

declare(strict_types=1);

function loadEnvFile(string $path): void
{
    if (!is_file($path) || !is_readable($path)) {
        return;
    }

    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $pos = strpos($trimmed, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $pos));
        $val = trim(substr($trimmed, $pos + 1));
        if (
            (str_starts_with($val, '"') && str_ends_with($val, '"')) ||
            (str_starts_with($val, "'") && str_ends_with($val, "'"))
        ) {
            $val = substr($val, 1, -1);
        }
        if ($key !== '' && getenv($key) === false) {
            putenv("{$key}={$val}");
            $_ENV[$key] = $val;
        }
    }
}

loadEnvFile(dirname(__DIR__) . '/.env');

function env(string $key, string $default = ''): string
{
    $val = getenv($key);
    return ($val !== false && $val !== '') ? $val : $default;
}

$explicitDriver = strtolower(env('DB_DRIVER', ''));
$hasMysqlHost = env('DB_HOST', '') !== '';
$driver = $explicitDriver !== '' ? $explicitDriver : ($hasMysqlHost ? 'mysql' : 'sqlite');

return [
    'db' => [
        'driver'     => $driver,
        'host'       => env('DB_HOST', '127.0.0.1'),
        'port'       => (int) env('DB_PORT', '3306'),
        'name'       => env('DB_NAME', 'vu_universe360'),
        'user'       => env('DB_USER', 'root'),
        'pass'       => env('DB_PASS', ''),
        'charset'    => env('DB_CHARSET', 'utf8mb4'),
        'sqlitePath' => env('SQLITE_PATH', dirname(__DIR__) . '/storage/vu_universe360.sqlite'),
    ],
    'seedAdmin' => [
        'adminId'  => env('ADMIN_ID', 'admin'),
        'password' => env('ADMIN_PASSWORD', 'Admin@2026!'),
        'email'    => env('ADMIN_EMAIL', 'admin@vignan.ac.in'),
        'name'     => env('ADMIN_NAME', 'System Administrator'),
    ],
    'jwt' => [
        'secret'     => env('JWT_SECRET', ''),
        'ttlSeconds' => (int) env('JWT_TTL_SECONDS', (string) (30 * 24 * 3600)),
    ],
    'cors' => [
        'allowedOrigins' => array_filter(array_map('trim', explode(',', env('CORS_ORIGINS', 'http://localhost:3000,https://vu-universe-360.vercel.app')))),
    ],
    'upload' => [
        'dir'      => env('UPLOAD_DIR', dirname(__DIR__, 2) . '/uploads'),
        'maxBytes' => (int) env('UPLOAD_MAX_BYTES', (string) (20 * 1024 * 1024)),
        'allowed'  => ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv'],
    ],
    'app' => [
        'env'   => env('APP_ENV', 'production'),
        'debug' => strtolower(env('APP_DEBUG', 'false')) === 'true',
    ],
];
