<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Factory\CategoryFactory;
use App\Factory\PhotoFactory;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Categories, business rules RG-CAT.
 */
final class CategoryTest extends FunctionalTestCase
{
    private Client $admin;

    #[\Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = $this->loggedIn(UserFactory::new()->admin()->create());
    }

    #[TestDox('CT-FB-60 · a valid category is created')]
    public function testValidCreation(): void
    {
        $this->admin->request('POST', '/api/categories', ['json' => ['name' => 'Spectacle', 'slug' => 'spectacle']]);

        self::assertResponseStatusCodeSame(201);
    }

    /**
     * @return iterable<string, array{array<string, string>, string, string}>
     */
    public static function invalidCategories(): iterable
    {
        yield 'name already taken' => [['name' => 'Voiture', 'slug' => 'automobile'], 'name', 'Cette catégorie existe déjà.'];
        yield 'slug already taken' => [['name' => 'Automobile', 'slug' => 'voiture'], 'slug', 'Ce slug est déjà utilisé.'];
        yield 'invalid slug' => [['name' => 'Automobile', 'slug' => 'Automobile'], 'slug', 'Le slug ne peut contenir que des minuscules, des chiffres et des tirets.'];
    }

    /**
     * @param array<string, string> $body
     */
    #[DataProvider('invalidCategories')]
    #[TestDox('CT-FB-60 · $_dataName: refused on the $field field')]
    public function testInvalidCreation(array $body, string $field, string $message): void
    {
        CategoryFactory::new()->named('Voiture')->create();

        $response = $this->admin->request('POST', '/api/categories', ['json' => $body])->toArray(false);

        self::assertResponseStatusCodeSame(422);
        self::assertContains($message, self::violations($response)[$field] ?? []);
    }

    #[TestDox('CT-FB-61 · the collection is not paginated and follows alphabetical order')]
    public function testCompleteAndSortedCollection(): void
    {
        CategoryFactory::createMany(30);

        $response = $this->anonymous()->request('GET', '/api/categories')->toArray();

        self::assertSame(30, $response['totalItems']);
        self::assertCount(30, $response['member']);
        $names = array_column($response['member'], 'name');
        $sorted = $names;
        sort($sorted);
        self::assertSame($sorted, $names);
    }

    #[TestDox('CT-FB-62 · a category with nothing attached can be deleted')]
    public function testUnusedCategoryDeletion(): void
    {
        $unused = CategoryFactory::createOne();

        $this->admin->request('DELETE', '/api/categories/'.$unused->getId());

        self::assertResponseStatusCodeSame(204);
    }

    #[TestDox('CT-FB-63 · a category still in use is refused with a 409 and a French message, and survives')]
    public function testDeletionRefusedWhenInUse(): void
    {
        $used = CategoryFactory::createOne(['name' => 'Spectacle', 'slug' => 'spectacle']);
        PhotoFactory::createOne(['category' => $used]);

        $response = $this->admin->request('DELETE', '/api/categories/'.$used->getId())->toArray(false);

        // RG-Q-01, decided in #88: a 409 whose message the back office shows as is.
        self::assertResponseStatusCodeSame(409);
        self::assertSame('La catégorie « Spectacle » est encore utilisée par 1 photo. Rattachez-les à une autre catégorie avant de la supprimer.', $response['detail']);

        // RG-CAT-04: the category survives the attempt.
        $this->admin->request('GET', '/api/categories/'.$used->getId());
        self::assertResponseStatusCodeSame(200);
    }
}
