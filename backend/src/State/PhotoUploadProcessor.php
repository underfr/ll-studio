<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Photo;
use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Attaches the uploaded photo to the account that sends it.
 *
 * The owner is not a form field: leaving it to the client would allow
 * assigning a photo to someone else, and therefore bypassing the
 * ContentVoter, which relies on ownership.
 *
 * @implements ProcessorInterface<Photo, Photo>
 */
final readonly class PhotoUploadProcessor implements ProcessorInterface
{
    /**
     * @param ProcessorInterface<Photo, Photo> $persistProcessor
     */
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private ProcessorInterface $persistProcessor,
        private Security $security,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): Photo
    {
        $user = $this->security->getUser();

        if ($data instanceof Photo && null === $data->getOwner() && $user instanceof User) {
            $data->setOwner($user);
        }

        return $this->persistProcessor->process($data, $operation, $uriVariables, $context);
    }
}
