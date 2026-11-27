<?php
/**
 * Vickey Store - Customer Reviews API
 * GET  /api/reviews.php            -> All reviews (Admin reviews.html)
 * GET  /api/reviews.php?approved=1 -> Approved reviews only (Storefront)
 * GET  /api/reviews.php?mine=1     -> Logged-in customer's own reviews (login.html)
 * POST /api/reviews.php            -> create | update | toggle_approve | delete
 */

require_once __DIR__ . '/../includes/db.php';

function ensureReviewsUserColumn(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    $cols = $pdo->query("SHOW COLUMNS FROM `reviews` LIKE 'user_id'")->fetchAll();
    if (empty($cols)) {
        $pdo->exec("ALTER TABLE `reviews` ADD COLUMN `user_id` INT UNSIGNED NULL DEFAULT NULL AFTER `id`, ADD INDEX `idx_reviews_user` (`user_id`)");
    }
}

$pdo = getDB();
ensureReviewsUserColumn($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $mine = isset($_GET['mine']) && $_GET['mine'] === '1';
    $approvedOnly = isset($_GET['approved']) && $_GET['approved'] === '1';

    if ($mine) {
        if (empty($_SESSION['user_id'])) {
            jsonResponse(['success' => false, 'message' => 'يرجى تسجيل الدخول أولاً.'], 401);
        }
        $userId = (int) $_SESSION['user_id'];
        $userName = trim((string) ($_SESSION['user_name'] ?? ''));

        if ($userName !== '') {
            $stmt = $pdo->prepare('SELECT * FROM reviews WHERE user_id = ? OR (user_id IS NULL AND customer_name = ?) ORDER BY created_at DESC');
            $stmt->execute([$userId, $userName]);
        } else {
            $stmt = $pdo->prepare('SELECT * FROM reviews WHERE user_id = ? ORDER BY created_at DESC');
            $stmt->execute([$userId]);
        }
        jsonResponse(['success' => true, 'data' => $stmt->fetchAll()]);
    }

    if ($approvedOnly) {
        $stmt = $pdo->query('SELECT * FROM reviews WHERE is_approved = 1 ORDER BY created_at DESC');
    } else {
        $stmt = $pdo->query('SELECT * FROM reviews ORDER BY created_at DESC');
    }
    jsonResponse([
        'success' => true,
        'data'    => $stmt->fetchAll(),
    ]);
}

if ($method === 'POST') {
    $input = getJsonInput();
    $action = $input['action'] ?? '';

    if ($action === 'create') {
        $userId = !empty($_SESSION['user_id']) ? (int) $_SESSION['user_id'] : null;
        $customerName = trim((string) ($input['customer_name'] ?? ($_SESSION['user_name'] ?? '')));
        $productId = !empty($input['product_id']) ? (int) $input['product_id'] : null;
        $productName = trim((string) ($input['product_name'] ?? 'عام')) ?: 'عام';
        $rating = max(1, min(5, (int) ($input['rating'] ?? 5)));
        $comment = trim((string) ($input['comment'] ?? ''));

        if ($customerName === '' || $comment === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال الاسم ونص التقييم.'], 400);
        }

        $stmt = $pdo->prepare('INSERT INTO reviews (user_id, customer_name, product_id, product_name, rating, comment, is_approved) VALUES (?, ?, ?, ?, ?, ?, 0)');
        $stmt->execute([$userId, $customerName, $productId, $productName, $rating, $comment]);
        logActivity($pdo, 'تقييم عميل جديد', "أضاف العميل {$customerName} تقييماً ({$rating}/5) على {$productName} (بانتظار الموافقة).");

        jsonResponse([
            'success' => true,
            'message' => 'شكراً لتقييمك! سيتم مراجعته ونشره في المتجر قريباً.',
            'id'      => (int) $pdo->lastInsertId(),
        ], 201);
    }

    if ($action === 'update') {
        if (empty($_SESSION['user_id'])) {
            jsonResponse(['success' => false, 'message' => 'يرجى تسجيل الدخول أولاً.'], 401);
        }
        $userId = (int) $_SESSION['user_id'];
        $userName = trim((string) ($_SESSION['user_name'] ?? ''));
        $id = (int) ($input['id'] ?? 0);
        $rating = max(1, min(5, (int) ($input['rating'] ?? 5)));
        $comment = trim((string) ($input['comment'] ?? ''));

        if ($id <= 0 || $comment === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى كتابة نص التقييم بشكل صحيح.'], 400);
        }

        $stmt = $pdo->prepare('UPDATE reviews SET user_id = ?, rating = ?, comment = ?, is_approved = 0 WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND customer_name = ?))');
        $stmt->execute([$userId, $rating, $comment, $id, $userId, $userName]);

        if ($stmt->rowCount() === 0) {
            jsonResponse(['success' => false, 'message' => 'لم يتم العثور على التقييم أو لم يتم تغيير شيء.'], 404);
        }

        logActivity($pdo, 'تعديل تقييم عميل', "قام العميل بتعديل التقييم رقم #{$id} (بانتظار المراجعة).");

        jsonResponse([
            'success' => true,
            'message' => 'تم تعديل تقييمك بنجاح، وسيتم مراجعته قبل النشر.',
        ]);
    }

    if ($action === 'toggle_approve') {
        $id = (int) ($input['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف التقييم غير صالح.'], 400);
        }
        $stmt = $pdo->prepare('UPDATE reviews SET is_approved = IF(is_approved = 1, 0, 1) WHERE id = ?');
        $stmt->execute([$id]);
        jsonResponse(['success' => true, 'message' => 'تم تحديث حالة التقييم بنجاح.']);
    }

    if ($action === 'delete') {
        $id = (int) ($input['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف التقييم غير صالح.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM reviews WHERE id = ?');
        $stmt->execute([$id]);
        logActivity($pdo, 'حذف تقييم', "تم حذف التقييم رقم #{$id}.");
        jsonResponse(['success' => true, 'message' => 'تم حذف التقييم بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);