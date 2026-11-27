<?php
/**
 * Vickey Store - Customer Authentication API
 * Actions: me (GET), register (POST), login (POST), logout (POST)
 */

require_once __DIR__ . '/../includes/db.php';

function ensureUsersAddressColumn(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    $cols = $pdo->query("SHOW COLUMNS FROM `users` LIKE 'address'")->fetchAll();
    if (empty($cols)) {
        $pdo->exec("ALTER TABLE `users` ADD COLUMN `address` VARCHAR(255) NULL DEFAULT '' AFTER `phone`");
    }
}

$pdo = getDB();
ensureUsersAddressColumn($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $action = $_GET['action'] ?? 'me';
    if ($action === 'me') {
        if (!empty($_SESSION['user_id'])) {
            $stmt = $pdo->prepare('SELECT id, name, email, phone, address, role, created_at FROM users WHERE id = ? LIMIT 1');
            $stmt->execute([$_SESSION['user_id']]);
            $user = $stmt->fetch();
            if ($user) {
                jsonResponse([
                    'success'       => true,
                    'authenticated' => true,
                    'user'          => $user,
                ]);
            }
        }
        jsonResponse([
            'success'       => true,
            'authenticated' => false,
            'user'          => null,
        ]);
    }
    jsonResponse(['success' => false, 'message' => 'طلب غير صالح'], 400);
}

if ($method === 'POST') {
    $input = getJsonInput();
    $action = $input['action'] ?? '';

    if ($action === 'register') {
        $name = trim((string) ($input['name'] ?? ''));
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $phone = trim((string) ($input['phone'] ?? ''));
        $address = trim((string) ($input['address'] ?? ''));
        $password = (string) ($input['password'] ?? '');
        $confirm = (string) ($input['confirm_password'] ?? $password);

        if ($name === '' || $email === '' || $password === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال الاسم والبريد الإلكتروني وكلمة المرور.'], 400);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            jsonResponse(['success' => false, 'message' => 'صيغة البريد الإلكتروني غير صحيحة.'], 400);
        }
        if (strlen($password) < 6) {
            jsonResponse(['success' => false, 'message' => 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.'], 400);
        }
        if ($password !== $confirm) {
            jsonResponse(['success' => false, 'message' => 'كلمتا المرور غير متطابقتين.'], 400);
        }

        $exists = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
        $exists->execute([$email]);
        if ($exists->fetch()) {
            jsonResponse(['success' => false, 'message' => 'هذا البريد الإلكتروني مسجل بالفعل.'], 409);
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare('INSERT INTO users (name, email, phone, address, password_hash) VALUES (?, ?, ?, ?, ?)');
        $stmt->execute([$name, $email, $phone, $address, $hash]);
        $userId = (int) $pdo->lastInsertId();

        $_SESSION['user_id'] = $userId;
        $_SESSION['user_name'] = $name;
        $_SESSION['user_email'] = $email;

        logActivity($pdo, 'عميل جديد', "تم تسجيل حساب جديد باسم {$name} ({$email}).");

        jsonResponse([
            'success' => true,
            'message' => 'تم إنشاء الحساب بنجاح.',
            'user'    => [
                'id'      => $userId,
                'name'    => $name,
                'email'   => $email,
                'phone'   => $phone,
                'address' => $address,
                'role'    => 'customer',
            ],
        ], 201);
    }

    if ($action === 'login') {
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $password = (string) ($input['password'] ?? '');

        if ($email === '' || $password === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال البريد الإلكتروني وكلمة المرور.'], 400);
        }

        $stmt = $pdo->prepare('SELECT id, name, email, phone, address, password_hash, role FROM users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password_hash'])) {
            jsonResponse(['success' => false, 'message' => 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'], 401);
        }

        $_SESSION['user_id'] = (int) $user['id'];
        $_SESSION['user_name'] = $user['name'];
        $_SESSION['user_email'] = $user['email'];

        unset($user['password_hash']);

        jsonResponse([
            'success' => true,
            'message' => 'تم تسجيل الدخول بنجاح.',
            'user'    => $user,
        ]);
    }

    if ($action === 'update_profile') {
        if (empty($_SESSION['user_id'])) {
            jsonResponse(['success' => false, 'message' => 'يرجى تسجيل الدخول أولاً.'], 401);
        }

        $userId = (int) $_SESSION['user_id'];
        $name = trim((string) ($input['name'] ?? ''));
        $phone = trim((string) ($input['phone'] ?? ''));
        $address = trim((string) ($input['address'] ?? ''));

        if ($name === '') {
            jsonResponse(['success' => false, 'message' => 'يرجى إدخال الاسم بالكامل.'], 400);
        }

        $stmt = $pdo->prepare('UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?');
        $stmt->execute([$name, $phone, $address, $userId]);

        $_SESSION['user_name'] = $name;

        $uStmt = $pdo->prepare('SELECT id, name, email, phone, address, role, created_at FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$userId]);
        $updatedUser = $uStmt->fetch();

        jsonResponse([
            'success' => true,
            'message' => 'تم تحديث بياناتك وعنوانك بنجاح.',
            'user'    => $updatedUser,
        ]);
    }

    if ($action === 'logout') {
        $_SESSION = [];
        session_unset();
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires'  => time() - 42000,
                'path'     => $params['path'] ?: '/',
                'domain'   => $params['domain'] ?? '',
                'secure'   => (bool) ($params['secure'] ?? false),
                'httponly' => (bool) ($params['httponly'] ?? true),
                'samesite' => $params['samesite'] ?? 'Lax',
            ]);
        }
        session_destroy();
        jsonResponse(['success' => true, 'message' => 'تم تسجيل الخروج بنجاح.']);
    }

    jsonResponse(['success' => false, 'message' => 'إجراء غير معروف.'], 400);
}

jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);