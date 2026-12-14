<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\ContactMessage;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * Applies the rate limit of the public contact form before letting the
 * Doctrine processor store the message.
 *
 * The limit is counted per IP address (`contact_message` limiter,
 * config/packages/rate_limiter.yaml). It runs after validation: a rejected
 * message stores nothing and does not count.
 *
 * @implements ProcessorInterface<ContactMessage, ContactMessage>
 */
final readonly class ContactMessageProcessor implements ProcessorInterface
{
    /**
     * @param ProcessorInterface<ContactMessage, ContactMessage> $persistProcessor      Doctrine processor of API Platform, which saves the entity
     * @param RateLimiterFactoryInterface                        $contactMessageLimiter limiter named "contact_message"
     */
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private ProcessorInterface $persistProcessor,
        private RateLimiterFactoryInterface $contactMessageLimiter,
    ) {
    }

    /**
     * Consumes one token for the sender's address, then saves the message.
     *
     * @param ContactMessage       $data         message built from the request
     * @param Operation            $operation    operation being processed
     * @param array<string, mixed> $uriVariables variables of the URI
     * @param array<string, mixed> $context      context of the operation
     *
     * @return ContactMessage the saved message
     *
     * @throws TooManyRequestsHttpException when the address has used up its quota, with a Retry-After header
     */
    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): ContactMessage
    {
        $request = $context['request'] ?? null;
        $address = $request instanceof Request ? $request->getClientIp() : null;

        $limit = $this->contactMessageLimiter->create($address ?? 'unknown')->consume();

        if (!$limit->isAccepted()) {
            $seconds = max(60, $limit->getRetryAfter()->getTimestamp() - time());

            throw new TooManyRequestsHttpException($seconds, \sprintf('Trop de messages envoyés depuis cette connexion. Réessayez dans %d minutes.', (int) round($seconds / 60)));
        }

        return $this->persistProcessor->process($data, $operation, $uriVariables, $context);
    }
}
