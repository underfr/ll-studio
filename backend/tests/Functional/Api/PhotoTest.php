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
use Symfony\Component\HttpFoundation\File\UploadedFile;

/**
 * Photographs, business rules RG-PHO, file uploads included.
 */
final class PhotoTest extends FunctionalTestCase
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

    #[TestDox('CT-FB-30 · a valid JPEG is stored, published, served under /uploads/photos and attributed to its uploader')]
    public function testValidUpload(): void
    {
        $created = $this->upload('valid.jpg');

        self::assertResponseStatusCodeSame(201);
        self::assertStringStartsWith('/uploads/photos/', $created['contentUrl']);
        self::assertFileExists(self::uploadDirectory().'/'.$created['filePath']);
        self::assertTrue($created['visible']);

        $detail = $this->admin->request('GET', '/api/photos/'.$created['id'])->toArray();
        self::assertMatchesRegularExpression('#^/api/users/\d+$#', $detail['owner']);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function acceptedFormats(): iterable
    {
        yield 'PNG' => ['valid.png'];
        yield 'WebP' => ['valid.webp'];
    }

    #[DataProvider('acceptedFormats')]
    #[TestDox('CT-FB-31 · the $file format is accepted')]
    public function testAcceptedFormats(string $file): void
    {
        $this->upload($file);

        self::assertResponseStatusCodeSame(201);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function rejectedFormats(): iterable
    {
        yield 'GIF' => ['rejected-format.gif'];
        yield 'PDF' => ['rejected-format.pdf'];
    }

    #[DataProvider('rejectedFormats')]
    #[TestDox('CT-FB-32 · the format of $file is rejected')]
    public function testRejectedFormats(string $file): void
    {
        $response = $this->upload($file);

        self::assertResponseStatusCodeSame(422);
        self::assertStringStartsWith('Format non accepté', self::violations($response)['imageFile'][0]);
    }

    #[TestDox('CT-FB-33 · a file over 8 MB is rejected')]
    public function testFileTooHeavy(): void
    {
        // A valid JPEG followed by 8.5 MB of padding: decoders ignore what
        // follows the end of the image, only the weight is at stake.
        $heavy = sys_get_temp_dir().'/'.uniqid('heavy-', true).'.jpg';
        copy(__DIR__.'/../../fixtures/images/valid.jpg', $heavy);
        file_put_contents($heavy, str_repeat("\0", 8_500_000), \FILE_APPEND);

        $response = $this->upload(new UploadedFile($heavy, 'heavy.jpg', null, null, true));

        self::assertResponseStatusCodeSame(422);
        self::assertStringContainsString('ne doit pas dépasser', self::violations($response)['imageFile'][0]);
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function rejectedDimensions(): iterable
    {
        yield '799 × 600' => ['too-narrow.jpg', "L'image fait 799 px de large, le minimum est 800 px."];
        yield '800 × 599' => ['too-short.jpg', "L'image fait 599 px de haut, le minimum est 600 px."];
        yield '8001 × 800' => ['too-wide.png', "L'image fait 8001 px de large, le maximum est 8000 px."];
    }

    #[DataProvider('rejectedDimensions')]
    #[TestDox('CT-FB-34 · $file is rejected for its dimensions')]
    public function testRejectedDimensions(string $file, string $message): void
    {
        $response = $this->upload($file);

        self::assertResponseStatusCodeSame(422);
        self::assertSame([$message], self::violations($response)['imageFile']);
    }

    #[TestDox('CT-FB-35 · an image of exactly 800 × 600 is accepted, the bounds are inclusive')]
    public function testLowerBoundIncluded(): void
    {
        $this->upload('minimum-size.jpg');

        self::assertResponseStatusCodeSame(201);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function fakeFiles(): iterable
    {
        yield 'text renamed to .jpg' => ['renamed-text.jpg'];
        yield 'JPEG signature without an image' => ['corrupted.jpg'];
    }

    #[DataProvider('fakeFiles')]
    #[TestDox('CT-FB-36 · $file is rejected')]
    public function testFakeFilesRejected(string $file): void
    {
        $response = $this->upload($file);

        self::assertResponseStatusCodeSame(422);
        self::assertArrayHasKey('imageFile', self::violations($response));
    }

    /**
     * @return iterable<string, array{array<string, mixed>, bool, string, string}>
     */
    public static function invalidFields(): iterable
    {
        yield 'no file' => [[], false, 'imageFile', 'Une photo doit être accompagnée de son fichier image.'];
        yield 'no title' => [['title' => ''], true, 'title', 'Cette valeur ne doit pas être vide.'];
        yield '121-character title' => [['title' => str_repeat('a', 121)], true, 'title', 'Cette chaîne est trop longue. Elle doit contenir au maximum 120 caractères.'];
        yield 'no alternative text' => [['alt' => ''], true, 'alt', "Le texte alternatif est obligatoire pour l'accessibilité."];
        yield 'no category' => [['category' => null], true, 'category', 'Une photo doit appartenir à une catégorie.'];
    }

    /**
     * @param array<string, mixed> $overrides
     */
    #[DataProvider('invalidFields')]
    #[TestDox('CT-FB-37 · $_dataName: refused on the $field field')]
    public function testRequiredFields(array $overrides, bool $withFile, string $field, string $message): void
    {
        $fields = array_filter(
            [...$this->validFields(), ...$overrides],
            static fn (mixed $value): bool => null !== $value,
        );

        $this->uploadPhoto($this->admin, $fields, $withFile ? $this->image('valid.jpg') : null);
        $response = $this->admin->getResponse()->toArray(false);

        self::assertResponseStatusCodeSame(422);
        self::assertContains($message, self::violations($response)[$field] ?? []);
    }

    #[TestDox('CT-FB-38 · two uploads of the same file do not overwrite each other')]
    public function testUniqueFileNames(): void
    {
        $first = $this->upload('valid.jpg');
        $second = $this->upload('valid.jpg');

        self::assertNotSame($first['filePath'], $second['filePath']);
        self::assertFileExists(self::uploadDirectory().'/'.$first['filePath']);
        self::assertFileExists(self::uploadDirectory().'/'.$second['filePath']);
    }

    #[TestDox('CT-FB-39 · deleting a photo erases its file and removes it from its album, without touching the album')]
    public function testDeletionWithFile(): void
    {
        $photo = $this->upload('valid.jpg');
        $file = self::uploadDirectory().'/'.$photo['filePath'];
        $album = $this->admin->request('POST', '/api/albums', ['json' => [
            'title' => 'Album',
            'slug' => 'album',
            'category' => '/api/categories/'.$this->category->getId(),
            'photos' => ['/api/photos/'.$photo['id']],
        ]])->toArray();

        $this->admin->request('DELETE', '/api/photos/'.$photo['id']);

        self::assertResponseStatusCodeSame(204);
        self::assertFileDoesNotExist($file);
        $after = $this->admin->request('GET', '/api/albums/'.$album['id'])->toArray();
        self::assertResponseStatusCodeSame(200);
        self::assertSame([], $after['photos']);
    }

    #[TestDox('CT-FB-40 · an update dates the photo, without touching its creation date, and requires the merge-patch format')]
    public function testPartialUpdate(): void
    {
        $photo = PhotoFactory::createOne(['createdAt' => new \DateTimeImmutable('2024-05-11 16:30:00')]);
        $url = '/api/photos/'.$photo->getId();

        $this->patch($this->admin, $url, ['title' => 'New title', 'createdAt' => '2020-01-01T00:00:00+00:00']);
        self::assertResponseStatusCodeSame(200);

        $detail = $this->admin->request('GET', $url)->toArray();
        self::assertSame('New title', $detail['title']);
        self::assertNotEmpty($detail['updatedAt'] ?? null);
        self::assertStringStartsWith('2024-05-11T16:30:00', $detail['createdAt']);

        $this->admin->request('PATCH', $url, ['json' => ['title' => 'Wrong format']]);
        self::assertResponseStatusCodeSame(415);
    }

    #[TestDox('CT-FB-41 · 24 photos per page, newest first, 60 at most on request')]
    public function testPagination(): void
    {
        PhotoFactory::createMany(70);
        $client = $this->anonymous();

        $default = $client->request('GET', '/api/photos')->toArray();
        self::assertCount(24, $default['member']);
        $dates = array_column($default['member'], 'createdAt');
        $sorted = $dates;
        rsort($sorted);
        self::assertSame($sorted, $dates);

        self::assertCount(60, $client->request('GET', '/api/photos?itemsPerPage=60')->toArray()['member']);
        self::assertCount(60, $client->request('GET', '/api/photos?itemsPerPage=100')->toArray()['member']);
        self::assertCount(24, $client->request('GET', '/api/photos?pagination=false')->toArray()['member']);
    }

    #[TestDox('CT-FB-42 · each filter and each sort returns only what it should')]
    public function testFiltersAndSorts(): void
    {
        $car = CategoryFactory::new()->named('Voiture')->create();
        $nogaro = PhotoFactory::createOne([
            'title' => 'Légende orange à Nogaro',
            'description' => 'Porsche sur le circuit',
            'category' => $car,
            'createdAt' => new \DateTimeImmutable('2024-05-11'),
        ]);
        $aurora = PhotoFactory::createOne([
            'title' => 'Aurore boréale',
            'description' => 'Ciel du Grand Nord',
            'category' => $this->category,
            'createdAt' => new \DateTimeImmutable('2025-02-01'),
        ]);
        // Fixed title: a title drawn by Faker could sort before
        // "Aurore boréale" and randomly fail the sort by title.
        $hidden = PhotoFactory::new()->hidden()->create([
            'title' => 'Zénith masqué',
            'category' => $this->category,
            'createdAt' => new \DateTimeImmutable('2023-01-01'),
        ]);
        AlbumFactory::createOne(['slug' => 'nogaro-2024', 'photos' => [$nogaro]]);

        $ids = fn (string $query): array => array_column(
            $this->admin->request('GET', '/api/photos'.$query)->toArray()['member'],
            'id',
        );

        self::assertSame([$nogaro->getId()], $ids('?category.slug=voiture'));
        self::assertSame([$nogaro->getId()], $ids('?albums.slug=nogaro-2024'));
        self::assertSame([$nogaro->getId()], $ids('?title=ORANGE'));
        self::assertSame([$aurora->getId()], $ids('?description=grand+nord'));
        self::assertSame([$aurora->getId()], $ids('?createdAt[after]=2025-01-01'));
        self::assertSame([$hidden->getId()], $ids('?createdAt[before]=2024-01-01'));
        self::assertSame([$hidden->getId()], $ids('?visible=false'));
        self::assertSame([$aurora->getId(), $nogaro->getId(), $hidden->getId()], $ids(''));
        self::assertSame([$hidden->getId(), $nogaro->getId(), $aurora->getId()], $ids('?order[createdAt]=asc'));
        self::assertSame([$aurora->getId(), $nogaro->getId(), $hidden->getId()], $ids('?order[title]=asc'));
    }

    #[TestDox('CT-FB-43 · update date, author and albums only appear in the detail')]
    public function testDetailOnlyFields(): void
    {
        $photo = PhotoFactory::createOne(['owner' => UserFactory::createOne()]);
        AlbumFactory::createOne(['photos' => [$photo]]);
        $this->patch($this->admin, '/api/photos/'.$photo->getId(), ['title' => 'Dated']);

        $item = $this->admin->request('GET', '/api/photos')->toArray()['member'][0];
        $detail = $this->admin->request('GET', '/api/photos/'.$photo->getId())->toArray();

        foreach (['updatedAt', 'owner', 'albums'] as $field) {
            self::assertArrayNotHasKey($field, $item, 'collection: '.$field);
            self::assertArrayHasKey($field, $detail, 'detail: '.$field);
        }
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function jsonLookingTexts(): iterable
    {
        foreach (['2024', '1.50', 'true', 'null', '[]', '{}', '"quoted"'] as $text) {
            yield $text => [$text];
        }
    }

    #[DataProvider('jsonLookingTexts')]
    #[TestDox('CT-FB-44 · the text $text is stored exactly as sent')]
    public function testTextsKeptAsSent(string $text): void
    {
        $this->uploadPhoto(
            $this->admin,
            [...$this->validFields(), 'title' => $text, 'alt' => $text, 'description' => $text],
            $this->image('valid.jpg'),
        );

        self::assertResponseStatusCodeSame(201);
        $created = $this->admin->getResponse()->toArray();
        $stored = $this->admin->request('GET', '/api/photos/'.$created['id'])->toArray();
        self::assertSame([$text, $text, $text], [$stored['title'], $stored['alt'], $stored['description']]);
    }

    #[TestDox('CT-FB-45 · the visibility is read from "true" and "false", any other value is refused')]
    public function testVisibilityConverted(): void
    {
        foreach ([true, false] as $visible) {
            $this->uploadPhoto($this->admin, [...$this->validFields(), 'visible' => $visible], $this->image('valid.jpg'));

            self::assertResponseStatusCodeSame(201);
            self::assertSame($visible, $this->admin->getResponse()->toArray()['visible']);
        }

        foreach (['maybe', '', '1'] as $value) {
            $this->uploadPhoto($this->admin, [...$this->validFields(), 'visible' => $value], $this->image('valid.jpg'));

            self::assertResponseStatusCodeSame(400, 'visible='.$value);
        }

        PhotoFactory::assert()->count(2);
    }

    #[TestDox('CT-FB-46 · a field sent as a list is refused with a 400 that names it')]
    public function testListRefused(): void
    {
        foreach (['title', 'visible', 'category'] as $field) {
            $this->uploadPhoto($this->admin, [...$this->validFields(), $field => ['a']], $this->image('valid.jpg'));

            self::assertResponseStatusCodeSame(400, $field);
            self::assertSame(
                'Le champ « '.$field.' » doit avoir une seule valeur, pas une liste.',
                $this->admin->getResponse()->toArray(false)['detail'],
            );
        }

        PhotoFactory::assert()->empty();
    }

    /**
     * @return array<string, mixed>
     */
    private function validFields(): array
    {
        return [
            'title' => 'Une photographie',
            'alt' => 'Description de la photographie',
            'category' => '/api/categories/'.$this->category->getId(),
        ];
    }

    /**
     * Uploads a reference image (or a prepared file) with valid fields, as
     * the administrator, and returns the decoded response.
     *
     * @return array<string, mixed>
     */
    private function upload(string|UploadedFile $file): array
    {
        $this->uploadPhoto(
            $this->admin,
            $this->validFields(),
            $file instanceof UploadedFile ? $file : $this->image($file),
        );

        return $this->admin->getResponse()->toArray(false);
    }
}
