<?php

declare(strict_types=1);

namespace App\Doctrine;

use ApiPlatform\Doctrine\Orm\Extension\QueryCollectionExtensionInterface;
use ApiPlatform\Doctrine\Orm\Extension\QueryItemExtensionInterface;
use ApiPlatform\Doctrine\Orm\Util\QueryNameGeneratorInterface;
use ApiPlatform\Metadata\Operation;
use App\Entity\Album;
use App\Entity\Photo;
use App\Entity\User;
use App\Security\ContentVisibility;
use Doctrine\ORM\QueryBuilder;

/**
 * Hides unpublished photos and albums from visitors, on the requested
 * resource.
 *
 * The `visible` flag must not merely remove an item from the gallery:
 * without this extension, GET /api/photos/{id} would let anyone view an
 * unpublished photo by guessing its identifier.
 *
 * The administrator sees everything; an authenticated user also sees their
 * own hidden content, so they can edit it again.
 *
 * This extension can ONLY constrain the root alias that the API Platform
 * provider hands to it. Nested relations, joins and counters are covered by
 * VisibleContentFilter, one layer lower.
 *
 * Both deliberately coexist, so the condition appears twice on the root.
 * This is not decorative: this extension runs inside the provider, it is
 * guaranteed on every API read, and it fails closed. The filter depends on
 * an event listener: if the listener did not run, it would fail open.
 * Keeping both caps the damage of a broken listener at the behaviour from
 * before issue #45.
 */
final readonly class VisibleContentExtension implements QueryCollectionExtensionInterface, QueryItemExtensionInterface
{
    /**
     * Resources whose visibility depends on the caller.
     */
    private const array RESTRICTED = [Photo::class, Album::class];

    /**
     * @param ContentVisibility $visibility tells who is asking and whether they see everything
     */
    public function __construct(private ContentVisibility $visibility)
    {
    }

    /**
     * Restricts collection operations (GET /api/photos, GET /api/albums).
     *
     * @param array<string, mixed> $context serializer context of the operation
     */
    public function applyToCollection(
        QueryBuilder $queryBuilder,
        QueryNameGeneratorInterface $queryNameGenerator,
        string $resourceClass,
        ?Operation $operation = null,
        array $context = [],
    ): void {
        $this->restrict($queryBuilder, $resourceClass);
    }

    /**
     * Restricts item operations, so that a hidden photo answers 404 rather
     * than 403 and does not reveal that it exists.
     *
     * @param array<string, mixed> $identifiers identifiers taken from the URI
     * @param array<string, mixed> $context     serializer context of the operation
     */
    public function applyToItem(
        QueryBuilder $queryBuilder,
        QueryNameGeneratorInterface $queryNameGenerator,
        string $resourceClass,
        array $identifiers,
        ?Operation $operation = null,
        array $context = [],
    ): void {
        $this->restrict($queryBuilder, $resourceClass);
    }

    /**
     * Keeps visible rows, plus the caller's own rows when they are logged in.
     * Administrators get no condition at all.
     */
    private function restrict(QueryBuilder $queryBuilder, string $resourceClass): void
    {
        if (!\in_array($resourceClass, self::RESTRICTED, true)) {
            return;
        }

        if ($this->visibility->seesEverything()) {
            return;
        }

        $alias = $queryBuilder->getRootAliases()[0];
        $user = $this->visibility->viewer();

        if ($user instanceof User) {
            $queryBuilder
                ->andWhere($queryBuilder->expr()->orX(
                    \sprintf('%s.visible = :visible', $alias),
                    \sprintf('%s.owner = :owner', $alias),
                ))
                ->setParameter('visible', true)
                ->setParameter('owner', $user);

            return;
        }

        $queryBuilder
            ->andWhere(\sprintf('%s.visible = :visible', $alias))
            ->setParameter('visible', true);
    }
}
