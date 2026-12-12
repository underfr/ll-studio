<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;

/**
 * Provides GET /api/me with the account of the token bearer (issue #62).
 *
 * The front end has no identifier to ask for: the access token only carries
 * the email address. This operation lets it check the session with the
 * server and display the name of the logged-in administrator.
 *
 * @implements ProviderInterface<User>
 */
final readonly class CurrentUserProvider implements ProviderInterface
{
    /**
     * @param Security $security gives access to the account authenticated by the JWT
     */
    public function __construct(
        private Security $security,
    ) {
    }

    /**
     * Returns the account behind the access token, for GET /api/me.
     *
     * @param Operation            $operation    operation being served
     * @param array<string, mixed> $uriVariables variables of the URI, none for this route
     * @param array<string, mixed> $context      context of the operation
     *
     * @throws AccessDeniedException when the request carries no valid token, turned into a 401 by the firewall
     */
    public function provide(Operation $operation, array $uriVariables = [], array $context = []): User
    {
        $user = $this->security->getUser();

        /*
         * Without an account, deny rather than return null: API Platform
         * would answer 404, as if the route did not exist. The firewall turns
         * the exception into a 401, like on any protected operation called
         * without a token.
         */
        if (!$user instanceof User) {
            throw new AccessDeniedException('Authentification requise.');
        }

        return $user;
    }
}
