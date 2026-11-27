<?php
require_once __DIR__ . '/config.php';

// منع المتصفح من تخزين الصفحة في الكاش أو عرضها بزر الرجوع
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');

// التحقق الحقيقي من وجود جلسة مسجلة على السيرفر
if (empty($_SESSION['user_id'])) {
    $isDirect = str_contains($_SERVER['REQUEST_URI'] ?? '', '/includes/');
    header('Location: ' . ($isDirect ? '../account.html' : 'account.html'), true, 302);
    exit;
}

header('Content-Type: text/html; charset=utf-8');
readfile(dirname(__DIR__) . '/login.html');