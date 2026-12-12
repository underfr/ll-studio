<?php

declare(strict_types=1);

namespace App\EventListener;

use Lexik\Bundle\JWTAuthenticationBundle\Event\AuthenticationFailureEvent;
use Lexik\Bundle\JWTAuthenticationBundle\Events;
use Lexik\Bundle\JWTAuthenticationBundle\Response\JWTAuthenticationFailureResponse;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Security\Core\Exception\TooManyLoginAttemptsAuthenticationException;

/**
 * Turns a lockout for too many attempts into a 429.
 *
 * Lexik answers 401 whatever the cause of the failure. A login screen could
 * then only tell a locked account from a wrong password by parsing the
 * message text, which would break at the first rewording. The status code
 * now carries the information, and the `Retry-After` header says how long to
 * wait before trying again.
 *
 * The interception goes through the Lexik event rather than a decoration of
 * the `lexik_jwt_authentication.handler.authentication_failure` service: the
 * security bundle does not use that service, it builds an inline anonymous
 * instance from its definition, so any decoration would have no effect on
 * the firewall. Checked in the compiled container.
 */
#[AsEventListener(event: Events::AUTHENTICATION_FAILURE)]
final readonly class LoginFailureListener
{
    /**
     * Turns the 401 that Lexik sends for a throttled login into a 429 with a
     * Retry-After header, so that the front end can say how long to wait.
     *
     * @param AuthenticationFailureEvent $event failure event dispatched by the json_login firewall
     */
    public function __invoke(AuthenticationFailureEvent $event): void
    {
        $exception = $event->getException();

        if (!$exception instanceof TooManyLoginAttemptsAuthenticationException) {
            return;
        }

        $response = $event->getResponse();

        if (!$response instanceof JWTAuthenticationFailureResponse) {
            return;
        }

        $response->setStatusCode(Response::HTTP_TOO_MANY_REQUESTS);

        /*
         * Lexik copies the status into the "code" field of the body when it
         * builds the data. Without rebuilding it here, the response would
         * announce 429 in its status line and 401 in its body.
         */
        $response->setMessage($response->getMessage());

        $minutes = $exception->getMessageData()['%minutes%'] ?? null;

        if (\is_int($minutes) && $minutes > 0) {
            $response->headers->set('Retry-After', (string) ($minutes * 60));
        }
    }
}
