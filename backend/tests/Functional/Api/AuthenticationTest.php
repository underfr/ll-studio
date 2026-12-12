<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Entity\RefreshToken;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Component\BrowserKit\Cookie as BrowserCookie;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Authentication, business rules RG-AUTH.
 *
 * These tests go through the real /api/login, /api/token/refresh and
 * /api/token/invalidate routes, rate limiter included. The refresh token
 * travels in a cookie (issue #62): the test client keeps it and sends it back
 * as a browser would.
 */
final class AuthenticationTest extends FunctionalTestCase
{
    private const string PASSWORD = 'password';

    private const string LOCKOUT_MESSAGE = 'Trop de tentatives de connexion échouées, veuillez réessayer dans 15 minutes.';

    #[TestDox('CT-FB-11 · a valid login returns an access token and a refresh token')]
    public function testValidLogin(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();

        $response = $this->login($client, $account->getEmail(), self::PASSWORD);

        self::assertResponseStatusCodeSame(200);
        self::assertNotEmpty($response['token'] ?? null);
        self::assertNotEmpty($this->refreshToken($client));
    }

    #[TestDox('CT-FB-12 · a wrong password and an unknown address get the same response')]
    public function testInvalidCredentialsAreIndistinguishable(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();

        $wrongPassword = $this->login($client, $account->getEmail(), 'wrong-password');
        self::assertResponseStatusCodeSame(401);

        $unknownAddress = $this->login($client, 'nobody@ll-studio.test', 'wrong-password');
        self::assertResponseStatusCodeSame(401);

        self::assertSame('Identifiants invalides.', $wrongPassword['message']);
        self::assertSame($wrongPassword, $unknownAddress);
    }

    #[TestDox('CT-FB-13 · the sixth failed attempt is refused with a 429 and a waiting delay')]
    public function testLockoutAfterFiveFailures(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();

        $statuses = [];
        for ($i = 1; $i <= 6; ++$i) {
            $response = $this->login($client, $account->getEmail(), 'wrong-password');
            $statuses[] = $client->getResponse()->getStatusCode();
        }

        self::assertSame([401, 401, 401, 401, 401, 429], $statuses);
        self::assertResponseHeaderSame('retry-after', '900');
        self::assertSame(429, $response['code']);
        self::assertSame(self::LOCKOUT_MESSAGE, $response['message']);
    }

    #[TestDox('CT-FB-14 · once locked, even the right password is refused')]
    public function testLockoutResistsTheRightPassword(): void
    {
        $account = UserFactory::createOne();
        $client = $this->lockOut($account->getEmail());

        $response = $this->login($client, $account->getEmail(), self::PASSWORD);

        self::assertResponseStatusCodeSame(429);
        self::assertArrayNotHasKey('token', $response);
    }

    #[TestDox('CT-FB-15 · locking one account does not prevent another one from logging in')]
    public function testLockoutLimitedToTheTargetedAccount(): void
    {
        $locked = UserFactory::createOne();
        $other = UserFactory::createOne();
        $client = $this->lockOut($locked->getEmail());

        $this->login($client, $other->getEmail(), self::PASSWORD);

        self::assertResponseStatusCodeSame(200);
    }

    #[TestDox('CT-FB-16 · a refresh token can only be used once')]
    public function testRefreshTokenIsSingleUse(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();
        $this->login($client, $account->getEmail(), self::PASSWORD);
        $first = $this->refreshToken($client);

        // No body: the cookie is enough.
        $renewed = $client->request('POST', '/api/token/refresh')->toArray();
        self::assertResponseStatusCodeSame(200);
        self::assertNotEmpty($renewed['token']);
        self::assertNotSame($first, $this->refreshToken($client));

        $this->presentRefreshToken($client, $first);
        $client->request('POST', '/api/token/refresh');
        self::assertResponseStatusCodeSame(401);
    }

    #[TestDox('CT-FB-17 · an account keeps at most five active refresh tokens')]
    public function testFiveDevicesAtMost(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();

        for ($i = 1; $i <= 6; ++$i) {
            $this->login($client, $account->getEmail(), self::PASSWORD);
            self::assertResponseStatusCodeSame(200);
        }

        $active = static::getContainer()->get(EntityManagerInterface::class)
            ->getRepository(RefreshToken::class)
            ->count(['username' => $account->getEmail()]);

        // Exactly 5 rather than "at most 5": a count of zero would otherwise
        // pass for a success.
        self::assertSame(5, $active);
    }

    #[TestDox('CT-FB-18 · an expired access token is refused')]
    public function testExpiredToken(): void
    {
        $admin = UserFactory::new()->admin()->create();
        $expired = static::getContainer()->get(JWTTokenManagerInterface::class)
            ->createFromPayload($admin, ['exp' => time() - 60]);

        $this->callProtected($expired);

        self::assertResponseStatusCodeSame(401);
    }

    #[TestDox('CT-FB-19 · a token whose signature was tampered with is refused')]
    public function testTamperedToken(): void
    {
        $token = $this->token(UserFactory::new()->admin()->create());
        $tampered = substr($token, 0, -4).(str_ends_with($token, 'AAAA') ? 'BBBB' : 'AAAA');

        $this->callProtected($tampered);

        self::assertResponseStatusCodeSame(401);
    }

    #[TestDox('CT-FB-26 · the refresh token travels in an HttpOnly, SameSite=Strict cookie, limited to /api/token')]
    public function testRefreshTokenInCookie(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();

        $response = $this->login($client, $account->getEmail(), self::PASSWORD);

        self::assertResponseStatusCodeSame(200);
        self::assertArrayNotHasKey('refresh_token', $response);

        $cookie = $this->receivedCookie($client);
        self::assertNotNull($cookie);
        self::assertTrue($cookie->isHttpOnly());
        self::assertSame(Cookie::SAMESITE_STRICT, $cookie->getSameSite());
        self::assertSame('/api/token', $cookie->getPath());
        // Secure is disabled in test, which runs over HTTP; production keeps
        // it (RG-AUTH-11).
        self::assertFalse($cookie->isSecure());
    }

    #[TestDox('CT-FB-27 · logging out revokes the refresh token and clears the cookie')]
    public function testLogout(): void
    {
        $account = UserFactory::createOne();
        $client = $this->anonymous();
        $this->login($client, $account->getEmail(), self::PASSWORD);
        $token = $this->refreshToken($client);

        $client->request('POST', '/api/token/invalidate');
        self::assertResponseStatusCodeSame(200);
        self::assertTrue($this->receivedCookie($client)?->isCleared());

        $this->presentRefreshToken($client, $token);
        $client->request('POST', '/api/token/refresh');
        self::assertResponseStatusCodeSame(401);

        $this->anonymous()->request('POST', '/api/token/invalidate');
        self::assertResponseStatusCodeSame(400);

        $this->anonymous()->request('GET', '/api/token/invalidate');
        self::assertResponseStatusCodeSame(405);
    }

    #[TestDox('CT-FB-28 · /api/me returns the account of the token bearer under its canonical IRI')]
    public function testCurrentAccount(): void
    {
        $admin = UserFactory::new()->admin()->create();
        $me = $this->loggedIn($admin)->request('GET', '/api/me')->toArray();

        self::assertResponseStatusCodeSame(200);
        self::assertSame('/api/users/'.$admin->getId(), $me['@id']);
        self::assertSame($admin->getEmail(), $me['email']);
        self::assertContains('ROLE_ADMIN', $me['roles']);

        $account = UserFactory::createOne();
        $them = $this->loggedIn($account)->request('GET', '/api/me')->toArray();
        self::assertSame('/api/users/'.$account->getId(), $them['@id']);
        self::assertArrayNotHasKey('roles', $them);

        $this->anonymous()->request('GET', '/api/me');
        self::assertResponseStatusCodeSame(401);
    }

    #[TestDox('CT-FB-29 · requests with credentials are only allowed from the expected origins')]
    public function testCorsWithCredentials(): void
    {
        $preflight = fn (string $origin) => $this->anonymous()->request('OPTIONS', '/api/token/refresh', [
            'headers' => ['Origin' => $origin, 'Access-Control-Request-Method' => 'POST'],
        ]);

        $preflight('http://localhost:3000');
        self::assertResponseHeaderSame('access-control-allow-origin', 'http://localhost:3000');
        self::assertResponseHeaderSame('access-control-allow-credentials', 'true');

        $preflight('https://third-party.example');
        self::assertResponseNotHasHeader('access-control-allow-origin');
    }

    #[TestDox('CT-FB-20 · no response about accounts contains a password')]
    public function testPasswordNeverReturned(): void
    {
        $admin = UserFactory::new()->admin()->create();
        $client = $this->loggedIn($admin);

        $responses = [
            $client->request('GET', '/api/users')->toArray(),
            $client->request('GET', '/api/users/'.$admin->getId())->toArray(),
            $client->request('POST', '/api/users', ['json' => [
                'email' => 'new@ll-studio.test',
                'firstName' => 'New',
                'lastName' => 'Account',
                'plainPassword' => 'SomePassword!2026',
            ]])->toArray(),
        ];
        $this->patch($client, '/api/users/'.$admin->getId(), ['plainPassword' => 'AnotherPassword!2026']);
        $responses[] = $client->getResponse()->toArray();

        foreach ($responses as $response) {
            $json = json_encode($response, \JSON_THROW_ON_ERROR);
            self::assertStringNotContainsString('"password"', $json);
            self::assertStringNotContainsString('"plainPassword"', $json);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function login(Client $client, string $email, string $password): array
    {
        return $client->request('POST', '/api/login', [
            'json' => ['email' => $email, 'password' => $password],
        ])->toArray(false);
    }

    /** Refresh token cookie set by the last response. */
    private function receivedCookie(Client $client): ?Cookie
    {
        foreach ($client->getKernelBrowser()->getResponse()->headers->getCookies() as $cookie) {
            if ('refresh_token' === $cookie->getName()) {
                return $cookie;
            }
        }

        return null;
    }

    /** Refresh token the client would send back, as a browser would. */
    private function refreshToken(Client $client): ?string
    {
        return $client->getKernelBrowser()->getCookieJar()->get('refresh_token', '/api/token')?->getValue();
    }

    /** Replaces the client's cookie, to replay an old token. */
    private function presentRefreshToken(Client $client, string $token): void
    {
        $client->getKernelBrowser()->getCookieJar()->set(new BrowserCookie('refresh_token', $token, null, '/api/token', 'localhost'));
    }

    /** Locks out an identifier and returns the client used to do it. */
    private function lockOut(string $email): Client
    {
        $client = $this->anonymous();

        for ($i = 1; $i <= 6; ++$i) {
            $this->login($client, $email, 'wrong-password');
        }

        self::assertResponseStatusCodeSame(429);

        return $client;
    }

    /** Calls an administrator-only operation with the given token. */
    private function callProtected(string $token): void
    {
        static::createClient()->request('GET', '/api/users', [
            'headers' => ['Authorization' => 'Bearer '.$token],
        ]);
    }
}
