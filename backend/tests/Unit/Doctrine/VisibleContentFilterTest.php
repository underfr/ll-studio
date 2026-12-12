<?php

declare(strict_types=1);

namespace App\Tests\Unit\Doctrine;

use App\Doctrine\Filter\VisibleContentFilter;
use App\Entity\Album;
use App\Entity\Category;
use App\Entity\Photo;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * The SQL clause produced by the visibility filter. The filter needs the real
 * Doctrine metadata and the connection to escape its parameters: hence the
 * kernel, without any HTTP request.
 */
final class VisibleContentFilterTest extends KernelTestCase
{
    #[TestDox('CT-UB-07 · the filter only constrains photos and albums, owner included')]
    public function testVisibilityClause(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $filter = new VisibleContentFilter($em);

        self::assertSame('', $filter->addFilterConstraint($em->getClassMetadata(Category::class), 'c0_'));
        self::assertSame('p0_.visible = true', $filter->addFilterConstraint($em->getClassMetadata(Photo::class), 'p0_'));
        self::assertSame('a0_.visible = true', $filter->addFilterConstraint($em->getClassMetadata(Album::class), 'a0_'));

        $filter->setParameter(VisibleContentFilter::OWNER_PARAM, 7, Types::INTEGER);

        self::assertMatchesRegularExpression(
            "/^\\(p0_\\.visible = true OR p0_\\.owner_id = '?7'?\\)$/",
            $filter->addFilterConstraint($em->getClassMetadata(Photo::class), 'p0_'),
        );
    }

    #[TestDox('CT-UB-07 · the owner identifier is escaped before it enters the SQL')]
    public function testIdentifierEscaped(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $filter = new VisibleContentFilter($em);
        $filter->setParameter(VisibleContentFilter::OWNER_PARAM, "1) OR (1=1", Types::STRING);

        $clause = $filter->addFilterConstraint($em->getClassMetadata(Photo::class), 'p0_');

        self::assertStringContainsString("'1) OR (1=1'", $clause);
    }
}
