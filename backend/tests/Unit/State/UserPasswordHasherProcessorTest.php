<?php

declare(strict_types=1);

namespace App\Tests\Unit\State;

use ApiPlatform\Metadata\Patch;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\User;
use App\State\UserPasswordHasherProcessor;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

final class UserPasswordHasherProcessorTest extends TestCase
{
    #[TestDox('CT-UB-11 · the submitted password is hashed, then forgotten')]
    public function testPasswordHashedAndForgotten(): void
    {
        $user = (new User())->setPlainPassword('plain-secret');
        $hasher = $this->createMock(UserPasswordHasherInterface::class);
        $hasher->expects(self::once())->method('hashPassword')->with($user, 'plain-secret')->willReturn('hash');

        (new UserPasswordHasherProcessor($this->persistence(), $hasher))->process($user, new Patch());

        self::assertSame('hash', $user->getPassword());
        self::assertNull($user->getPlainPassword());
    }

    #[TestDox('CT-UB-11 · without a submitted password, the former one is kept')]
    public function testWithoutPasswordNothingChanges(): void
    {
        $user = (new User())->setPassword('former-hash');
        $hasher = $this->createMock(UserPasswordHasherInterface::class);
        $hasher->expects(self::never())->method('hashPassword');

        (new UserPasswordHasherProcessor($this->persistence(), $hasher))->process($user, new Patch());

        self::assertSame('former-hash', $user->getPassword());
    }

    /**
     * Decorated persistence processor, reduced to returning what it receives.
     *
     * @return ProcessorInterface<User, User>
     */
    private function persistence(): ProcessorInterface
    {
        $persistence = $this->createStub(ProcessorInterface::class);
        $persistence->method('process')->willReturnArgument(0);

        return $persistence;
    }
}
