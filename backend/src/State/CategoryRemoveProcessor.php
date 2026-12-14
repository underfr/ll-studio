<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Category;
use App\Repository\AlbumRepository;
use App\Repository\PhotoRepository;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Refuses to delete a category that photos or albums still use (RG-CAT-04).
 *
 * The ON DELETE RESTRICT constraint already protects the data, but the
 * database error it raises came out as a 500 (open point RG-Q-01, issue
 * #88). The check is now made before the deletion, so that the back office
 * gets a 409 with a message it can show as is. The constraint stays as a
 * safety net.
 *
 * @implements ProcessorInterface<Category, null>
 */
final readonly class CategoryRemoveProcessor implements ProcessorInterface
{
    /**
     * @param ProcessorInterface<Category, null> $removeProcessor Doctrine processor of API Platform, which deletes the entity
     * @param PhotoRepository                    $photos          counts the photos attached to the category
     * @param AlbumRepository                    $albums          counts the albums attached to the category
     */
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.remove_processor')]
        private ProcessorInterface $removeProcessor,
        private PhotoRepository $photos,
        private AlbumRepository $albums,
    ) {
    }

    /**
     * Deletes the category when nothing uses it any more.
     *
     * Only an administrator reaches this operation, and the visibility filter
     * is off for them: hidden photos and albums are counted too.
     *
     * @param Category             $data         category to delete
     * @param Operation            $operation    operation being processed
     * @param array<string, mixed> $uriVariables variables of the URI
     * @param array<string, mixed> $context      context of the operation
     *
     * @throws ConflictHttpException when photos or albums are still attached
     */
    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): null
    {
        $photoCount = $this->photos->count(['category' => $data]);
        $albumCount = $this->albums->count(['category' => $data]);

        if ($photoCount > 0 || $albumCount > 0) {
            $uses = array_filter([
                $photoCount > 0 ? \sprintf('%d photo%s', $photoCount, $photoCount > 1 ? 's' : '') : '',
                $albumCount > 0 ? \sprintf('%d album%s', $albumCount, $albumCount > 1 ? 's' : '') : '',
            ]);

            throw new ConflictHttpException(\sprintf('La catégorie « %s » est encore utilisée par %s. Rattachez-les à une autre catégorie avant de la supprimer.', $data->getName(), implode(' et ', $uses)));
        }

        return $this->removeProcessor->process($data, $operation, $uriVariables, $context);
    }
}
