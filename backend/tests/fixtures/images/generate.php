<?php

declare(strict_types=1);

/*
 * Generates the reference images of the upload tests (test plan, section 4.1).
 *
 *     php tests/fixtures/images/generate.php
 *
 * The produced files are versioned: this script exists to reproduce them, not
 * to regenerate them on every run. They are plain on purpose, hence light.
 * The file over 8 MB is not versioned: the tests build it on the fly.
 */

$directory = __DIR__;

/** Plain image, in the requested format and dimensions. */
$generate = static function (string $name, int $width, int $height, string $format) use ($directory): void {
    $image = imagecreatetruecolor($width, $height);
    imagefill($image, 0, 0, imagecolorallocate($image, 201, 162, 75));

    $path = $directory.'/'.$name;

    match ($format) {
        'jpeg' => imagejpeg($image, $path, 80),
        'png' => imagepng($image, $path, 9),
        'webp' => imagewebp($image, $path, 80),
        'gif' => imagegif($image, $path),
    };

    echo $name, ' ', $width, ' x ', $height, PHP_EOL;
};

$generate('valid.jpg', 1800, 1200, 'jpeg');
$generate('valid.png', 1800, 1200, 'png');
$generate('valid.webp', 1800, 1200, 'webp');
$generate('rejected-format.gif', 1800, 1200, 'gif');
$generate('minimum-size.jpg', 800, 600, 'jpeg');
$generate('too-narrow.jpg', 799, 600, 'jpeg');
$generate('too-short.jpg', 800, 599, 'jpeg');
$generate('too-wide.png', 8001, 800, 'png');

// A minimal PDF document: rejected format.
file_put_contents($directory.'/rejected-format.pdf', "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
echo 'rejected-format.pdf', PHP_EOL;

// Text disguised as a JPEG by its file name alone.
file_put_contents($directory.'/renamed-text.jpg', "This is not an image.\n");
echo 'renamed-text.jpg', PHP_EOL;

// A valid JPEG signature followed by meaningless data: the announced type is
// image/jpeg, but nothing can be decoded.
file_put_contents($directory.'/corrupted.jpg', "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01".str_repeat("\x5A\x13\xC7", 4000));
echo 'corrupted.jpg', PHP_EOL;
