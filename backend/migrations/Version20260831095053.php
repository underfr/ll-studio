<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Refresh token table (GesdinetJWTRefreshTokenBundle).
 */
final class Version20260831095053 extends AbstractMigration
{
    /**
     * Summary shown by doctrine:migrations:status and list.
     */
    public function getDescription(): string
    {
        return 'Adds the refresh_token table.';
    }

    /**
     * Creates the table that stores refresh tokens.
     *
     * @param Schema $schema schema before the migration, unused: the SQL is written out
     */
    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE refresh_token (refresh_token VARCHAR(128) NOT NULL, username VARCHAR(255) NOT NULL, valid DATETIME NOT NULL, family VARCHAR(32) DEFAULT NULL, family_valid DATETIME DEFAULT NULL, id INT AUTO_INCREMENT NOT NULL, UNIQUE INDEX UNIQ_C74F2195C74F2195 (refresh_token), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4');
    }

    /**
     * Drops the refresh token table; every open session is lost.
     *
     * @param Schema $schema schema before the rollback, unused
     */
    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE refresh_token');
    }
}
