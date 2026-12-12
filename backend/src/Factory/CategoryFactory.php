<?php

declare(strict_types=1);

namespace App\Factory;

use App\Entity\Category;
use Symfony\Component\String\Slugger\AsciiSlugger;
use Zenstruck\Foundry\Persistence\PersistentObjectFactory;

/**
 * Builds categories for the fixtures and the tests. The slug derives
 * from the name, as in the back office.
 *
 * @extends PersistentObjectFactory<Category>
 */
final class CategoryFactory extends PersistentObjectFactory
{
    /**
     * @return class-string entity class built by this factory
     */
    #[\Override]
    public static function class(): string
    {
        return Category::class;
    }

    /**
     * Default values, overridden by the attributes given to create() or with().
     *
     * @return array<string, mixed>
     */
    #[\Override]
    protected function defaults(): array|callable
    {
        $name = self::faker()->unique()->word();

        return [
            'name' => ucfirst($name),
            'slug' => self::slugify($name),
        ];
    }

    /**
     * Creates a category whose slug derives from its name.
     */
    public function named(string $name): static
    {
        return $this->with(['name' => $name, 'slug' => self::slugify($name)]);
    }

    /**
     * Turns a name into a URL slug the way the back office does: ASCII
     * transliteration with French rules, then lowercase words joined by hyphens.
     *
     * @param string $value name or title to convert
     *
     * @return string slug such as "aurores-boreales"
     */
    public static function slugify(string $value): string
    {
        return (new AsciiSlugger('fr'))->slug($value)->lower()->toString();
    }
}
