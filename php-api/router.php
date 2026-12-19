<?php
/**
 * Router for PHP's built-in development server:
 *   cd php-api && php -S localhost:5001 router.php
 */

declare(strict_types=1);

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$file = __DIR__ . $uri;

if ($uri !== '/' && is_file($file)) {
    return false;
}

// Serve uploaded files from project uploads/ directory
if (str_starts_with($uri, '/uploads/')) {
    $uploadFile = dirname(__DIR__) . $uri;
    if (is_file($uploadFile)) {
        $mime = mime_content_type($uploadFile) ?: 'application/octet-stream';
        header("Content-Type: {$mime}");
        readfile($uploadFile);
        return true;
    }
}

require __DIR__ . '/index.php';
