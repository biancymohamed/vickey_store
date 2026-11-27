<?php
/**
 * Vickey Store - Products & Inventory API
 * GET  /api/products.php (?category=...)
 * POST /api/products.php -> create | update | update_stock | delete
 */

require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/ImageOptimizer.php';

function ensureProductsMinQtyColumn(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    $cols = $pdo->query("SHOW COLUMNS FROM `products` LIKE 'min_quantity'")->fetchAll();
    if (empty($cols)) {
        $pdo->exec("ALTER TABLE `products` ADD COLUMN `min_quantity` INT NOT NULL DEFAULT 5 AFTER `quantity`");
    }
}

function computeInventoryStatus(int $quantity, int $minQty = 5): string
{
    if ($quantity <= 0) {
        return 'نفد المخزون';
    }
    if ($quantity <= $minQty) {
        return 'كمية منخفضة';
    }
    return 'متوفر';
}

$pdo = getDB();
ensureProductsMinQtyColumn($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $category = trim((string) ($_GET['category'] ?? ''));
    if ($category !== '') {
        $stmt = $pdo->prepare('SELECT * FROM products WHERE category = ? ORDER BY id DESC');
        $stmt->execute([$category]);
    } else {
        $stmt = $pdo->query('SELECT * FROM products ORDER BY id DESC');
    }
    $rows = $stmt->fetchAll();
    foreach ($rows as &$row) {
        $row['id'] = (int) $row['id'];
        $row['price'] = (float) $row['price'];
        $row['quantity'] = (int) $row['quantity'];
        $row['min_quantity'] = max(0, (int) ($row['min_quantity'] ?? 5));
        $row['image_path'] = $row['image_path'] ?: DEFAULT_PRODUCT_IMAGE;
        $row['status'] = computeInventoryStatus($row['quantity'], $row['min_quantity']);
    }
    unset($row);

    jsonResponse(['success' => true, 'data' => $rows]);
}

if ($method === 'POST') {
    $isMultipart = !empty($_POST) || !empty($_FILES);
    $input = $isMultipart ? $_POST : getJsonInput();
    $action = $input['action'] ?? '';

    if ($action === 'create') {
        $name = trim((string) ($input['name'] ?? ''));
        $category = trim((string) ($input['category'] ?? 'جبن'));
        $price = (float) ($input['price'] ?? 0);
        $quantity = max(0, (int) ($input['quantity'] ?? 0));
        $minQty = isset($input['min_quantity']) ? max(0, (int) $input['min_quantity']) : 5;
        $description = trim((string) ($input['description'] ?? ''));

        if ($name === '' || $price <= 0) {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال اسم المنتج وسعر صحيح.'], 400);
        }

        $imagePath = DEFAULT_PRODUCT_IMAGE;
        $imageStats = null;
        if (!empty($_FILES['image']) && ($_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            try {
                $imageStats = ImageOptimizer::processUpload($_FILES['image'], 'products');
                $imagePath = $imageStats['path'];
            } catch (Throwable $e) {
                jsonResponse(['success' => false, 'message' => $e->getMessage()], 400);
            }
        }

        $stmt = $pdo->prepare('INSERT INTO products (name, category, price, quantity, min_quantity, image_path, description) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$name, $category, $price, $quantity, $minQty, $imagePath, $description]);
        $newId = (int) $pdo->lastInsertId();

        logActivity($pdo, 'إضافة منتج جديد', "تم إضافة المنتج ({$name}) بسعر {$price} EGP وكمية {$quantity}.");

        jsonResponse([
            'success'     => true,
            'message'     => 'تم إضافة المنتج بنجاح.',
            'id'          => $newId,
            'image_stats' => $imageStats,
        ], 201);
    }

    if ($action === 'update') {
        $id = (int) ($input['id'] ?? 0);
        $name = trim((string) ($input['name'] ?? ''));
        $category = trim((string) ($input['category'] ?? 'جبن'));
        $price = (float) ($input['price'] ?? 0);
        $quantity = max(0, (int) ($input['quantity'] ?? 0));
        $description = trim((string) ($input['description'] ?? ''));

        if ($id <= 0 || $name === '' || $price <= 0) {
            jsonResponse(['success' => false, 'message' => 'بيانات تعديل المنتج غير مكتملة.'], 400);
        }

        $imageStats = null;
        if (!empty($_FILES['image']) && ($_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            try {
                $imageStats = ImageOptimizer::processUpload($_FILES['image'], 'products');
                $stmt = $pdo->prepare('UPDATE products SET name = ?, category = ?, price = ?, quantity = ?, description = ?, image_path = ? WHERE id = ?');
                $stmt->execute([$name, $category, $price, $quantity, $description, $imageStats['path'], $id]);
            } catch (Throwable $e) {
                jsonResponse(['success' => false, 'message' => $e->getMessage()], 400);
            }
        } else {
            $stmt = $pdo->prepare('UPDATE products SET name = ?, category = ?, price = ?, quantity = ?, description = ? WHERE id = ?');
            $stmt->execute([$name, $category, $price, $quantity, $description, $id]);
        }

        logActivity($pdo, 'تعديل منتج', "تم تحديث بيانات المنتج ({$name}).");

        jsonResponse([
            'success'     => true,
            'message'     => 'تم تحديث بيانات المنتج بنجاح.',
            'image_stats' => $imageStats,
        ]);
    }

    if ($action === 'update_stock') {
        $id = (int) ($input['id'] ?? 0);
        $quantity = (int) ($input['quantity'] ?? -1);
        $hasMinQty = array_key_exists('min_quantity', $input);
        $minQty = $hasMinQty ? max(0, (int) $input['min_quantity']) : null;

        if ($id <= 0 || $quantity < 0) {
            jsonResponse(['success' => false, 'message' => 'بيانات الكمية غير صالحة.'], 400);
        }

        $pStmt = $pdo->prepare('SELECT name, min_quantity FROM products WHERE id = ? LIMIT 1');
        $pStmt->execute([$id]);
        $prod = $pStmt->fetch();
        if (!$prod) {
            jsonResponse(['success' => false, 'message' => 'المنتج غير موجود.'], 404);
        }

        $finalMinQty = $minQty !== null ? $minQty : max(0, (int) ($prod['min_quantity'] ?? 5));

        $stmt = $pdo->prepare('UPDATE products SET quantity = ?, min_quantity = ? WHERE id = ?');
        $stmt->execute([$quantity, $finalMinQty, $id]);

        logActivity($pdo, 'تحديث المخزون', "تم تعديل مخزون ({$prod['name']}) إلى {$quantity} (الحد الأدنى: {$finalMinQty}).");

        jsonResponse([
            'success'      => true,
            'message'      => 'تم تحديث المخزون بنجاح.',
            'quantity'     => $quantity,
            'min_quantity' => $finalMinQty,
            'status'       => computeInventoryStatus($quantity, $finalMinQty),
        ]);
    }

    if ($action === 'delete') {
        $id = (int) ($input['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف المنتج غير صالح.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM products WHERE id = ?');
        $stmt->execute([$id]);
        logActivity($pdo, 'حذف منتج', "تم حذف المنتج رقم #{$id}.");
        jsonResponse(['success' => true, 'message' => 'تم حذف المنتج بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);