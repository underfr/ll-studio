<?php

declare(strict_types=1);

namespace App\Security;

use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;

/**
 * Single source of the content visibility policy.
 *
 * Two mechanisms apply this policy: VisibleContentExtension on the API
 * Platform root query, and VisibleContentFilter at every other depth.
 * Without this service, "who is an administrator" and "who is the owner"
 * would be defined in two places, and a divergence between them would only
 * be noticed months later.
 *
 * Never inject it into VisibleContentFilter: Doctrine declares the
 * SQLFilter constructor final, and state read outside the filter parameters
 * would escape the hash of the DQL compilation cache.
 */
final readonly class ContentVisibility
{
    /**
     * @param Security $security gives access to the logged-in account and its roles
     */
    public function __construct(private Security $security)
    {
    }

    /** The administrator sees all content, published or not. */
    public function seesEverything(): bool
    {
        return $this->security->isGranted(Role::ADMIN->value);
    }

    /**
     * Logged-in account, if any. It also sees its own hidden content, so it
     * can edit it again.
     */
    public function viewer(): ?User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : null;
    }
}
