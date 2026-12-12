<?php

declare(strict_types=1);

namespace App\Tests\Unit\Entity;

use App\Entity\Album;
use App\Entity\Category;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * Format of album and category slugs, RG-ALB-02 and RG-CAT-02. The real
 * validator is used to check the constraint as declared on the entity, not a
 * copy of the expression.
 */
final class SlugTest extends KernelTestCase
{
    /**
     * @return iterable<string, array{string, bool}>
     */
    public static function slugs(): iterable
    {
        yield 'words and year' => ['puy-du-fou-2024', true];
        yield 'one word' => ['nogaro', true];
        yield 'digits' => ['2024', true];
        yield 'a capital letter' => ['Puy', false];
        yield 'a space' => ['a b', false];
        yield 'leading hyphen' => ['-a', false];
        yield 'trailing hyphen' => ['a-', false];
        yield 'double hyphen' => ['a--b', false];
        yield 'accent' => ['été', false];
    }

    #[DataProvider('slugs')]
    #[TestDox('CT-UB-14 · the slug "$slug" is accepted: $valid')]
    public function testSlugFormat(string $slug, bool $valid): void
    {
        $validator = static::getContainer()->get(ValidatorInterface::class);

        foreach ([Album::class, Category::class] as $class) {
            $violations = $validator->validatePropertyValue($class, 'slug', $slug);

            self::assertSame($valid, 0 === \count($violations), $class.': '.$slug);
        }
    }
}
