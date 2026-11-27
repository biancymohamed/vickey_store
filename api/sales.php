<?php
/**
 * Vickey Store - Sales Reports & Manual Sales API
 * GET  /api/sales.php -> Daily sales (orders + manual_sales) & Today/Week/Month totals
 * POST /api/sales.php -> create | delete (manual sales)
 */

require_once __DIR__ . '/../includes/db.php';

function ensureManualSalesTable(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `manual_sales` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `sale_date` DATE NOT NULL,
            `orders_count` INT UNSIGNED NOT NULL DEFAULT 1,
            `total_amount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            INDEX `idx_manual_sales_date` (`sale_date`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
}

function normalizeSaleDate(string $raw): ?string
{
    $raw = trim($raw);
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $raw)) {
        return $raw;
    }
    if (preg_match('/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/', $raw, $m)) {
        return sprintf('%04d-%02d-%02d', (int) $m[3], (int) $m[2], (int) $m[1]);
    }
    return null;
}

$pdo = getDB();
ensureManualSalesTable($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    // 1. تجميع طلبات المتجر (باستثناء الملغاة) حسب اليوم
    $orderRows = $pdo->query("
        SELECT
            DATE(created_at) AS sale_date,
            COUNT(*) AS orders_count,
            COALESCE(SUM(total_amount), 0) AS total_amount,
            'طلبات المتجر' AS source,
            NULL AS manual_id
        FROM orders
        WHERE status <> 'ملغي'
        GROUP BY DATE(created_at)
    ")->fetchAll();

    // 2. جلب عمليات البيع اليدوية
    $manualRows = $pdo->query("
        SELECT
            sale_date,
            orders_count,
            total_amount,
            'مبيعات يدوية' AS source,
            id AS manual_id
        FROM manual_sales
        ORDER BY sale_date DESC, id DESC
    ")->fetchAll();

    $allRows = array_merge($orderRows, $manualRows);
    usort($allRows, function ($a, $b) {
        $cmp = strcmp((string) $b['sale_date'], (string) $a['sale_date']);
        if ($cmp !== 0) {
            return $cmp;
        }
        return ((int) ($b['manual_id'] ?? 0)) <=> ((int) ($a['manual_id'] ?? 0));
    });

    $todayStr = date('Y-m-d');
    $weekStartStr = date('Y-m-d', strtotime('-6 days'));
    $monthPrefix = date('Y-m');

    $todaySales = 0.0;
    $weekSales = 0.0;
    $monthSales = 0.0;

    foreach ($allRows as &$row) {
        $row['orders_count'] = (int) $row['orders_count'];
        $row['total_amount'] = round((float) $row['total_amount'], 2);
        $d = (string) $row['sale_date'];

        if ($d === $todayStr) {
            $todaySales += $row['total_amount'];
        }
        if ($d >= $weekStartStr && $d <= $todayStr) {
            $weekSales += $row['total_amount'];
        }
        if (str_starts_with($d, $monthPrefix)) {
            $monthSales += $row['total_amount'];
        }
    }
    unset($row);

    jsonResponse([
        'success' => true,
        'data'    => $allRows,
        'summary' => [
            'today_sales' => round($todaySales, 2),
            'week_sales'  => round($weekSales, 2),
            'month_sales' => round($monthSales, 2),
        ],
    ]);
}

if ($method === 'POST') {
    $input = getJsonInput();
    $action = $input['action'] ?? '';

    if ($action === 'create') {
        $saleDate = normalizeSaleDate((string) ($input['sale_date'] ?? ''));
        $ordersCount = (int) ($input['orders_count'] ?? 0);
        $totalAmount = (float) ($input['total_amount'] ?? 0);

        if (!$saleDate || $ordersCount <= 0 || $totalAmount <= 0) {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال تاريخ صحيح وعدد طلبات وإجمالي مبيعات أكبر من صفر.'], 400);
        }

        $stmt = $pdo->prepare('INSERT INTO manual_sales (sale_date, orders_count, total_amount) VALUES (?, ?, ?)');
        $stmt->execute([$saleDate, $ordersCount, round($totalAmount, 2)]);
        logActivity($pdo, 'إضافة عملية بيع يدوية', "تم تسجيل {$ordersCount} طلبات بإجمالي " . round($totalAmount, 2) . " جنيه بتاريخ {$saleDate}.");

        jsonResponse([
            'success' => true,
            'message' => 'تم حفظ عملية البيع في قاعدة البيانات بنجاح.',
            'id'      => (int) $pdo->lastInsertId(),
        ], 201);
    }

    if ($action === 'delete') {
        $id = (int) ($input['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف عملية البيع غير صالح.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM manual_sales WHERE id = ?');
        $stmt->execute([$id]);
        logActivity($pdo, 'حذف عملية بيع يدوية', "تم حذف سجل البيع اليدوي رقم #{$id}.");
        jsonResponse(['success' => true, 'message' => 'تم حذف عملية البيع بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);