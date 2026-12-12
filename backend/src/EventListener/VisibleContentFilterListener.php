<?php

declare(strict_types=1);

namespace App\EventListener;

use App\Doctrine\Filter\VisibleContentFilter;
use App\Security\ContentVisibility;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Enables VisibleContentFilter for the current HTTP request.
 *
 * The filter is declared disabled in doctrine.yaml: it therefore only exists
 * during an HTTP request, never in the console. That is what keeps
 * doctrine:fixtures:load and future commands safe from its effects.
 *
 * Priority 7 is not arbitrary. The Symfony firewall resolves the token at
 * priority 8 and nothing runs below it: any higher, isGranted would be
 * evaluated against a null token and an administrator would be filtered like
 * an anonymous visitor.
 */
#[AsEventListener(event: KernelEvents::REQUEST, priority: 7)]
final readonly class VisibleContentFilterListener
{
    /**
     * @param EntityManagerInterface $entityManager owner of the SQL filter collection
     * @param ContentVisibility      $visibility    tells who is asking and whether they see everything
     */
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ContentVisibility $visibility,
    ) {
    }

    /**
     * Enables the visibility SQL filter at the start of each main request,
     * once the firewall knows who the caller is.
     *
     * @param RequestEvent $event kernel request event
     */
    public function __invoke(RequestEvent $event): void
    {
        if (!$event->isMainRequest()) {
            return;
        }

        $filters = $this->entityManager->getFilters();

        /*
         * Starting from a clean instance makes the listener idempotent. Under
         * PHP-FPM the process is reset between two requests, but if the
         * project ever moved to a long-running worker model, an owner
         * identifier set for one visitor would stick for the next one.
         */
        if ($filters->isEnabled(VisibleContentFilter::NAME)) {
            $filters->disable(VisibleContentFilter::NAME);
        }

        if ($this->visibility->seesEverything()) {
            return;
        }

        $filter = $filters->enable(VisibleContentFilter::NAME);
        $viewer = $this->visibility->viewer();

        if (null !== $viewer && null !== $viewer->getId()) {
            $filter->setParameter(VisibleContentFilter::OWNER_PARAM, $viewer->getId(), Types::INTEGER);
        }
    }
}
