<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Renames the message_contact table to contact_message (issue #39).
 *
 * The entity MessageContact became ContactMessage when the codebase moved
 * to English. A generated migration would drop the old table and create a
 * new one, losing every message already received: this one is written by
 * hand and only renames the table, so the rows, the primary key and the
 * idx_message_read_created index are kept as they are. The table has no
 * foreign key, so nothing else refers to its name.
 */
final class Version20261212120000 extends AbstractMigration
{
    /**
     * Summary shown by doctrine:migrations:status and list.
     */
    public function getDescription(): string
    {
        return 'Renames the message_contact table to contact_message, keeping its data.';
    }

    /**
     * Renames the table in place, rows included.
     *
     * @param Schema $schema schema before the migration, unused: the SQL is written out
     */
    public function up(Schema $schema): void
    {
        $this->addSql('RENAME TABLE message_contact TO contact_message');
    }

    /**
     * Gives the table back its former name, rows included.
     *
     * @param Schema $schema schema before the rollback, unused
     */
    public function down(Schema $schema): void
    {
        $this->addSql('RENAME TABLE contact_message TO message_contact');
    }
}
