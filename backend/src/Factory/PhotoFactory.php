<?php

declare(strict_types=1);

namespace App\Factory;

use App\Entity\Photo;
use Zenstruck\Foundry\Persistence\PersistentObjectFactory;

/**
 * Builds photos for the fixtures and the tests. The file name is random:
 * no file is written to disk, so these photos have no real image.
 *
 * @extends PersistentObjectFactory<Photo>
 */
final class PhotoFactory extends PersistentObjectFactory
{
    /**
     * @return class-string entity class built by this factory
     */
    #[\Override]
    public static function class(): string
    {
        return Photo::class;
    }

    /**
     * Default values, overridden by the attributes given to create() or with().
     *
     * @return array<string, mixed>
     */
    #[\Override]
    protected function defaults(): array|callable
    {
        return [
            'title' => self::faker()->unique()->sentence(4),
            'description' => self::faker()->paragraph(),
            'alt' => self::faker()->sentence(10),
            'filePath' => self::faker()->unique()->slug(3).'.jpg',
            'visible' => true,
            'createdAt' => \DateTimeImmutable::createFromMutable(
                self::faker()->dateTimeBetween('-2 years', 'now')
            ),
            'category' => CategoryFactory::new(),
        ];
    }

    /**
     * Photo hidden from the public site.
     */
    public function hidden(): static
    {
        return $this->with(['visible' => false]);
    }
}
