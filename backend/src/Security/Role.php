<?php

declare(strict_types=1);

namespace App\Security;

/**
 * Application roles.
 *
 * Symfony handles roles as plain strings; grouping them in an enum gives a
 * single source of truth, reused by the User entity validation, the
 * fixtures and the access rules.
 */
enum Role: string
{
    /**
     * Any authenticated account. Granted implicitly by User::getRoles().
     */
    case USER = 'ROLE_USER';

    /**
     * Full access to the back office: photos, albums, categories, messages
     * and accounts.
     */
    case ADMIN = 'ROLE_ADMIN';

    /**
     * Values accepted by the validation of the `roles` field.
     *
     * @return list<string>
     */
    public static function values(): array
    {
        return array_map(static fn (self $role): string => $role->value, self::cases());
    }

    /**
     * Label of the role for display, in French like the rest of the interface.
     *
     * @return string label such as "Administrateur"
     */
    public function label(): string
    {
        return match ($this) {
            self::USER => 'Utilisateur',
            self::ADMIN => 'Administrateur',
        };
    }
}
