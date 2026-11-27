<?php
/**
 * Vickey Store - Global Configuration (XAMPP / MySQL)
 */

define('DB_HOST', '127.0.0.1');
define('DB_PORT', '3306');
define('DB_NAME', 'vickey_store');
define('DB_USER', 'root');
define('DB_PASS', '');
define('DB_CHARSET', 'utf8mb4');

define('BASE_PATH', dirname(__DIR__));
define('UPLOAD_DIR', BASE_PATH . DIRECTORY_SEPARATOR . 'uploads');
define('MAX_IMAGE_SIZE', 8 * 1024 * 1024); // 8 MB
define('DEFAULT_PRODUCT_IMAGE', 'images/cheese3.jpeg');

date_default_timezone_set('Africa/Cairo');

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'lifetime' => 60 * 60 * 24 * 7,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}
