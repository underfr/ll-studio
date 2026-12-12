<?php

declare(strict_types=1);

namespace App\Doctrine\Filter;

use App\Entity\Album;
use App\Entity\Photo;
use Doctrine\ORM\Mapping\ClassMetadata;
use Doctrine\ORM\Query\Filter\SQLFilter;

/**
 * Applies the visibility of photos and albums to every SQL query of the ORM.
 *
 * VisibleContentExtension can only constrain the root alias that the API
 * Platform provider hands to it. This filter works one layer lower, where
 * Doctrine knows the target entity of each SQL fragment: WHERE clause,
 * ToOne and ManyToMany joins, and lazy loading of a collection. That is what
 * closes the three leaks of issue #45: the nested `photos` collection, the
 * `coverPhoto` exposed on the album collection, and the counters that
 * counted hidden content.
 *
 * Consequence to keep in mind before reading a repository: visibility
 * becomes a property of the connection, no longer of the query. What a
 * findBy() returns now depends on who sent the HTTP request.
 *
 * Two points of attention:
 *
 * - The filter is declared `enabled: false` in doctrine.yaml and is only
 *   enabled by VisibleContentFilterListener, so only in an HTTP context. The
 *   console, the fixtures and future commands never see it.
 * - It also applies to bulk DQL UPDATE and DELETE queries. The project has
 *   none today; a maintenance query written later would silently skip the
 *   hidden rows.
 */
final class VisibleContentFilter extends SQLFilter
{
    public const string NAME = 'app_visible_content';

    /** Identifier of the logged-in account, absent for an anonymous visitor. */
    public const string OWNER_PARAM = 'owner_id';

    /**
     * Entities that carry a visible flag and an owner.
     */
    private const array RESTRICTED = [Photo::class, Album::class];

    /**
     * Adds the visibility condition to every SQL query on a photo or an album,
     * joins and lazy-loaded collections included.
     *
     * @param ClassMetadata<object> $targetEntity     metadata of the entity being queried
     * @param string                $targetTableAlias SQL alias of its table in the query
     *
     * @return string SQL condition to add, or an empty string for unrestricted entities
     */
    public function addFilterConstraint(ClassMetadata $targetEntity, string $targetTableAlias): string
    {
        if (!\in_array($targetEntity->getName(), self::RESTRICTED, true)) {
            return '';
        }

        /*
         * Column names come from the metadata rather than hard-coded strings:
         * a change of naming_strategy would not break the filter.
         */
        $visible = \sprintf(
            '%s.%s = true',
            $targetTableAlias,
            $targetEntity->getColumnName('visible'),
        );

        if (!$this->hasParameter(self::OWNER_PARAM)) {
            return $visible;
        }

        /*
         * getParameter returns a value already quoted by the connection, so
         * it can be inserted into the SQL as is.
         */
        return \sprintf(
            '(%s OR %s.%s = %s)',
            $visible,
            $targetTableAlias,
            $targetEntity->getSingleAssociationJoinColumnName('owner'),
            $this->getParameter(self::OWNER_PARAM),
        );
    }
}
