<?php
/**
 * Vickey Store - Contact Messages & Newsletter API
 * POST /api/contact.php -> type: contact | newsletter
 */

require_once __DIR__ . '/../includes/db.php';

$pdo = getDB();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['success' => false, 'message' => 'طريقة الطلب غير مدعومة.'], 405);
}

$input = getJsonInput();
$type = $input['type'] ?? 'contact';

if ($type === 'newsletter') {
    $email = strtolower(trim((string) ($input['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        jsonResponse(['success' => false, 'message' => 'يرجى إدخال بريد إلكتروني صحيح.'], 400);
    }
    $stmt = $pdo->prepare('INSERT IGNORE INTO newsletter_subscribers (email) VALUES (?)');
    $stmt->execute([$email]);
    jsonResponse(['success' => true, 'message' => 'تم الاشتراك في النشرة البريدية بنجاح!']);
}

$name = trim((string) ($input['name'] ?? ''));
$email = trim((string) ($input['email'] ?? ''));
$phone = trim((string) ($input['phone'] ?? ''));
$message = trim((string) ($input['message'] ?? ''));

if ($name === '' || $email === '' || $message === '') {
    jsonResponse(['success' => false, 'message' => 'يرجى ملء الاسم والبريد الإلكتروني والرسالة.'], 400);
}

$stmt = $pdo->prepare('INSERT INTO contact_messages (name, email, phone, message) VALUES (?, ?, ?, ?)');
$stmt->execute([$name, $email, $phone, $message]);
logActivity($pdo, 'رسالة تواصل جديدة', "أرسل {$name} رسالة عبر نموذج تواصل معنا.");

jsonResponse(['success' => true, 'message' => 'تم إرسال رسالتك بنجاح، سنتواصل معك قريباً.'], 201);
