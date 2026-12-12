<?php

declare(strict_types=1);

namespace App\Factory;

use App\Entity\ContactMessage;
use Zenstruck\Foundry\Persistence\PersistentObjectFactory;

/**
 * @extends PersistentObjectFactory<ContactMessage>
 */
final class ContactMessageFactory extends PersistentObjectFactory
{
    #[\Override]
    public static function class(): string
    {
        return ContactMessage::class;
    }

    #[\Override]
    protected function defaults(): array|callable
    {
        return [
            'name' => self::faker()->name(),
            'email' => self::faker()->safeEmail(),
            'subject' => self::faker()->sentence(4),
            'message' => self::faker()->paragraph(3),
            'read' => false,
            'createdAt' => \DateTimeImmutable::createFromMutable(
                self::faker()->dateTimeBetween('-3 months', 'now')
            ),
        ];
    }

    /**
     * Message already opened from the back office.
     */
    public function alreadyRead(): static
    {
        return $this->with(['read' => true]);
    }
}
