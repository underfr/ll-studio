<?php

declare(strict_types=1);

namespace App\Tests\Unit\State;

use ApiPlatform\Metadata\Get;
use App\Entity\User;
use App\State\CurrentUserProvider;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;
use Symfony\Component\Security\Core\User\InMemoryUser;
use Symfony\Component\Security\Core\User\UserInterface;

final class CurrentUserProviderTest extends KernelTestCase
{
    #[TestDox('CT-UB-15 · /api/me provides the logged-in account')]
    public function testProvidesTheLoggedInAccount(): void
    {
        $account = (new User())->setEmail('me@ll-studio.test');
        $this->logIn($account);

        self::assertSame($account, $this->provider()->provide(new Get()));
    }

    #[TestDox('CT-UB-15 · without an application account, /api/me refuses instead of returning null')]
    public function testRefusesWithoutAccount(): void
    {
        $provider = $this->provider();

        try {
            $provider->provide(new Get());
            self::fail('An anonymous call should have been refused.');
        } catch (AccessDeniedException) {
        }

        // A user that is not a User entity is refused just the same.
        $this->logIn(new InMemoryUser('external', null));
        $this->expectException(AccessDeniedException::class);
        $provider->provide(new Get());
    }

    private function logIn(UserInterface $user): void
    {
        static::getContainer()->get('security.token_storage')
            ->setToken(new UsernamePasswordToken($user, 'api', $user->getRoles()));
    }

    private function provider(): CurrentUserProvider
    {
        return new CurrentUserProvider(static::getContainer()->get(Security::class));
    }
}
