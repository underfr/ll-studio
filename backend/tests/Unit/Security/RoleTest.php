<?php

declare(strict_types=1);

namespace App\Tests\Unit\Security;

use App\Security\Role;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;

final class RoleTest extends TestCase
{
    #[TestDox('CT-UB-04 · exactly two roles, with their French label')]
    public function testRolesAndLabels(): void
    {
        self::assertSame(['ROLE_USER', 'ROLE_ADMIN'], Role::values());
        self::assertSame('Utilisateur', Role::USER->label());
        self::assertSame('Administrateur', Role::ADMIN->label());
    }
}
