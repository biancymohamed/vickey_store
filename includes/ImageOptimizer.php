<?php
/**
 * Vickey Store - Image Upload & Automatic Compression Optimizer
 */

require_once __DIR__ . '/config.php';

class ImageOptimizer
{
    private const ALLOWED_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
    ];

    /**
     * Save and compress an uploaded image into uploads/{subdir}/
     *
     * @param array  $file       Element from $_FILES
     * @param string $subdir     Subdirectory under uploads/ (products|offers|store)
     * @param int    $maxWidth   Max width in pixels
     * @param int    $quality    Output compression quality (1-100)
     * @return array             ['path', 'original_size', 'compressed_size', 'saved_percent']
     */
    public static function processUpload(
        array $file,
        string $subdir = 'products',
        int $maxWidth = 1200,
        int $quality = 80
    ): array {
        if (!isset($file['error']) || $file['error'] !== UPLOAD_ERR_OK) {
            throw new RuntimeException('فشل رفع الصورة. يرجى المحاولة مرة أخرى.');
        }

        if (($file['size'] ?? 0) > MAX_IMAGE_SIZE) {
            throw new RuntimeException('حجم الصورة كبير جداً (الحد الأقصى 8 ميجابايت).');
        }

        $tmpPath = $file['tmp_name'];
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($tmpPath);

        if (!isset(self::ALLOWED_MIMES[$mime])) {
            throw new RuntimeException('صيغة الصورة غير مدعومة. الصيغ المسموحة: JPG, PNG, WebP, GIF.');
        }

        $subdir = preg_replace('/[^a-zA-Z0-9_-]/', '', $subdir) ?: 'products';
        $targetDir = UPLOAD_DIR . DIRECTORY_SEPARATOR . $subdir;
        if (!is_dir($targetDir) && !mkdir($targetDir, 0755, true)) {
            throw new RuntimeException('تعذر إنشاء مجلد حفظ الصور.');
        }

        $originalSize = filesize($tmpPath) ?: (int) $file['size'];
        $baseName = $subdir . '_' . date('Ymd_His') . '_' . bin2hex(random_bytes(4));

        $canUseGd = extension_loaded('gd') && $mime !== 'image/gif';

        if ($canUseGd) {
            $src = self::createImageResource($tmpPath, $mime);
            if ($src !== null) {
                $srcW = imagesx($src);
                $srcH = imagesy($src);

                if ($srcW > $maxWidth) {
                    $newW = $maxWidth;
                    $newH = (int) round(($srcH / $srcW) * $newW);
                } else {
                    $newW = $srcW;
                    $newH = $srcH;
                }

                $dst = imagecreatetruecolor($newW, $newH);
                if ($mime === 'image/png' || $mime === 'image/webp') {
                    imagealphablending($dst, false);
                    imagesavealpha($dst, true);
                    $transparent = imagecolorallocatealpha($dst, 255, 255, 255, 127);
                    imagefilledrectangle($dst, 0, 0, $newW, $newH, $transparent);
                }

                imagecopyresampled($dst, $src, 0, 0, 0, 0, $newW, $newH, $srcW, $srcH);

                if (function_exists('imagewebp')) {
                    $filename = $baseName . '.webp';
                    $destPath = $targetDir . DIRECTORY_SEPARATOR . $filename;
                    imagewebp($dst, $destPath, $quality);
                } elseif ($mime === 'image/png') {
                    $filename = $baseName . '.png';
                    $destPath = $targetDir . DIRECTORY_SEPARATOR . $filename;
                    imagepng($dst, $destPath, 7);
                } else {
                    $filename = $baseName . '.jpg';
                    $destPath = $targetDir . DIRECTORY_SEPARATOR . $filename;
                    imagejpeg($dst, $destPath, $quality);
                }

                imagedestroy($src);
                imagedestroy($dst);

                $compressedSize = filesize($destPath) ?: $originalSize;
                $savedPercent = $originalSize > 0
                    ? max(0, (int) round((1 - ($compressedSize / $originalSize)) * 100))
                    : 0;

                return [
                    'path'            => 'uploads/' . $subdir . '/' . $filename,
                    'original_size'   => $originalSize,
                    'compressed_size' => $compressedSize,
                    'saved_percent'   => $savedPercent,
                ];
            }
        }

        // Fallback: move file directly if GD is unavailable
        $ext = self::ALLOWED_MIMES[$mime];
        $filename = $baseName . '.' . $ext;
        $destPath = $targetDir . DIRECTORY_SEPARATOR . $filename;
        if (!move_uploaded_file($tmpPath, $destPath)) {
            throw new RuntimeException('تعذر حفظ الصورة على الخادم.');
        }

        $finalSize = filesize($destPath) ?: $originalSize;
        return [
            'path'            => 'uploads/' . $subdir . '/' . $filename,
            'original_size'   => $originalSize,
            'compressed_size' => $finalSize,
            'saved_percent'   => 0,
        ];
    }

    private static function createImageResource(string $path, string $mime)
    {
        return match ($mime) {
            'image/jpeg' => @imagecreatefromjpeg($path) ?: null,
            'image/png'  => @imagecreatefrompng($path) ?: null,
            'image/webp' => function_exists('imagecreatefromwebp') ? (@imagecreatefromwebp($path) ?: null) : null,
            default      => null,
        };
    }
}
