<?php
/**
 * Vickey Store - Registered Customer & Admin Live Chat API
 * GET  /api/chat.php?role=customer (&mark_read=1)
 * GET  /api/chat.php?role=admin (&user_id=...)
 * POST /api/chat.php -> customer_send | admin_reply | mark_unread | clear_messages
 */

require_once __DIR__ . '/../includes/db.php';

function ensureChatTables(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `chat_conversations` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `session_key` VARCHAR(80) NOT NULL,
            `user_id` INT UNSIGNED NULL DEFAULT NULL,
            `customer_name` VARCHAR(150) NOT NULL DEFAULT 'عميل',
            `customer_email` VARCHAR(150) NULL DEFAULT '',
            `unread_admin` INT UNSIGNED NOT NULL DEFAULT 0,
            `unread_customer` INT UNSIGNED NOT NULL DEFAULT 0,
            `last_message` VARCHAR(255) NULL DEFAULT '',
            `last_message_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uk_chat_session` (`session_key`),
            INDEX `idx_chat_user` (`user_id`),
            INDEX `idx_chat_last` (`last_message_at`),
            CONSTRAINT `fk_chat_conv_user`
                FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
                ON DELETE SET NULL ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `chat_messages` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `conversation_id` INT UNSIGNED NOT NULL,
            `sender` ENUM('customer', 'admin') NOT NULL,
            `message` TEXT NOT NULL,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            INDEX `idx_chat_msg_conv` (`conversation_id`, `id`),
            CONSTRAINT `fk_chat_msg_conv`
                FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations` (`id`)
                ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
}

function truncatePreview(string $text, int $limit = 110): string
{
    if (function_exists('mb_substr')) {
        return mb_strlen($text, 'UTF-8') > $limit
            ? mb_substr($text, 0, $limit, 'UTF-8') . '...'
            : $text;
    }
    return strlen($text) > $limit ? substr($text, 0, $limit) . '...' : $text;
}

function getOrCreateUserConversation(PDO $pdo, array $user): array
{
    $userId = (int) $user['id'];
    $stmt = $pdo->prepare('SELECT * FROM chat_conversations WHERE user_id = ? ORDER BY id DESC LIMIT 1');
    $stmt->execute([$userId]);
    $conv = $stmt->fetch();
    if ($conv) {
        return $conv;
    }

    $sessionKey = 'user_' . $userId;
    $ins = $pdo->prepare('
        INSERT INTO chat_conversations (session_key, user_id, customer_name, customer_email, unread_admin, unread_customer, last_message, last_message_at)
        VALUES (?, ?, ?, ?, 0, 0, "", CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), customer_name = VALUES(customer_name), customer_email = VALUES(customer_email)
    ');
    $ins->execute([$sessionKey, $userId, $user['name'], $user['email'] ?? '']);

    $stmt->execute([$userId]);
    return $stmt->fetch();
}

$pdo = getDB();
ensureChatTables($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $role = $_GET['role'] ?? 'customer';

    // 1) محادثة العميل داخل صفحة login.html
    if ($role === 'customer') {
        if (empty($_SESSION['user_id'])) {
            jsonResponse(['success' => false, 'message' => 'يرجى تسجيل الدخول أولاً.'], 401);
        }

        $userId = (int) $_SESSION['user_id'];
        $markRead = isset($_GET['mark_read']) && $_GET['mark_read'] === '1';

        $stmt = $pdo->prepare('SELECT * FROM chat_conversations WHERE user_id = ? ORDER BY id DESC LIMIT 1');
        $stmt->execute([$userId]);
        $conv = $stmt->fetch();

        if (!$conv) {
            jsonResponse([
                'success'         => true,
                'conversation_id' => null,
                'unread_customer' => 0,
                'messages'        => [],
            ]);
        }

        if ($markRead && (int) $conv['unread_customer'] > 0) {
            $pdo->prepare('UPDATE chat_conversations SET unread_customer = 0 WHERE id = ?')
                ->execute([(int) $conv['id']]);
            $conv['unread_customer'] = 0;
        }

        $msgStmt = $pdo->prepare('SELECT id, sender, message, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC');
        $msgStmt->execute([(int) $conv['id']]);

        jsonResponse([
            'success'         => true,
            'conversation_id' => (int) $conv['id'],
            'unread_customer' => (int) $conv['unread_customer'],
            'messages'        => $msgStmt->fetchAll(),
        ]);
    }

    // 2) لوحة تحكم المدير: جميع العملاء المسجلين + غير المقروء والأحدث في الأعلى
    if ($role === 'admin') {
        $selectedUserId = (int) ($_GET['user_id'] ?? 0);
        $activeUser = null;
        $messages = [];

        if ($selectedUserId > 0) {
            $uStmt = $pdo->prepare('SELECT id, name, email, phone, created_at FROM users WHERE id = ? LIMIT 1');
            $uStmt->execute([$selectedUserId]);
            $activeUser = $uStmt->fetch();

            if ($activeUser) {
                $cStmt = $pdo->prepare('SELECT * FROM chat_conversations WHERE user_id = ? ORDER BY id DESC LIMIT 1');
                $cStmt->execute([$selectedUserId]);
                $conv = $cStmt->fetch();

                if ($conv) {
                    if ((int) $conv['unread_admin'] > 0) {
                        $pdo->prepare('UPDATE chat_conversations SET unread_admin = 0 WHERE id = ?')
                            ->execute([(int) $conv['id']]);
                    }
                    $mStmt = $pdo->prepare('SELECT id, sender, message, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC');
                    $mStmt->execute([(int) $conv['id']]);
                    $messages = $mStmt->fetchAll();
                }
            }
        }

        $list = $pdo->query("
            SELECT
                u.id AS user_id,
                u.name AS customer_name,
                u.email AS customer_email,
                COALESCE(u.phone, '') AS customer_phone,
                u.created_at AS joined_at,
                c.id AS conversation_id,
                COALESCE(c.unread_admin, 0) AS unread_admin,
                COALESCE(c.last_message, '') AS last_message,
                COALESCE(c.last_message_at, u.created_at) AS sort_time,
                (SELECT COUNT(*) FROM chat_messages cm WHERE cm.conversation_id = c.id) AS messages_count
            FROM users u
            LEFT JOIN chat_conversations c
                ON c.id = (
                    SELECT c2.id
                    FROM chat_conversations c2
                    WHERE c2.user_id = u.id
                    ORDER BY c2.id DESC
                    LIMIT 1
                )
            WHERE u.role = 'customer'
            ORDER BY
                (CASE WHEN COALESCE(c.unread_admin, 0) > 0 THEN 0 ELSE 1 END) ASC,
                COALESCE(c.last_message_at, u.created_at) DESC,
                u.id DESC
        ")->fetchAll();

        $totalUnreadChats = 0;
        $totalUnreadMsgs = 0;
        foreach ($list as &$row) {
            $row['user_id'] = (int) $row['user_id'];
            $row['conversation_id'] = $row['conversation_id'] ? (int) $row['conversation_id'] : null;
            $row['unread_admin'] = (int) $row['unread_admin'];
            $row['messages_count'] = (int) $row['messages_count'];
            if ($row['unread_admin'] > 0) {
                $totalUnreadChats++;
                $totalUnreadMsgs += $row['unread_admin'];
            }
        }
        unset($row);

        jsonResponse([
            'success'            => true,
            'total_unread_chats' => $totalUnreadChats,
            'total_unread_msgs'  => $totalUnreadMsgs,
            'conversations'      => $list,
            'active_user'        => $activeUser,
            'messages'           => $messages,
        ]);
    }

    jsonResponse(['success' => false, 'message' => 'طلب غير صالح.'], 400);
}

if ($method === 'POST') {
    $input = getJsonInput();
    $action = $input['action'] ?? '';

    // إرسال رسالة من العميل (من login.html فقط)
    if ($action === 'customer_send') {
        if (empty($_SESSION['user_id'])) {
            jsonResponse(['success' => false, 'message' => 'يرجى تسجيل الدخول أولاً.'], 401);
        }

        $message = trim((string) ($input['message'] ?? ''));
        if ($message === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى كتابة رسالتك أولاً.'], 400);
        }

        $uStmt = $pdo->prepare('SELECT id, name, email FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([(int) $_SESSION['user_id']]);
        $user = $uStmt->fetch();
        if (!$user) {
            jsonResponse(['success' => false, 'message' => 'الحساب غير موجود.'], 404);
        }

        $conv = getOrCreateUserConversation($pdo, $user);
        $convId = (int) $conv['id'];

        $pdo->prepare("INSERT INTO chat_messages (conversation_id, sender, message) VALUES (?, 'customer', ?)")
            ->execute([$convId, $message]);

        $pdo->prepare('
            UPDATE chat_conversations
            SET customer_name = ?, customer_email = ?, unread_admin = unread_admin + 1, last_message = ?, last_message_at = CURRENT_TIMESTAMP
            WHERE id = ?
        ')->execute([$user['name'], $user['email'] ?? '', truncatePreview($message), $convId]);

        jsonResponse(['success' => true, 'conversation_id' => $convId], 201);
    }

    // رد المدير على أي عميل (حتى لو لم يبدأ العميل محادثة بعد)
    if ($action === 'admin_reply') {
        $userId = (int) ($input['user_id'] ?? 0);
        $message = trim((string) ($input['message'] ?? ''));

        if ($userId <= 0 || $message === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى اختيار عميل وكتابة الرد.'], 400);
        }

        $uStmt = $pdo->prepare('SELECT id, name, email FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$userId]);
        $user = $uStmt->fetch();
        if (!$user) {
            jsonResponse(['success' => false, 'message' => 'العميل غير موجود.'], 404);
        }

        $conv = getOrCreateUserConversation($pdo, $user);
        $convId = (int) $conv['id'];

        $pdo->prepare("INSERT INTO chat_messages (conversation_id, sender, message) VALUES (?, 'admin', ?)")
            ->execute([$convId, $message]);

        $pdo->prepare('
            UPDATE chat_conversations
            SET unread_admin = 0, unread_customer = unread_customer + 1, last_message = ?, last_message_at = CURRENT_TIMESTAMP
            WHERE id = ?
        ')->execute(['رد الإدارة: ' . truncatePreview($message, 90), $convId]);

        jsonResponse(['success' => true, 'conversation_id' => $convId], 201);
    }

    // تمييز المحادثة كغير مقروءة (تعود للأعلى باللون الأحمر)
    if ($action === 'mark_unread') {
        $userId = (int) ($input['user_id'] ?? 0);
        if ($userId <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف العميل غير صالح.'], 400);
        }
        $uStmt = $pdo->prepare('SELECT id, name, email FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$userId]);
        $user = $uStmt->fetch();
        if (!$user) {
            jsonResponse(['success' => false, 'message' => 'العميل غير موجود.'], 404);
        }

        $conv = getOrCreateUserConversation($pdo, $user);
        $pdo->prepare('UPDATE chat_conversations SET unread_admin = GREATEST(unread_admin, 1) WHERE id = ?')
            ->execute([(int) $conv['id']]);

        jsonResponse(['success' => true, 'message' => 'تم تمييز المحادثة كغير مقروءة.']);
    }

    // مسح رسائل المحادثة مع بقاء العميل في القائمة
    if ($action === 'clear_messages') {
        $userId = (int) ($input['user_id'] ?? 0);
        if ($userId <= 0) {
            jsonResponse(['success' => false, 'message' => 'معرف العميل غير صالح.'], 400);
        }
        $pdo->prepare('DELETE FROM chat_conversations WHERE user_id = ?')->execute([$userId]);
        jsonResponse(['success' => true, 'message' => 'تم مسح سجل المحادثة بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);