<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\User;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/**
 * Hashes the clear-text password before letting the Doctrine processor
 * store the user.
 *
 * The entity exposes a non-persisted `plainPassword` property: that is what
 * the API receives, never the `password` column.
 *
 * @implements ProcessorInterface<User, User>
 */
final readonly class UserPasswordHasherProcessor implements ProcessorInterface
{
    /**
     * @param ProcessorInterface<User, User> $persistProcessor Doctrine processor of API Platform, which saves the entity
     * @param UserPasswordHasherInterface    $passwordHasher   hasher of the User entity
     */
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private ProcessorInterface $persistProcessor,
        private UserPasswordHasherInterface $passwordHasher,
    ) {
    }

    /**
     * Hashes the clear-text password when one was sent, forgets it, then lets
     * Doctrine save the account. Without a new password, the hash is kept.
     *
     * @param User                 $data         account built from the request
     * @param Operation            $operation    operation being processed
     * @param array<string, mixed> $uriVariables variables of the URI
     * @param array<string, mixed> $context      context of the operation
     *
     * @return User the saved account
     */
    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): User
    {
        if ($data instanceof User && null !== $data->getPlainPassword()) {
            $data->setPassword(
                $this->passwordHasher->hashPassword($data, $data->getPlainPassword())
            );
            $data->eraseCredentials();
        }

        return $this->persistProcessor->process($data, $operation, $uriVariables, $context);
    }
}
