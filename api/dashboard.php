<?php
/**
 * Vickey Store - Admin Dashboard Overview API
 * GET /api/dashboard.php
 */

require_once __DIR__ . '/../includes/db.php';

$pdo = getDB();

$totalProducts = (int) $pdo->query('SELECT COUNT(*) FROM products')->fetchColumn();
$availableProducts = (int) $pdo->query('SELECT COUNT(*) FROM products WHERE quantity > 0')->fetchColumn();
$totalOrders = (int) $pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn();
$totalSales = (float) $pdo->query("SELECT COALESCE(SUM(total_amount), 0) FROM orders WHERE status <> 'ملغي'")->fetchColumn();
$activeOffers = (int) $pdo->query('SELECT COUNT(*) FROM offers WHERE start_date <= CURDATE() AND end_date >= CURDATE()')->fetchColumn();

$recentOrders = $pdo->query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 6')->fetchAll();

if ($recentOrders) {
    $ids = array_column($recentOrders, 'id');
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $itemStmt = $pdo->prepare("SELECT order_id, product_name, quantity FROM order_items WHERE order_id IN ($placeholders) ORDER BY id ASC");
    $itemStmt->execute($ids);
    $grouped = [];
    foreach ($itemStmt->fetchAll() as $it) {
        $grouped[$it['order_id']][] = $it['product_name'] . ' ×' . (int) $it['quantity'];
    }
    foreach ($recentOrders as &$ord) {
        $ord['items_summary'] = !empty($grouped[$ord['id']]) ? implode('، ', $grouped[$ord['id']]) : '-';
    }
    unset($ord);
}

$lowStock = $pdo->query('SELECT * FROM products ORDER BY quantity ASC, id DESC LIMIT 6')->fetchAll();
foreach ($lowStock as &$p) {
    $p['quantity'] = (int) $p['quantity'];
    $p['status'] = computeStockStatus($p['quantity']);
}
unset($p);

$salesChart = $pdo->query("
    SELECT DATE(created_at) AS sale_date, COALESCE(SUM(total_amount), 0) AS revenue
    FROM orders
    WHERE status <> 'ملغي'
    GROUP BY DATE(created_at)
    ORDER BY sale_date DESC
    LIMIT 7
")->fetchAll();
$salesChart = array_reverse($salesChart);

$activities = $pdo->query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 8')->fetchAll();

jsonResponse([
    'success'            => true,
    'stats'              => [
        'total_products'     => $totalProducts,
        'available_products' => $availableProducts,
        'total_orders'       => $totalOrders,
        'total_sales'        => round($totalSales, 2),
        'active_offers'      => $activeOffers,
    ],
    'recent_orders'      => $recentOrders,
    'low_stock_products' => $lowStock,
    'sales_chart'        => $salesChart,
    'activities'         => $activities,
]);