<?php
/**
 * Vickey Store - PDO Database Connection & JSON API Helpers
 */

require_once __DIR__ . '/config.php';

function getDB(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=%s',
        DB_HOST,
        DB_PORT,
        DB_NAME,
        DB_CHARSET
    );

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        return $pdo;
    } catch (PDOException $e) {
        jsonResponse([
            'success' => false,
            'message' => 'تعذر الاتصال بقاعدة البيانات. تأكد من تشغيل MySQL وتشغيل setup.php أولاً.',
        ], 500);
    }
}

function jsonResponse(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonInput(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function logActivity(PDO $pdo, string $title, string $details): void
{
    try {
        $stmt = $pdo->prepare('INSERT INTO activity_logs (title, details) VALUES (?, ?)');
        $stmt->execute([$title, $details]);
    } catch (Throwable $e) {
        // Non-blocking activity log
    }
}

function computeStockStatus(int $quantity): string
{
    if ($quantity <= 0) {
        return 'نفد من المخزون';
    }
    if ($quantity <= 5) {
        return 'مخزون منخفض';
    }
    return 'متوفر';
}
