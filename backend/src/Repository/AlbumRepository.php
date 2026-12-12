<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Album;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * Doctrine repository of albums. API Platform builds its own queries, so it
 * holds no custom query yet. Reads go through VisibleContentFilter during an
 * HTTP request: hidden albums are filtered out for visitors.
 *
 * @extends ServiceEntityRepository<Album>
 */
class AlbumRepository extends ServiceEntityRepository
{
    /**
     * @param ManagerRegistry $registry Doctrine registry providing the entity manager
     */
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Album::class);
    }
}
