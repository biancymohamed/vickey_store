<?php
/**
 * Vickey Store - Orders & Sales API (Concurrency-Safe with InnoDB Row Locking)
 * GET  /api/orders.php          -> All orders + items + sales summary (Dashboard)
 * GET  /api/orders.php?mine=1   -> Current logged-in customer's orders (login.html)
 * POST /api/orders.php          -> create (FOR UPDATE lock) | update_status | delete
 */

require_once __DIR__ . '/../includes/db.php';

function ensureOrderSchemaReady(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    $userCols = $pdo->query("SHOW COLUMNS FROM `users` LIKE 'address'")->fetchAll();
    if (empty($userCols)) {
        $pdo->exec("ALTER TABLE `users` ADD COLUMN `address` VARCHAR(255) NULL DEFAULT '' AFTER `phone`");
    }
    $orderCols = $pdo->query("SHOW COLUMNS FROM `orders` LIKE 'user_id'")->fetchAll();
    if (empty($orderCols)) {
        $pdo->exec("ALTER TABLE `orders` ADD COLUMN `user_id` INT UNSIGNED NULL DEFAULT NULL AFTER `order_code`, ADD INDEX `idx_orders_user` (`user_id`)");
    }
}

$pdo = getDB();
ensureOrderSchemaReady($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $mine = isset($_GET['mine']) && $_GET['mine'] === '1';

    if ($mine) {
        if (empty($_SESSION['user_id'])) {
            jsonResponse(['success' => false, 'message' => 'يرجى تسجيل الدخول أولاً.'], 401);
        }
        $userId = (int) $_SESSION['user_id'];
        $uStmt = $pdo->prepare('SELECT phone FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$userId]);
        $userRow = $uStmt->fetch();
        $userPhone = trim((string) ($userRow['phone'] ?? ''));

        if ($userPhone !== '') {
            $stmt = $pdo->prepare('SELECT * FROM orders WHERE user_id = ? OR (user_id IS NULL AND customer_phone = ?) ORDER BY created_at DESC');
            $stmt->execute([$userId, $userPhone]);
        } else {
            $stmt = $pdo->prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC');
            $stmt->execute([$userId]);
        }
        $orders = $stmt->fetchAll();
    } else {
        $stmt = $pdo->query('SELECT * FROM orders ORDER BY created_at DESC');
        $orders = $stmt->fetchAll();
    }

    if ($orders) {
        $ids = array_column($orders, 'id');
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $itemStmt = $pdo->prepare("SELECT * FROM order_items WHERE order_id IN ($placeholders) ORDER BY id ASC");
        $itemStmt->execute($ids);
        $itemsByOrder = [];
        foreach ($itemStmt->fetchAll() as $item) {
            $itemsByOrder[$item['order_id']][] = $item;
        }
        foreach ($orders as &$order) {
            $order['items'] = $itemsByOrder[$order['id']] ?? [];
        }
        unset($order);
    }

    $summaryRow = $pdo->query("
        SELECT
            COALESCE(SUM(CASE WHEN status <> 'ملغي' THEN total_amount ELSE 0 END), 0) AS total_sales,
            COALESCE(SUM(CASE WHEN status <> 'ملغي' AND MONTH(created_at) = MONTH(CURDATE()) AND YEAR(created_at) = YEAR(CURDATE()) THEN total_amount ELSE 0 END), 0) AS month_sales,
            COALESCE(AVG(CASE WHEN status <> 'ملغي' THEN total_amount ELSE NULL END), 0) AS avg_order_value
        FROM orders
    ")->fetch();

    jsonResponse([
        'success' => true,
        'data'    => $orders,
        'summary' => [
            'total_sales'     => round((float) ($summaryRow['total_sales'] ?? 0), 2),
            'month_sales'     => round((float) ($summaryRow['month_sales'] ?? 0), 2),
            'avg_order_value' => round((float) ($summaryRow['avg_order_value'] ?? 0), 2),
        ],
    ]);
}

if ($method === 'POST') {
    $input = getJsonInput();
    $action = $input['action'] ?? '';

    if ($action === 'create') {
        if (empty($_SESSION['user_id'])) {
            jsonResponse([
                'success'       => false,
                'auth_required' => true,
                'message'       => 'يرجى تسجيل الدخول أولاً لإتمام الطلب.',
            ], 401);
        }

        $userId = (int) $_SESSION['user_id'];
        $customerName = trim((string) ($input['customer_name'] ?? ''));
        $customerPhone = trim((string) ($input['customer_phone'] ?? ''));
        $customerAddress = trim((string) ($input['customer_address'] ?? ''));
        $notes = trim((string) ($input['notes'] ?? ''));
        $items = $input['items'] ?? [];

        if ($customerName === '' || $customerPhone === '' || $customerAddress === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال اسم العميل ورقم الهاتف والعنوان بالتفصيل.'], 400);
        }
        if (!is_array($items) || count($items) === 0) {
            jsonResponse(['success' => false, 'message' => 'سلة المشتريات فارغة.'], 400);
        }

        $totalAmount = 0.0;
        $preparedItems = [];
        $requestedByProduct = [];

        foreach ($items as $item) {
            $name = trim((string) ($item['name'] ?? ''));
            $unitPrice = max(0.0, (float) ($item['price'] ?? 0));
            $qty = max(1, (int) ($item['quantity'] ?? 1));
            $productId = !empty($item['product_id']) ? (int) $item['product_id'] : null;
            if ($name === '') {
                continue;
            }
            $subtotal = round($unitPrice * $qty, 2);
            $totalAmount += $subtotal;
            $preparedItems[] = [
                'product_id'   => $productId,
                'product_name' => $name,
                'unit_price'   => $unitPrice,
                'quantity'     => $qty,
                'subtotal'     => $subtotal,
            ];
            if ($productId !== null) {
                $requestedByProduct[$productId] = ($requestedByProduct[$productId] ?? 0) + $qty;
            }
        }

        if (empty($preparedItems)) {
            jsonResponse(['success' => false, 'message' => 'لا توجد عناصر صالحة في الطلب.'], 400);
        }

        // ترتيب أرقام المنتجات تصاعدياً قبل القفل لمنع حدوث Deadlock بين طلبين متزامنين
        ksort($requestedByProduct, SORT_NUMERIC);

        $pdo->beginTransaction();
        try {
            // قفل صفوف المنتجات المطلوبة حتى انتهاء هذه المعاملة (Pessimistic Locking)
            $lockStmt = $pdo->prepare('SELECT id, name, quantity FROM products WHERE id = ? FOR UPDATE');
            $conflicts = [];

            foreach ($requestedByProduct as $pid => $reqQty) {
                $lockStmt->execute([$pid]);
                $prod = $lockStmt->fetch();

                if (!$prod) {
                    $conflicts[] = [
                        'product_id' => $pid,
                        'name'       => 'منتج غير متوفر',
                        'available'  => 0,
                    ];
                } elseif ((int) $prod['quantity'] < $reqQty) {
                    $conflicts[] = [
                        'product_id' => $pid,
                        'name'       => $prod['name'],
                        'available'  => max(0, (int) $prod['quantity']),
                    ];
                }
            }

            if (!empty($conflicts)) {
                $pdo->rollBack();
                $first = $conflicts[0];
                $msg = $first['available'] === 0
                    ? "عذراً، نفدت كمية ({$first['name']}) للتو بسبب طلب آخر. تم تحديث سلتك تلقائياً."
                    : "عذراً، المتبقي من ({$first['name']}) الآن هو ({$first['available']}) فقط بسبب طلب آخر. تم تعديل الكمية في سلتك، اضغط تأكيد للمتابعة.";

                jsonResponse([
                    'success'         => false,
                    'stock_conflict'  => true,
                    'stock_conflicts' => $conflicts,
                    'message'         => $msg,
                ], 409);
            }

            // خصم المخزون بشكل ذري (Atomic) ومضمون
            $deductStmt = $pdo->prepare('UPDATE products SET quantity = quantity - ? WHERE id = ? AND quantity >= ?');
            foreach ($requestedByProduct as $pid => $reqQty) {
                $deductStmt->execute([$reqQty, $pid, $reqQty]);
                if ($deductStmt->rowCount() === 0) {
                    $pdo->rollBack();
                    jsonResponse([
                        'success'        => false,
                        'stock_conflict' => true,
                        'message'        => 'تغيرت الكمية المتاحة للتو بسبب طلب آخر، يرجى المحاولة مرة أخرى.',
                    ], 409);
                }
            }

            $orderCode = 'VK-' . random_int(1000, 9999);
            $stmt = $pdo->prepare('INSERT INTO orders (order_code, user_id, customer_name, customer_phone, customer_address, notes, total_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $stmt->execute([$orderCode, $userId, $customerName, $customerPhone, $customerAddress, $notes, round($totalAmount, 2), 'قيد الانتظار']);
            $orderId = (int) $pdo->lastInsertId();

            $itemStmt = $pdo->prepare('INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, subtotal) VALUES (?, ?, ?, ?, ?, ?)');
            foreach ($preparedItems as $pi) {
                $itemStmt->execute([$orderId, $pi['product_id'], $pi['product_name'], $pi['unit_price'], $pi['quantity'], $pi['subtotal']]);
            }

            $saveUserStmt = $pdo->prepare('UPDATE users SET address = ?, phone = ? WHERE id = ?');
            $saveUserStmt->execute([$customerAddress, $customerPhone, $userId]);

            $pdo->commit();

            logActivity($pdo, "طلب جديد #{$orderCode}", "تم استلام طلب جديد من العميل {$customerName} بقيمة " . round($totalAmount, 2) . " EGP.");

            jsonResponse([
                'success'    => true,
                'message'    => "تم استلام طلبك بنجاح! رقم الطلب: {$orderCode}",
                'order_id'   => $orderId,
                'order_code' => $orderCode,
                'saved_user' => [
                    'phone'   => $customerPhone,
                    'address' => $customerAddress,
                ],
            ], 201);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            jsonResponse(['success' => false, 'message' => 'حدث خطأ أثناء حفظ الطلب، يرجى المحاولة مجدداً.'], 500);
        }
    }

    if ($action === 'update_status') {
        $id = (int) ($input['id'] ?? 0);
        $status = trim((string) ($input['status'] ?? ''));
        $allowed = ['قيد الانتظار', 'قيد التجهيز', 'تم التوصيل', 'ملغي'];

        if ($id <= 0 || !in_array($status, $allowed, true)) {
            jsonResponse(['success' => false, 'message' => 'بيانات تحديث الحالة غير صالحة.'], 400);
        }

        $stmt = $pdo->prepare('UPDATE orders SET status = ? WHERE id = ?');
        $stmt->execute([$status, $id]);
        logActivity($pdo, 'تحديث حالة طلب', "تم تغيير حالة الطلب رقم #{$id} إلى ({$status}).");

        jsonResponse(['success' => true, 'message' => 'تم تحديث حالة الطلب بنجاح.']);
    }

    if ($action === 'delete') {
        $id = (int) ($input['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف الطلب غير صالح.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM orders WHERE id = ?');
        $stmt->execute([$id]);
        logActivity($pdo, 'حذف طلب', "تم حذف الطلب رقم #{$id}.");
        jsonResponse(['success' => true, 'message' => 'تم حذف الطلب بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);