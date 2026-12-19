<?php
/**
 * PDO Database Singleton (MySQL or zero-setup SQLite — zero MongoDB)
 */

declare(strict_types=1);

require_once __DIR__ . '/schema_sqlite.php';

class Database
{
    private static ?PDO $instance = null;

    public static function getConnection(array $dbConfig, array $seedAdmin = []): PDO
    {
        if (self::$instance !== null) {
            return self::$instance;
        }

        $driver = strtolower((string) ($dbConfig['driver'] ?? 'sqlite'));

        try {
            if ($driver === 'mysql') {
                $dsn = sprintf(
                    'mysql:host=%s;port=%d;dbname=%s;charset=%s',
                    $dbConfig['host'],
                    $dbConfig['port'],
                    $dbConfig['name'],
                    $dbConfig['charset'] ?? 'utf8mb4'
                );
                self::$instance = new PDO($dsn, $dbConfig['user'], $dbConfig['pass'], [
                    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES   => false,
                    PDO::MYSQL_ATTR_INIT_COMMAND => 'SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci',
                ]);
            } else {
                $sqlitePath = (string) ($dbConfig['sqlitePath'] ?? (dirname(__DIR__) . '/storage/vu_universe360.sqlite'));
                $dir = dirname($sqlitePath);
                if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
                    throw new RuntimeException('Unable to create SQLite storage directory');
                }
                self::$instance = new PDO('sqlite:' . $sqlitePath, null, null, [
                    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES   => false,
                ]);
                self::$instance->exec('PRAGMA foreign_keys = ON;');
                initSqliteSchema(self::$instance);
            }

            // Seed initial admin account ONLY if the admins table is completely empty
            if (!empty($seedAdmin['adminId']) && !empty($seedAdmin['password'])) {
                $count = (int) self::$instance->query('SELECT COUNT(*) FROM admins')->fetchColumn();
                if ($count === 0) {
                    $hash = password_hash((string) $seedAdmin['password'], PASSWORD_BCRYPT);
                    $stmt = self::$instance->prepare(
                        'INSERT INTO admins (adminId, email, password, name, role, isAdmin)
                         VALUES (:adminId, :email, :password, :name, :role, 1)'
                    );
                    $stmt->execute([
                        ':adminId'  => (string) $seedAdmin['adminId'],
                        ':email'    => !empty($seedAdmin['email']) ? strtolower((string) $seedAdmin['email']) : null,
                        ':password' => $hash,
                        ':name'     => (string) ($seedAdmin['name'] ?: 'System Administrator'),
                        ':role'     => 'admin',
                    ]);
                }
            }

            return self::$instance;
        } catch (Throwable $e) {
            http_response_code(503);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'success'    => false,
                'statusCode' => 503,
                'error'      => 'Service Unavailable',
                'message'    => "Database connection failed ({$driver}). Check database configuration.",
            ]);
            exit;
        }
    }
}
