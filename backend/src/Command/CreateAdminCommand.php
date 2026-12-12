<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\User;
use App\Security\Role;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Ask;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Validator\ConstraintViolationListInterface;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * Creates the back office administrator account (issue #47).
 *
 * Fixtures are the only other place where an administrator is born, and their
 * bundles are not loaded in production. The API POST operation itself
 * requires ROLE_ADMIN. Without this command, a freshly deployed site would
 * have no way to open its back office.
 *
 * The password is never an argument: passed on the command line, it would
 * stay in the shell history and be readable in the process list. It is asked
 * for twice, with hidden input.
 *
 * The texts printed by the command stay in French: they are read by the
 * site operator, like the rest of the interface.
 */
#[AsCommand(
    name: 'app:create-admin',
    description: 'Crée un compte administrateur du back-office',
    help: <<<'HELP'
        Crée un compte doté de ROLE_ADMIN, capable de se connecter au back-office.

        Les arguments absents sont demandés un par un. Le mot de passe est
        toujours saisi de façon masquée, jamais passé en argument :

          <info>php bin/console app:create-admin admin@exemple.fr Prénom Nom</info>

        En production, depuis l'hôte :

          <info>docker compose exec php bin/console app:create-admin</info>

        Les règles sont celles de l'API : adresse valide et inutilisée,
        mot de passe de 8 caractères au moins.
        HELP,
)]
final readonly class CreateAdminCommand
{
    /**
     * Entity field labels, so that errors read as the operator's vocabulary
     * rather than PHP property names.
     */
    private const array FIELD_LABELS = [
        'email' => 'Adresse e-mail',
        'firstName' => 'Prénom',
        'lastName' => 'Nom',
        'plainPassword' => 'Mot de passe',
    ];

    /**
     * @param EntityManagerInterface      $entityManager  persists the new account
     * @param UserPasswordHasherInterface $passwordHasher hashes the password like the login firewall expects
     * @param ValidatorInterface          $validator      applies the User constraints the API applies
     */
    public function __construct(
        private EntityManagerInterface $entityManager,
        private UserPasswordHasherInterface $passwordHasher,
        private ValidatorInterface $validator,
    ) {
    }

    /**
     * Asks for the missing values, validates them like the API would, then
     * saves the account with the administrator role.
     *
     * Arguments left out on the command line are asked for interactively.
     *
     * @param SymfonyStyle $io        console input and output
     * @param string       $email     login address, unique
     * @param string       $firstName first name shown in the back office
     * @param string       $lastName  last name shown in the back office
     *
     * @return int Command::SUCCESS, or Command::FAILURE when the data is invalid or the address is taken
     */
    public function __invoke(
        SymfonyStyle $io,
        #[Argument('Adresse e-mail, qui sert d\'identifiant de connexion'), Ask('Adresse e-mail')]
        string $email,
        #[Argument('Prénom affiché dans le back-office'), Ask('Prénom')]
        string $firstName,
        #[Argument('Nom affiché dans le back-office'), Ask('Nom')]
        string $lastName,
    ): int {
        $admin = (new User())
            ->setEmail(trim($email))
            ->setFirstName(trim($firstName))
            ->setLastName(trim($lastName))
            ->setRoles([Role::ADMIN->value]);

        /*
         * First pass before asking for the password: an address already in
         * use is reported straight away, without making the operator type a
         * password twice for nothing.
         */
        if ($this->reportViolations($io, $this->validator->validate($admin))) {
            return Command::INVALID;
        }

        $password = $io->askHidden('Mot de passe');

        // In non-interactive mode, the question returns null without asking.
        if (null === $password) {
            $io->error('Le mot de passe se saisit de façon interactive : relancez la commande sans --no-interaction.');

            return Command::INVALID;
        }

        if ($password !== $io->askHidden('Confirmation du mot de passe')) {
            $io->error('Les deux saisies du mot de passe ne correspondent pas.');

            return Command::INVALID;
        }

        $admin->setPlainPassword($password);

        // Same groups as the POST /api/users operation.
        if ($this->reportViolations($io, $this->validator->validate($admin, groups: ['Default', 'user:create']))) {
            return Command::INVALID;
        }

        $admin->setPassword($this->passwordHasher->hashPassword($admin, $password));
        $admin->eraseCredentials();

        $this->entityManager->persist($admin);
        $this->entityManager->flush();

        $io->success(\sprintf('Compte administrateur créé pour %s.', $admin->getEmail()));

        return Command::SUCCESS;
    }

    /**
     * Prints the validation violations, one line per invalid field.
     *
     * @return bool true if at least one violation was reported
     */
    private function reportViolations(SymfonyStyle $io, ConstraintViolationListInterface $violations): bool
    {
        if (0 === \count($violations)) {
            return false;
        }

        $lines = [];
        foreach ($violations as $violation) {
            $field = $violation->getPropertyPath();
            $lines[] = \sprintf('%s : %s', self::FIELD_LABELS[$field] ?? $field, $violation->getMessage());
        }

        $io->error($lines);

        return true;
    }
}
