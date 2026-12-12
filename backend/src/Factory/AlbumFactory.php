<?php

declare(strict_types=1);

namespace App\Factory;

use App\Entity\Album;
use Zenstruck\Foundry\Persistence\PersistentObjectFactory;

/**
 * Builds albums for the fixtures and the tests. The slug derives from
 * the title, and a new category is created unless one is given.
 *
 * @extends PersistentObjectFactory<Album>
 */
final class AlbumFactory extends PersistentObjectFactory
{
    /**
     * @return class-string entity class built by this factory
     */
    #[\Override]
    public static function class(): string
    {
        return Album::class;
    }

    /**
     * Default values, overridden by the attributes given to create() or with().
     *
     * @return array<string, mixed>
     */
    #[\Override]
    protected function defaults(): array|callable
    {
        $title = self::faker()->unique()->sentence(3);

        return [
            'title' => $title,
            'slug' => CategoryFactory::slugify($title),
            'description' => self::faker()->paragraph(),
            'visible' => true,
            'createdAt' => \DateTimeImmutable::createFromMutable(
                self::faker()->dateTimeBetween('-2 years', 'now')
            ),
            'category' => CategoryFactory::new(),
        ];
    }

    /**
     * Sets the title and the slug derived from it, so that both stay consistent.
     *
     * @param string $title album title, also turned into the slug
     */
    public function titled(string $title): static
    {
        return $this->with(['title' => $title, 'slug' => CategoryFactory::slugify($title)]);
    }
}
