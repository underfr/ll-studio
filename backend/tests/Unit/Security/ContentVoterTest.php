<?php

declare(strict_types=1);

namespace App\Tests\Unit\Security;

use App\Entity\Album;
use App\Entity\Category;
use App\Entity\Photo;
use App\Entity\User;
use App\Security\Voter\ContentVoter;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Security\Core\Authentication\Token\NullToken;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;
use Symfony\Component\Security\Core\Authorization\Voter\VoterInterface;

final class ContentVoterTest extends TestCase
{
    /**
     * @return iterable<string, array{string, string}>
     */
    public static function attributesAndContents(): iterable
    {
        foreach ([ContentVoter::EDIT, ContentVoter::DELETE] as $attribute) {
            foreach ([Photo::class, Album::class] as $class) {
                yield $attribute.' on '.$class => [$attribute, $class];
            }
        }
    }

    #[DataProvider('attributesAndContents')]
    #[TestDox('CT-UB-05 · $attribute on $class: only the administrator and the owner get through')]
    public function testWhoCanEditOrDelete(string $attribute, string $class): void
    {
        $voter = new ContentVoter();
        $owner = new User();
        $content = (new $class())->setOwner($owner);
        $authorless = new $class();
        $admin = (new User())->setRoles(['ROLE_ADMIN']);

        self::assertSame(VoterInterface::ACCESS_DENIED, $voter->vote(new NullToken(), $content, [$attribute]), 'anonymous');
        self::assertSame(VoterInterface::ACCESS_GRANTED, $voter->vote($this->token($admin), $content, [$attribute]), 'administrator');
        self::assertSame(VoterInterface::ACCESS_GRANTED, $voter->vote($this->token($owner), $content, [$attribute]), 'owner');
        self::assertSame(VoterInterface::ACCESS_DENIED, $voter->vote($this->token(new User()), $content, [$attribute]), 'other account');
        self::assertSame(VoterInterface::ACCESS_DENIED, $voter->vote($this->token(new User()), $authorless, [$attribute]), 'authorless content');
        self::assertSame(VoterInterface::ACCESS_GRANTED, $voter->vote($this->token($admin), $authorless, [$attribute]), 'authorless content, administrator');
    }

    #[TestDox('CT-UB-06 · the voter abstains outside its scope')]
    public function testAbstainsOutsideScope(): void
    {
        $voter = new ContentVoter();
        $token = $this->token((new User())->setRoles(['ROLE_ADMIN']));

        self::assertSame(VoterInterface::ACCESS_ABSTAIN, $voter->vote($token, new Photo(), ['CONTENT_PUBLISH']));
        self::assertSame(VoterInterface::ACCESS_ABSTAIN, $voter->vote($token, new Category(), [ContentVoter::EDIT]));
    }

    private function token(User $user): UsernamePasswordToken
    {
        return new UsernamePasswordToken($user, 'api', $user->getRoles());
    }
}
