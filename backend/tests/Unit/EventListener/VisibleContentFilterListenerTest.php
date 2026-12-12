<?php

declare(strict_types=1);

namespace App\Tests\Unit\EventListener;

use App\Doctrine\Filter\VisibleContentFilter;
use App\Entity\User;
use App\EventListener\VisibleContentFilterListener;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Query\FilterCollection;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class VisibleContentFilterListenerTest extends KernelTestCase
{
    #[TestDox('CT-UB-08 · the administrator is not filtered')]
    public function testAdministratorNotFiltered(): void
    {
        $this->logIn((new User())->setRoles(['ROLE_ADMIN']));

        $this->dispatchRequest(HttpKernelInterface::MAIN_REQUEST);

        self::assertFalse($this->filters()->isEnabled(VisibleContentFilter::NAME));
    }

    #[TestDox('CT-UB-08 · an account is filtered, with its owner identifier')]
    public function testAccountFilteredWithOwner(): void
    {
        $this->logIn($this->account(42));

        $this->dispatchRequest(HttpKernelInterface::MAIN_REQUEST);

        self::assertTrue($this->filters()->isEnabled(VisibleContentFilter::NAME));
        self::assertTrue($this->filters()->getFilter(VisibleContentFilter::NAME)->hasParameter(VisibleContentFilter::OWNER_PARAM));
    }

    #[TestDox('CT-UB-08 · an anonymous visitor is filtered, without an owner, even after an account')]
    public function testAnonymousFilteredWithoutOwner(): void
    {
        // An account first, then an anonymous visitor: the identifier of the
        // first one must not stick to the second, as it would in a process
        // that outlives the request.
        $this->logIn($this->account(42));
        $this->dispatchRequest(HttpKernelInterface::MAIN_REQUEST);

        static::getContainer()->get('security.token_storage')->setToken(null);
        $this->dispatchRequest(HttpKernelInterface::MAIN_REQUEST);

        self::assertTrue($this->filters()->isEnabled(VisibleContentFilter::NAME));
        self::assertFalse($this->filters()->getFilter(VisibleContentFilter::NAME)->hasParameter(VisibleContentFilter::OWNER_PARAM));
    }

    #[TestDox('CT-UB-08 · a sub-request leaves the filter state alone')]
    public function testSubRequestIgnored(): void
    {
        static::getContainer()->get('security.token_storage')->setToken(null);

        $this->dispatchRequest(HttpKernelInterface::SUB_REQUEST);

        self::assertFalse($this->filters()->isEnabled(VisibleContentFilter::NAME));
    }

    private function dispatchRequest(int $type): void
    {
        static::getContainer()->get(VisibleContentFilterListener::class)(
            new RequestEvent(static::$kernel, new Request(), $type),
        );
    }

    private function filters(): FilterCollection
    {
        return static::getContainer()->get(EntityManagerInterface::class)->getFilters();
    }

    private function logIn(User $user): void
    {
        static::getContainer()->get('security.token_storage')
            ->setToken(new UsernamePasswordToken($user, 'api', $user->getRoles()));
    }

    /** Non-administrator account with an identifier, without going through the database. */
    private function account(int $id): User
    {
        $user = new User();
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, $id);

        return $user;
    }
}
