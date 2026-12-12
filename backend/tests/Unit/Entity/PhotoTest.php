<?php

declare(strict_types=1);

namespace App\Tests\Unit\Entity;

use App\Entity\Photo;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\File\File;

final class PhotoTest extends TestCase
{
    #[TestDox('CT-UB-13 · receiving a file updates the modification date')]
    public function testNewFileDatesTheUpdate(): void
    {
        $photo = new Photo();
        self::assertNull($photo->getUpdatedAt());

        $photo->setImageFile(new File(__FILE__));

        self::assertNotNull($photo->getUpdatedAt());
    }
}
