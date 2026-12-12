<?php

declare(strict_types=1);

namespace App\Tests\Unit\EventListener;

use App\EventListener\LoginFailureListener;
use Lexik\Bundle\JWTAuthenticationBundle\Event\AuthenticationFailureEvent;
use Lexik\Bundle\JWTAuthenticationBundle\Response\JWTAuthenticationFailureResponse;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Security\Core\Exception\AuthenticationException;
use Symfony\Component\Security\Core\Exception\BadCredentialsException;
use Symfony\Component\Security\Core\Exception\TooManyLoginAttemptsAuthenticationException;

final class LoginFailureListenerTest extends TestCase
{
    #[TestDox('CT-UB-09 · a 15-minute lockout becomes a 429 with Retry-After: 900')]
    public function testLockoutRequalified(): void
    {
        $response = $this->failure(new TooManyLoginAttemptsAuthenticationException(15));

        self::assertSame(429, $response->getStatusCode());
        self::assertSame(429, json_decode((string) $response->getContent(), true)['code']);
        self::assertSame('900', $response->headers->get('Retry-After'));
    }

    #[TestDox('CT-UB-10 · any other failure stays a 401, without a delay')]
    public function testOtherFailureUnchanged(): void
    {
        $response = $this->failure(new BadCredentialsException());

        self::assertSame(401, $response->getStatusCode());
        self::assertFalse($response->headers->has('Retry-After'));
    }

    #[TestDox('CT-UB-10 · a lockout with no known duration becomes a 429 without Retry-After')]
    public function testLockoutWithoutDuration(): void
    {
        $response = $this->failure(new TooManyLoginAttemptsAuthenticationException());

        self::assertSame(429, $response->getStatusCode());
        self::assertFalse($response->headers->has('Retry-After'));
    }

    #[TestDox('CT-UB-10 · a response replaced by another listener is left as is')]
    public function testForeignResponseIgnored(): void
    {
        $response = new JsonResponse(['error' => 'other'], 401);

        (new LoginFailureListener())(new AuthenticationFailureEvent(new TooManyLoginAttemptsAuthenticationException(15), $response));

        self::assertSame(401, $response->getStatusCode());
        self::assertFalse($response->headers->has('Retry-After'));
    }

    /** Runs the listener on a standard Lexik failure response for the given exception. */
    private function failure(AuthenticationException $exception): JWTAuthenticationFailureResponse
    {
        $response = new JWTAuthenticationFailureResponse('Failure', 401);

        (new LoginFailureListener())(new AuthenticationFailureEvent($exception, $response));

        return $response;
    }
}
