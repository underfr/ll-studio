<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Factory\AlbumFactory;
use App\Factory\PhotoFactory;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Accounts, business rules RG-USR.
 */
final class AccountTest extends FunctionalTestCase
{
    private Client $admin;

    #[\Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = $this->loggedIn(UserFactory::new()->admin()->create(['email' => 'admin@ll-studio.test']));
    }

    /**
     * @return iterable<string, array{array<string, string|null>, string, string}>
     */
    public static function invalidAccounts(): iterable
    {
        yield 'address already in use' => [['email' => 'admin@ll-studio.test'], 'email', 'Un compte existe déjà avec cette adresse e-mail.'];
        yield 'invalid address' => [['email' => 'not-an-address'], 'email', 'Cette valeur n\'est pas une adresse e-mail valide.'];
        yield 'no password' => [['plainPassword' => null], 'plainPassword', 'Cette valeur ne doit pas être vide.'];
        yield '7-character password' => [['plainPassword' => 'Short!7'], 'plainPassword', 'Cette chaîne est trop courte. Elle doit contenir au minimum 8 caractères.'];
        yield 'no first name' => [['firstName' => ''], 'firstName', 'Cette valeur ne doit pas être vide.'];
    }

    /**
     * @param array<string, string|null> $overrides
     */
    #[DataProvider('invalidAccounts')]
    #[TestDox('CT-FB-80 to 83 · $_dataName: refused on the $field field')]
    public function testInvalidCreation(array $overrides, string $field, string $message): void
    {
        $body = array_filter(
            [
                'email' => 'new@ll-studio.test',
                'firstName' => 'New',
                'lastName' => 'Account',
                'plainPassword' => 'SomePassword!2026',
                ...$overrides,
            ],
            static fn (?string $value): bool => null !== $value,
        );

        $response = $this->admin->request('POST', '/api/users', ['json' => $body])->toArray(false);

        self::assertResponseStatusCodeSame(422);
        self::assertContains($message, self::violations($response)[$field] ?? []);
    }

    #[TestDox('CT-FB-82 · a new password replaces the old one; without a password, nothing changes')]
    public function testPasswordChange(): void
    {
        $account = UserFactory::createOne(['email' => 'account@ll-studio.test', 'password' => 'Former!2026']);
        $client = $this->loggedIn($account);

        $this->patch($client, '/api/users/'.$account->getId(), ['firstName' => 'Unchanged']);
        self::assertResponseStatusCodeSame(200);
        self::assertSame(200, $this->loginStatus('account@ll-studio.test', 'Former!2026'));

        $this->patch($client, '/api/users/'.$account->getId(), ['plainPassword' => 'Newest!2026']);
        self::assertResponseStatusCodeSame(200);
        self::assertSame(401, $this->loginStatus('account@ll-studio.test', 'Former!2026'));
        self::assertSame(200, $this->loginStatus('account@ll-studio.test', 'Newest!2026'));
    }

    #[TestDox('CT-FB-83 · accounts are sorted by last name, with their full name')]
    public function testListSortedByLastName(): void
    {
        UserFactory::createOne(['firstName' => 'Zoé', 'lastName' => 'Bernard']);
        UserFactory::createOne(['firstName' => 'Adam', 'lastName' => 'Moreau']);

        $accounts = $this->admin->request('GET', '/api/users')->toArray()['member'];

        $lastNames = array_column($accounts, 'lastName');
        $sorted = $lastNames;
        sort($sorted);
        self::assertSame($sorted, $lastNames);
        self::assertContains('Zoé Bernard', array_column($accounts, 'fullName'));
    }

    #[TestDox('CT-FB-84 · deleting an account keeps its photos and albums, without an author')]
    public function testDeletionWithoutContentLoss(): void
    {
        $author = UserFactory::createOne();
        $photo = PhotoFactory::createOne(['owner' => $author]);
        $album = AlbumFactory::createOne(['owner' => $author]);

        $this->admin->request('DELETE', '/api/users/'.$author->getId());
        self::assertResponseStatusCodeSame(204);

        $photoAfter = $this->admin->request('GET', '/api/photos/'.$photo->getId())->toArray();
        self::assertResponseStatusCodeSame(200);
        self::assertNull($photoAfter['owner'] ?? null);

        $albumAfter = $this->admin->request('GET', '/api/albums/'.$album->getId())->toArray();
        self::assertResponseStatusCodeSame(200);
        self::assertNull($albumAfter['owner'] ?? null);
    }

    /** Status code of a login attempt with the given credentials. */
    private function loginStatus(string $email, string $password): int
    {
        $client = $this->anonymous();
        $client->request('POST', '/api/login', ['json' => ['email' => $email, 'password' => $password]]);

        return $client->getResponse()->getStatusCode();
    }
}
