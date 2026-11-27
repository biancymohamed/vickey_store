<?php
/**
 * Vickey Store - Offers & Discounts API
 * GET  /api/offers.php (?active=1)
 * POST /api/offers.php -> create | delete
 */

require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/ImageOptimizer.php';

$pdo = getDB();
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $activeOnly = isset($_GET['active']) && $_GET['active'] === '1';
    if ($activeOnly) {
        $stmt = $pdo->query('SELECT * FROM offers WHERE start_date <= CURDATE() AND end_date >= CURDATE() ORDER BY id DESC');
    } else {
        $stmt = $pdo->query('SELECT * FROM offers ORDER BY id DESC');
    }
    $today = date('Y-m-d');
    $rows = $stmt->fetchAll();
    foreach ($rows as &$o) {
        $o['id'] = (int) $o['id'];
        $o['discount_percent'] = (int) $o['discount_percent'];
        $o['old_price'] = (float) $o['old_price'];
        $o['new_price'] = (float) $o['new_price'];
        $o['image_path'] = $o['image_path'] ?: DEFAULT_PRODUCT_IMAGE;
        if ($today < $o['start_date']) {
            $o['status'] = 'قادم';
        } elseif ($today > $o['end_date']) {
            $o['status'] = 'منتهي';
        } else {
            $o['status'] = 'نشط';
        }
    }
    unset($o);

    jsonResponse(['success' => true, 'data' => $rows]);
}

if ($method === 'POST') {
    $isMultipart = !empty($_POST) || !empty($_FILES);
    $input = $isMultipart ? $_POST : getJsonInput();
    $action = $input['action'] ?? '';

    if ($action === 'create') {
        $name = trim((string) ($input['name'] ?? ''));
        $productId = !empty($input['product_id']) ? (int) $input['product_id'] : null;
        $productName = trim((string) ($input['product_name'] ?? ''));
        $discount = max(1, min(100, (int) ($input['discount_percent'] ?? 0)));
        $oldPrice = (float) ($input['old_price'] ?? 0);
        $newPrice = (float) ($input['new_price'] ?? 0);
        $startDate = trim((string) ($input['start_date'] ?? ''));
        $endDate = trim((string) ($input['end_date'] ?? ''));

        if ($name === '' || $productName === '' || $oldPrice <= 0 || $startDate === '' || $endDate === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى استكمال جميع بيانات العرض.'], 400);
        }
        if ($endDate < $startDate) {
            jsonResponse(['success' => false, 'message' => 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية.'], 400);
        }

        $imagePath = DEFAULT_PRODUCT_IMAGE;
        if ($productId) {
            $pStmt = $pdo->prepare('SELECT image_path FROM products WHERE id = ? LIMIT 1');
            $pStmt->execute([$productId]);
            $pImg = $pStmt->fetchColumn();
            if ($pImg) {
                $imagePath = $pImg;
            }
        }

        $imageStats = null;
        if (!empty($_FILES['image']) && ($_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            try {
                $imageStats = ImageOptimizer::processUpload($_FILES['image'], 'offers');
                $imagePath = $imageStats['path'];
            } catch (Throwable $e) {
                jsonResponse(['success' => false, 'message' => $e->getMessage()], 400);
            }
        }

        $stmt = $pdo->prepare('INSERT INTO offers (name, product_id, product_name, discount_percent, old_price, new_price, image_path, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$name, $productId, $productName, $discount, $oldPrice, $newPrice, $imagePath, $startDate, $endDate]);
        logActivity($pdo, 'إضافة عرض جديد', "تم إضافة العرض ({$name}) بخصم {$discount}% على {$productName}.");

        jsonResponse([
            'success'     => true,
            'message'     => 'تم حفظ العرض بنجاح.',
            'id'          => (int) $pdo->lastInsertId(),
            'image_stats' => $imageStats,
        ], 201);
    }

    if ($action === 'delete') {
        $id = (int) ($input['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف العرض غير صالح.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM offers WHERE id = ?');
        $stmt->execute([$id]);
        logActivity($pdo, 'حذف عرض', "تم حذف العرض رقم #{$id}.");
        jsonResponse(['success' => true, 'message' => 'تم حذف العرض بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);
