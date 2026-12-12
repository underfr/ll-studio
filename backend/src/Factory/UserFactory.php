<?php

declare(strict_types=1);

namespace App\Factory;

use App\Entity\User;
use App\Security\Role;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Zenstruck\Foundry\Persistence\PersistentObjectFactory;

/**
 * Builds user accounts for the fixtures and the tests. Every account
 * gets the password "password", hashed with the real hasher.
 *
 * @extends PersistentObjectFactory<User>
 */
final class UserFactory extends PersistentObjectFactory
{
    /**
     * The real hasher from security.yaml is used, so that test accounts log
     * in exactly like real ones.
     *
     * @param UserPasswordHasherInterface $passwordHasher hasher of the User entity
     */
    public function __construct(
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
    }

    /**
     * @return class-string entity class built by this factory
     */
    #[\Override]
    public static function class(): string
    {
        return User::class;
    }

    /**
     * "password" holds the clear-text password here: it is hashed in
     * initialize(), right after the entity is instantiated.
     *
     * @return array<string, mixed>
     */
    #[\Override]
    protected function defaults(): array|callable
    {
        return [
            'email' => self::faker()->unique()->safeEmail(),
            'firstName' => self::faker()->firstName(),
            'lastName' => self::faker()->lastName(),
            'roles' => [],
            'password' => 'password',
        ];
    }

    /**
     * Account with the administrator role, the only one allowed in the back office.
     */
    public function admin(): static
    {
        return $this->with(['roles' => [Role::ADMIN->value]]);
    }

    /**
     * Hashes the clear-text password right after instantiation, before the entity is persisted.
     */
    #[\Override]
    protected function initialize(): static
    {
        return $this->afterInstantiate(function (User $user): void {
            $user->setPassword(
                $this->passwordHasher->hashPassword($user, $user->getPassword())
            );
        });
    }
}
