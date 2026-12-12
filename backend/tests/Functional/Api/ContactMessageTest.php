<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use App\Factory\ContactMessageFactory;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Contact messages, business rules RG-MSG.
 *
 * The expected messages repeat the exact strings of the entity, typographic
 * apostrophe included.
 */
final class ContactMessageTest extends FunctionalTestCase
{
    private const array VALID_MESSAGE = [
        'name' => 'Camille Martin',
        'email' => 'camille@exemple.test',
        'subject' => 'Mariage septembre 2026',
        'message' => 'Bonjour, seriez-vous disponible pour un mariage ?',
    ];

    #[TestDox('CT-FB-70 · a visitor sends a message, stored as unread')]
    public function testAVisitorSendsAMessage(): void
    {
        $response = $this->anonymous()->request('POST', '/api/contact_messages', ['json' => self::VALID_MESSAGE])->toArray();

        self::assertResponseStatusCodeSame(201);
        self::assertFalse($response['read']);
    }

    #[TestDox('CT-FB-71 · a visitor cannot send a message already marked as read')]
    public function testReadFlagIgnoredOnSend(): void
    {
        $response = $this->anonymous()->request('POST', '/api/contact_messages', [
            'json' => [...self::VALID_MESSAGE, 'read' => true],
        ])->toArray();

        self::assertResponseStatusCodeSame(201);
        self::assertFalse($response['read']);
    }

    /**
     * @return iterable<string, array{array<string, string>, string, string}>
     */
    public static function invalidMessages(): iterable
    {
        yield 'no name' => [['name' => ''], 'name', 'Merci d’indiquer votre nom.'];
        yield 'no address' => [['email' => ''], 'email', 'Merci d’indiquer votre adresse e-mail.'];
        yield 'invalid address' => [['email' => 'not-an-address'], 'email', 'Cette adresse e-mail n’est pas valide.'];
        yield 'no subject' => [['subject' => ''], 'subject', 'Merci d’indiquer un sujet.'];
        yield 'empty message' => [['message' => ''], 'message', 'Le message ne peut pas être vide.'];
        yield '9-character message' => [['message' => str_repeat('a', 9)], 'message', 'Cette chaîne est trop courte. Elle doit contenir au minimum 10 caractères.'];
        yield '5001-character message' => [['message' => str_repeat('a', 5001)], 'message', 'Cette chaîne est trop longue. Elle doit contenir au maximum 5000 caractères.'];
        yield '101-character name' => [['name' => str_repeat('a', 101)], 'name', 'Cette chaîne est trop longue. Elle doit contenir au maximum 100 caractères.'];
        yield '151-character subject' => [['subject' => str_repeat('a', 151)], 'subject', 'Cette chaîne est trop longue. Elle doit contenir au maximum 150 caractères.'];
    }

    /**
     * @param array<string, string> $overrides
     */
    #[DataProvider('invalidMessages')]
    #[TestDox('CT-FB-72 · $_dataName: refused on the $field field')]
    public function testValidation(array $overrides, string $field, string $message): void
    {
        $response = $this->anonymous()->request('POST', '/api/contact_messages', [
            'json' => [...self::VALID_MESSAGE, ...$overrides],
        ])->toArray(false);

        self::assertResponseStatusCodeSame(422);
        self::assertContains($message, self::violations($response)[$field] ?? []);
    }

    /**
     * @return iterable<string, array{int}>
     */
    public static function boundaryLengths(): iterable
    {
        yield '10 characters' => [10];
        yield '5000 characters' => [5000];
    }

    #[DataProvider('boundaryLengths')]
    #[TestDox('CT-FB-72 · a $length-character message is accepted')]
    public function testBoundariesAccepted(int $length): void
    {
        $this->anonymous()->request('POST', '/api/contact_messages', [
            'json' => [...self::VALID_MESSAGE, 'message' => str_repeat('a', $length)],
        ]);

        self::assertResponseStatusCodeSame(201);
    }

    #[TestDox('CT-FB-73 · only the "read" flag can be changed, the content stays intact')]
    public function testOnlyTheReadFlagChanges(): void
    {
        $message = ContactMessageFactory::createOne(['subject' => 'Original subject']);
        $admin = $this->loggedIn(UserFactory::new()->admin()->create());

        $this->patch($admin, '/api/contact_messages/'.$message->getId(), ['read' => true, 'subject' => 'Rewritten']);
        self::assertResponseStatusCodeSame(200);

        $after = $admin->request('GET', '/api/contact_messages/'.$message->getId())->toArray();
        self::assertTrue($after['read']);
        self::assertSame('Original subject', $after['subject']);
        self::assertSame('ContactMessage', $after['@type']);
        self::assertSame('/api/contexts/ContactMessage', $after['@context']);
        self::assertSame('/api/contact_messages/'.$message->getId(), $after['@id']);
    }

    #[TestDox('CT-FB-74 · the inbox can be filtered on unread messages, 25 per page, newest first')]
    public function testInbox(): void
    {
        ContactMessageFactory::createMany(20);
        ContactMessageFactory::new()->alreadyRead()->many(10)->create();
        $admin = $this->loggedIn(UserFactory::new()->admin()->create());

        $unread = $admin->request('GET', '/api/contact_messages?read=false')->toArray();
        self::assertSame(20, $unread['totalItems']);
        self::assertNotContains(true, array_column($unread['member'], 'read'));

        $all = $admin->request('GET', '/api/contact_messages')->toArray();
        self::assertSame(30, $all['totalItems']);
        self::assertCount(25, $all['member']);
        $dates = array_column($all['member'], 'createdAt');
        $sorted = $dates;
        rsort($sorted);
        self::assertSame($sorted, $dates);
    }
}
