<?php
/**
 * Vickey Store - Store Settings API
 * GET  /api/store.php
 * POST /api/store.php (multipart/form-data)
 */

require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/ImageOptimizer.php';

$pdo = getDB();
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $row = $pdo->query('SELECT * FROM store_settings WHERE id = 1 LIMIT 1')->fetch();
    jsonResponse(['success' => true, 'data' => $row ?: null]);
}

if ($method === 'POST') {
    $storeName = trim((string) ($_POST['storeName'] ?? 'Vickey Store'));
    $phone = trim((string) ($_POST['phone'] ?? ''));
    $email = trim((string) ($_POST['email'] ?? ''));
    $address = trim((string) ($_POST['address'] ?? ''));
    $whatsapp = trim((string) ($_POST['whatsapp'] ?? ''));
    $workingHours = trim((string) ($_POST['workingHours'] ?? ''));
    $description = trim((string) ($_POST['description'] ?? ''));

    if ($storeName === '' || $phone === '' || $email === '') {
        jsonResponse(['success' => false, 'message' => 'يرجى إدخال اسم المتجر ورقم الهاتف والبريد الإلكتروني.'], 400);
    }

    $imageStats = null;
    $logoPath = null;
    if (!empty($_FILES['logo']) && ($_FILES['logo']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
        try {
            $imageStats = ImageOptimizer::processUpload($_FILES['logo'], 'store', 600, 85);
            $logoPath = $imageStats['path'];
        } catch (Throwable $e) {
            jsonResponse(['success' => false, 'message' => $e->getMessage()], 400);
        }
    }

    if ($logoPath !== null) {
        $stmt = $pdo->prepare('
            INSERT INTO store_settings (id, store_name, phone, email, address, whatsapp, working_hours, description, logo_path)
            VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                store_name = VALUES(store_name),
                phone = VALUES(phone),
                email = VALUES(email),
                address = VALUES(address),
                whatsapp = VALUES(whatsapp),
                working_hours = VALUES(working_hours),
                description = VALUES(description),
                logo_path = VALUES(logo_path)
        ');
        $stmt->execute([$storeName, $phone, $email, $address, $whatsapp, $workingHours, $description, $logoPath]);
    } else {
        $stmt = $pdo->prepare('
            INSERT INTO store_settings (id, store_name, phone, email, address, whatsapp, working_hours, description)
            VALUES (1, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                store_name = VALUES(store_name),
                phone = VALUES(phone),
                email = VALUES(email),
                address = VALUES(address),
                whatsapp = VALUES(whatsapp),
                working_hours = VALUES(working_hours),
                description = VALUES(description)
        ');
        $stmt->execute([$storeName, $phone, $email, $address, $whatsapp, $workingHours, $description]);
    }

    logActivity($pdo, 'تحديث بيانات المتجر', "تم تحديث إعدادات وبيانات ({$storeName}).");

    jsonResponse([
        'success'     => true,
        'message'     => 'تم حفظ بيانات المتجر بنجاح.',
        'image_stats' => $imageStats,
    ]);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);
