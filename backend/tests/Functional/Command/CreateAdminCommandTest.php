<?php

declare(strict_types=1);

namespace App\Tests\Functional\Command;

use App\Entity\User;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

/**
 * Administrator account creation command, business rule RG-USR-07.
 *
 * Functional rather than unit: the command is only useful if the created
 * account is really stored and can open a session on the API.
 *
 * The command output stays in French (it is read by the site operator), so
 * the asserted fragments are French. The invokable command derives its
 * argument names from the PHP parameters in kebab case: $firstName and
 * $lastName become first-name and last-name.
 */
final class CreateAdminCommandTest extends FunctionalTestCase
{
    private const string PASSWORD = 'Admin-Trial-2026';

    #[TestDox('CT-FB-85 · the command creates an administrator able to log in')]
    public function testCreationThenLogin(): void
    {
        $tester = $this->tester();
        $tester->setInputs([self::PASSWORD, self::PASSWORD]);

        $tester->execute(['email' => 'created@ll-studio.test', 'first-name' => 'Created', 'last-name' => 'Command']);

        $tester->assertCommandIsSuccessful();
        $admin = $this->account('created@ll-studio.test');
        self::assertNotNull($admin);
        self::assertTrue($admin->isAdmin());
        self::assertSame('Created Command', $admin->getFullName());
        self::assertNotSame(self::PASSWORD, $admin->getPassword());

        $token = $this->anonymous()->request('POST', '/api/login', [
            'json' => ['email' => 'created@ll-studio.test', 'password' => self::PASSWORD],
        ])->toArray()['token'];
        static::createClient()->request('GET', '/api/users', ['headers' => ['Authorization' => 'Bearer '.$token]]);
        self::assertResponseStatusCodeSame(200);
    }

    #[TestDox('CT-FB-85 · missing arguments are asked for one by one')]
    public function testMissingArgumentsAreAsked(): void
    {
        $tester = $this->tester();
        $tester->setInputs(['asked@ll-studio.test', 'First', 'Last', self::PASSWORD, self::PASSWORD]);

        $tester->execute([]);

        $tester->assertCommandIsSuccessful();
        self::assertNotNull($this->account('asked@ll-studio.test'));
    }

    #[TestDox('CT-FB-86 · an address already taken or invalid, or an empty name, is refused without storing anything')]
    public function testInvalidIdentity(): void
    {
        UserFactory::createOne(['email' => 'taken@ll-studio.test']);
        $before = UserFactory::count();

        $tester = $this->tester();
        $tester->execute(['email' => 'taken@ll-studio.test', 'first-name' => 'Duplicate', 'last-name' => 'Account']);
        self::assertSame(Command::INVALID, $tester->getStatusCode());
        self::assertStringContainsString('Adresse e-mail : Un compte existe déjà avec cette adresse e-mail.', $this->flatDisplay($tester));

        $tester->execute(['email' => 'not-an-address', 'first-name' => 'Jean', 'last-name' => '']);
        self::assertSame(Command::INVALID, $tester->getStatusCode());
        self::assertStringContainsString('Adresse e-mail :', $this->flatDisplay($tester));
        self::assertStringContainsString('Nom : Cette valeur ne doit pas être vide.', $this->flatDisplay($tester));

        self::assertSame($before, UserFactory::count());
    }

    #[TestDox('CT-FB-87 · an unconfirmed, too short or missing password is refused without storing anything')]
    public function testInvalidPassword(): void
    {
        $validArguments = ['email' => 'trial@ll-studio.test', 'first-name' => 'Trial', 'last-name' => 'Account'];
        $tester = $this->tester();

        $tester->setInputs([self::PASSWORD, 'something-else']);
        $tester->execute($validArguments);
        self::assertSame(Command::INVALID, $tester->getStatusCode());
        self::assertStringContainsString('ne correspondent pas', $this->flatDisplay($tester));

        $tester->setInputs(['short', 'short']);
        $tester->execute($validArguments);
        self::assertSame(Command::INVALID, $tester->getStatusCode());
        self::assertStringContainsString('Mot de passe : Cette chaîne est trop courte.', $this->flatDisplay($tester));

        // The password is never an argument: with no way to type it, the
        // command refuses rather than create an account without a password.
        $tester->execute($validArguments, ['interactive' => false]);
        self::assertSame(Command::INVALID, $tester->getStatusCode());
        self::assertStringContainsString('se saisit de façon interactive', $this->flatDisplay($tester));

        self::assertNull($this->account('trial@ll-studio.test'));
    }

    private function tester(): CommandTester
    {
        return new CommandTester((new Application(static::bootKernel()))->find('app:create-admin'));
    }

    private function account(string $email): ?User
    {
        return UserFactory::repository()->findOneBy(['email' => $email]);
    }

    /**
     * Command output, with the SymfonyStyle blocks put back on one line:
     * their width depends on the terminal and would split the messages.
     */
    private function flatDisplay(CommandTester $tester): string
    {
        return (string) preg_replace('/\s+/', ' ', $tester->getDisplay());
    }
}
