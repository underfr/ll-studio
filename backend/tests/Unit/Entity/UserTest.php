<?php

declare(strict_types=1);

namespace App\Tests\Unit\Entity;

use App\Entity\User;
use App\Security\Role;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;

final class UserTest extends TestCase
{
    #[TestDox('CT-UB-01 · every account has ROLE_USER, never twice')]
    public function testUserRoleAlwaysPresent(): void
    {
        self::assertSame(['ROLE_USER'], (new User())->getRoles());
        self::assertSame(['ROLE_ADMIN', 'ROLE_USER'], (new User())->setRoles(['ROLE_ADMIN'])->getRoles());
        self::assertSame(['ROLE_USER'], (new User())->setRoles(['ROLE_USER'])->getRoles());
    }

    #[TestDox('CT-UB-02 · only ROLE_ADMIN makes an administrator')]
    public function testIsAdministrator(): void
    {
        self::assertFalse((new User())->isAdmin());
        self::assertFalse((new User())->setRoles(['ROLE_USER'])->isAdmin());
        self::assertTrue((new User())->setRoles([Role::ADMIN->value])->isAdmin());
    }

    #[TestDox('CT-UB-03 · the full name is "First Last", without any stray space')]
    public function testFullName(): void
    {
        self::assertSame('Loïck Laurent', (new User())->setFirstName('Loïck')->setLastName('Laurent')->getFullName());
        self::assertSame('Laurent', (new User())->setLastName('Laurent')->getFullName());
        self::assertSame('Loïck', (new User())->setFirstName('Loïck')->getFullName());
    }
}
