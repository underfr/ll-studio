<?php

declare(strict_types=1);

namespace App\Security\Voter;

use App\Entity\Album;
use App\Entity\Photo;
use App\Entity\User;
use Symfony\Component\Security\Core\Authentication\Token\TokenInterface;
use Symfony\Component\Security\Core\Authorization\Voter\Vote;
use Symfony\Component\Security\Core\Authorization\Voter\Voter;

/**
 * Decides who can edit or delete a photo or an album.
 *
 * The portfolio has a single photographer today, but the rule is written in
 * terms of ownership rather than role: a second account can be created
 * without anyone being able to touch someone else's work.
 *
 * @extends Voter<self::EDIT|self::DELETE, Photo|Album>
 */
final class ContentVoter extends Voter
{
    /**
     * Attribute checked by PATCH on photos and albums.
     */
    public const string EDIT = 'CONTENT_EDIT';

    /**
     * Attribute checked by DELETE on photos and albums.
     */
    public const string DELETE = 'CONTENT_DELETE';

    /**
     * Votes only on the two content attributes, and only for photos and albums.
     *
     * @param string $attribute attribute passed to is_granted()
     * @param mixed  $subject   object the attribute applies to
     */
    #[\Override]
    protected function supports(string $attribute, mixed $subject): bool
    {
        return \in_array($attribute, [self::EDIT, self::DELETE], true)
            && ($subject instanceof Photo || $subject instanceof Album);
    }

    /**
     * Grants the right to the administrator, or to the owner of the content.
     * An anonymous caller is always refused.
     *
     * @param self::EDIT|self::DELETE $attribute right being checked
     * @param Photo|Album             $subject   content being edited or deleted
     * @param TokenInterface          $token     security token of the caller
     * @param Vote|null               $vote      vote object that could carry a reason, unused here
     */
    #[\Override]
    protected function voteOnAttribute(string $attribute, mixed $subject, TokenInterface $token, ?Vote $vote = null): bool
    {
        $user = $token->getUser();

        if (!$user instanceof User) {
            return false;
        }

        // The administrator manages all the content of the site.
        if ($user->isAdmin()) {
            return true;
        }

        // Otherwise, everyone only controls their own content.
        return $subject->getOwner() === $user;
    }
}
