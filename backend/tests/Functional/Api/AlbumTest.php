<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Entity\Category;
use App\Factory\AlbumFactory;
use App\Factory\CategoryFactory;
use App\Factory\PhotoFactory;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Albums (photo series), business rules RG-ALB.
 */
final class AlbumTest extends FunctionalTestCase
{
    private Client $admin;

    private Category $category;

    #[\Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->category = CategoryFactory::createOne();
        $this->admin = $this->loggedIn(UserFactory::new()->admin()->create());
    }

    #[TestDox('CT-FB-50 · a valid album is created')]
    public function testValidCreation(): void
    {
        $this->create([]);

        self::assertResponseStatusCodeSame(201);
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string, string}>
     */
    public static function invalidAlbums(): iterable
    {
        yield 'slug with capitals and spaces' => [['slug' => 'Puy Du Fou'], 'slug', 'Le slug ne peut contenir que des minuscules, des chiffres et des tirets.'];
        yield 'slug already in use' => [['slug' => 'already-taken'], 'slug', 'Ce slug est déjà utilisé par un autre album.'];
        yield 'no category' => [['category' => null], 'category', 'Un album doit appartenir à une catégorie.'];
        yield '121-character title' => [['title' => str_repeat('a', 121)], 'title', 'Cette chaîne est trop longue. Elle doit contenir au maximum 120 caractères.'];
    }

    /**
     * @param array<string, mixed> $overrides
     */
    #[DataProvider('invalidAlbums')]
    #[TestDox('CT-FB-50 · $_dataName: refused on the $field field')]
    public function testInvalidCreation(array $overrides, string $field, string $message): void
    {
        AlbumFactory::createOne(['slug' => 'already-taken']);

        $response = $this->create($overrides);

        self::assertResponseStatusCodeSame(422);
        self::assertContains($message, self::violations($response)[$field] ?? []);
    }

    #[TestDox('CT-FB-51 · sending the photos replaces the composition, without adding to it')]
    public function testCompositionReplaced(): void
    {
        [$one, $two, $three] = PhotoFactory::createMany(3);
        $album = AlbumFactory::createOne(['photos' => [$one, $two]]);

        $this->patch($this->admin, '/api/albums/'.$album->getId(), ['photos' => ['/api/photos/'.$three->getId()]]);
        self::assertResponseStatusCodeSame(200);

        $detail = $this->admin->request('GET', '/api/albums/'.$album->getId())->toArray();
        self::assertSame(['/api/photos/'.$three->getId()], self::iris($detail, 'photos'));
    }

    #[TestDox('CT-FB-52 · deleting an album does not delete its photos')]
    public function testDeletionWithoutPhotoLoss(): void
    {
        $photo = PhotoFactory::createOne();
        $album = AlbumFactory::createOne(['photos' => [$photo]]);

        $this->admin->request('DELETE', '/api/albums/'.$album->getId());
        self::assertResponseStatusCodeSame(204);

        $this->admin->request('GET', '/api/photos/'.$photo->getId());
        self::assertResponseStatusCodeSame(200);
    }

    #[TestDox('CT-FB-53 · a photo can appear in two albums')]
    public function testPhotoInTwoAlbums(): void
    {
        $photo = PhotoFactory::createOne();
        $first = AlbumFactory::createOne(['photos' => [$photo]]);
        $second = AlbumFactory::createOne(['photos' => [$photo]]);
        $iri = '/api/photos/'.$photo->getId();

        foreach ([$first, $second] as $album) {
            self::assertContains($iri, self::iris($this->admin->request('GET', '/api/albums/'.$album->getId())->toArray(), 'photos'));
        }
        self::assertCount(2, $this->admin->request('GET', $iri)->toArray()['albums']);
    }

    #[TestDox('CT-FB-54 · the photo list only appears in the album detail')]
    public function testPhotosInDetailOnly(): void
    {
        $album = AlbumFactory::createOne(['photos' => PhotoFactory::createMany(2)]);

        $item = $this->admin->request('GET', '/api/albums')->toArray()['member'][0];
        $detail = $this->admin->request('GET', '/api/albums/'.$album->getId())->toArray();

        self::assertArrayNotHasKey('photos', $item);
        self::assertCount(2, $detail['photos']);
        self::assertSame(2, $item['photoCount']);
    }

    #[TestDox('CT-FB-55 · 12 albums per page, newest first')]
    public function testPagination(): void
    {
        AlbumFactory::createMany(15);

        $page = $this->anonymous()->request('GET', '/api/albums')->toArray();

        self::assertSame(15, $page['totalItems']);
        self::assertCount(12, $page['member']);
        $dates = array_column($page['member'], 'createdAt');
        $sorted = $dates;
        rsort($sorted);
        self::assertSame($sorted, $dates);
    }

    #[TestDox('CT-FB-56 · an album can do without a cover, including when its cover is deleted')]
    public function testOptionalCover(): void
    {
        $withoutCover = $this->create([]);
        self::assertResponseStatusCodeSame(201);
        self::assertNull($withoutCover['coverPhoto'] ?? null);

        $cover = PhotoFactory::createOne();
        $album = AlbumFactory::createOne(['coverPhoto' => $cover, 'photos' => [$cover]]);

        $this->admin->request('DELETE', '/api/photos/'.$cover->getId());
        self::assertResponseStatusCodeSame(204);

        $after = $this->admin->request('GET', '/api/albums/'.$album->getId())->toArray();
        self::assertResponseStatusCodeSame(200);
        self::assertNull($after['coverPhoto'] ?? null);
    }

    #[TestDox('CT-FB-57 · each filter and each sort returns only what it should')]
    public function testFiltersAndSorts(): void
    {
        $car = CategoryFactory::new()->named('Voiture')->create();
        $nogaro = AlbumFactory::createOne(['title' => 'Nogaro 2024', 'slug' => 'nogaro-2024', 'category' => $car, 'createdAt' => new \DateTimeImmutable('2024-05-11')]);
        $puy = AlbumFactory::createOne(['title' => 'Puy du Fou 2024', 'slug' => 'puy-du-fou-2024', 'category' => $this->category, 'createdAt' => new \DateTimeImmutable('2024-08-18')]);
        $hidden = AlbumFactory::createOne(['title' => 'Draft', 'slug' => 'draft', 'visible' => false, 'createdAt' => new \DateTimeImmutable('2023-01-01')]);

        $ids = fn (string $query): array => array_column(
            $this->admin->request('GET', '/api/albums'.$query)->toArray()['member'],
            'id',
        );

        self::assertSame([$nogaro->getId()], $ids('?slug=nogaro-2024'));
        self::assertSame([$nogaro->getId()], $ids('?category.slug=voiture'));
        self::assertSame([$puy->getId()], $ids('?title=FOU'));
        self::assertSame([$hidden->getId()], $ids('?visible=false'));
        self::assertSame([$puy->getId(), $nogaro->getId(), $hidden->getId()], $ids(''));
        self::assertSame([$hidden->getId(), $nogaro->getId(), $puy->getId()], $ids('?order[createdAt]=asc'));
        self::assertSame([$hidden->getId(), $nogaro->getId(), $puy->getId()], $ids('?order[title]=asc'));
    }

    /**
     * Creates an album through the API, valid unless overridden.
     *
     * @param array<string, mixed> $overrides
     *
     * @return array<string, mixed>
     */
    private function create(array $overrides): array
    {
        $body = array_filter(
            [
                'title' => 'New album',
                'slug' => 'new-album',
                'category' => '/api/categories/'.$this->category->getId(),
                ...$overrides,
            ],
            static fn (mixed $value): bool => null !== $value,
        );

        return $this->admin->request('POST', '/api/albums', ['json' => $body])->toArray(false);
    }
}
