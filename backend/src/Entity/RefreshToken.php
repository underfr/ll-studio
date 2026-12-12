<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;
use Gesdinet\JWTRefreshTokenBundle\Entity\RefreshToken as BaseRefreshToken;

/**
 * Persisted refresh token, consumed by POST /api/token/refresh.
 *
 * The entity is deliberately not exposed by API Platform: the token only
 * ever travels in the HttpOnly cookie set by the login response and sent
 * back to the refresh and logout routes.
 */
#[ORM\Entity]
#[ORM\Table(name: 'refresh_token')]
class RefreshToken extends BaseRefreshToken
{
}
