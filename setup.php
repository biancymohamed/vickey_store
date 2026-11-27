<?php
/**
 * Vickey Store - One-Click Database & Folders Setup / Phase 2 Upgrade
 * Open: http://localhost/vickey_store/setup.php
 */

require_once __DIR__ . '/includes/config.php';

$messages = [];
$hasError = false;

try {
    // 1. Connect to MySQL server (without specifying DB first)
    $dsn = sprintf('mysql:host=%s;port=%s;charset=%s', DB_HOST, DB_PORT, DB_CHARSET);
    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
    $messages[] = '✓ تم الاتصال بخادم MySQL بنجاح.';

    // 2. Execute SQL schema file
    $sqlFile = __DIR__ . '/database/vickey_store.sql';
    if (!file_exists($sqlFile)) {
        throw new RuntimeException('ملف قاعدة البيانات database/vickey_store.sql غير موجود.');
    }

    $sql = file_get_contents($sqlFile);
    $pdo->exec($sql);
    $messages[] = '✓ تم إنشاء/التحقق من قاعدة البيانات vickey_store وجميع الجداول والبيانات الابتدائية.';

    // 3. Safe migration for existing Phase 1 databases (adds user_id columns if missing)
    $pdo->exec('USE `' . DB_NAME . '`');

    $orderCols = $pdo->query("SHOW COLUMNS FROM `orders` LIKE 'user_id'")->fetchAll();
    if (empty($orderCols)) {
        $pdo->exec("ALTER TABLE `orders` ADD COLUMN `user_id` INT UNSIGNED NULL DEFAULT NULL AFTER `order_code`, ADD INDEX `idx_orders_user` (`user_id`), ADD CONSTRAINT `fk_orders_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE");
        $messages[] = '✓ تم ترقية جدول orders بإضافة عمود user_id لربط الطلبات بحسابات العملاء.';
    }

    $reviewCols = $pdo->query("SHOW COLUMNS FROM `reviews` LIKE 'user_id'")->fetchAll();
    if (empty($reviewCols)) {
        $pdo->exec("ALTER TABLE `reviews` ADD COLUMN `user_id` INT UNSIGNED NULL DEFAULT NULL AFTER `id`, ADD INDEX `idx_reviews_user` (`user_id`), ADD CONSTRAINT `fk_reviews_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE");
        $messages[] = '✓ تم ترقية جدول reviews بإضافة عمود user_id لربط التقييمات بحسابات العملاء.';
    }

    // 4. Ensure upload directories exist
    foreach (['uploads', 'uploads/products', 'uploads/offers', 'uploads/store'] as $dir) {
        $full = __DIR__ . DIRECTORY_SEPARATOR . $dir;
        if (!is_dir($full)) {
            mkdir($full, 0755, true);
        }
    }
    $messages[] = '✓ تم التأكد من جاهزية مجلدات رفع الصور (uploads).';
} catch (Throwable $e) {
    $hasError = true;
    $messages[] = '✕ خطأ: ' . $e->getMessage();
}
?>
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>تهيئة قاعدة البيانات - Vickey Store</title>
    <style>
        body { font-family: Tahoma, Arial, sans-serif; background: #f8f4ea; color: #3b2314; padding: 40px 20px; }
        .card { max-width: 640px; margin: 0 auto; background: #fff; border-radius: 14px; padding: 28px; border: 1px solid #ece4d3; box-shadow: 0 8px 24px rgba(59,35,20,0.08); }
        h1 { margin: 0 0 16px; color: #3b2314; font-size: 24px; }
        ul { list-style: none; padding: 0; margin: 0 0 20px; display: grid; gap: 10px; }
        li { padding: 12px 14px; border-radius: 8px; background: #fcf9f2; border-right: 4px solid #d5aa55; }
        li.err { background: #ffebee; border-right-color: #b71c1c; color: #b71c1c; }
        .links { display: flex; flex-wrap: wrap; gap: 10px; }
        a { text-decoration: none; background: #3b2314; color: #f2b33d; padding: 10px 16px; border-radius: 8px; font-weight: bold; font-size: 14px; }
        a:hover { background: #5a3a24; }
    </style>
</head>
<body>
    <div class="card">
        <h1>تهيئة وتحديث Vickey Store (المرحلة الثانية)</h1>
        <ul>
            <?php foreach ($messages as $m): ?>
                <li class="<?= $hasError && str_starts_with($m, '✕') ? 'err' : '' ?>"><?= htmlspecialchars($m, ENT_QUOTES, 'UTF-8') ?></li>
            <?php endforeach; ?>
        </ul>
        <?php if (!$hasError): ?>
            <div class="links">
                <a href="orders.html">الطلبات</a>
                <a href="reviews.html">تقييمات العملاء</a>
                <a href="offers.html">العروض والخصومات</a>
                <a href="add-product.html">إضافة منتج</a>
                <a href="store.html">بيانات المتجر</a>
                <a href="account.html">حساب العميل</a>
            </div>
        <?php endif; ?>
    </div>
</body>
</html>
