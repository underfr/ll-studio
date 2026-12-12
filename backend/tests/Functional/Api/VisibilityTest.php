<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use App\Factory\AlbumFactory;
use App\Factory\CategoryFactory;
use App\Factory\PhotoFactory;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Content visibility, business rules RG-VIS.
 *
 * These rules can only be checked at the functional level: the visibility
 * filter is only enabled during an HTTP request. Querying Doctrine directly
 * would show the hidden content and make the test pass wrongly.
 */
final class VisibilityTest extends FunctionalTestCase
{
    #[TestDox('CT-FB-01 · an anonymous visitor gets a 404 on a hidden photo')]
    public function testAnonymousCannotSeeAHiddenPhoto(): void
    {
        $photo = PhotoFactory::new()->hidden()->create();

        $this->anonymous()->request('GET', '/api/photos/'.$photo->getId());

        self::assertResponseStatusCodeSame(404);
    }

    #[TestDox('CT-FB-02 · the photo collection only contains published photos')]
    public function testPhotoCollectionWithoutHiddenPhotos(): void
    {
        PhotoFactory::createMany(2);
        $hidden = PhotoFactory::new()->hidden()->create();

        $response = $this->anonymous()->request('GET', '/api/photos')->toArray();

        self::assertSame(2, $response['totalItems']);
        self::assertCount(2, $response['member']);
        self::assertNotContains('/api/photos/'.$hidden->getId(), self::iris($response));
    }

    #[TestDox('CT-FB-03 · an album neither exposes nor counts its hidden photo')]
    public function testAlbumWithoutItsHiddenPhoto(): void
    {
        $visible = PhotoFactory::createMany(2);
        $hidden = PhotoFactory::new()->hidden()->create();
        $album = AlbumFactory::createOne(['photos' => [...$visible, $hidden]]);

        $response = $this->anonymous()->request('GET', '/api/albums/'.$album->getId())->toArray();

        self::assertNotContains('/api/photos/'.$hidden->getId(), self::iris($response, 'photos'));
        self::assertCount(2, $response['photos']);
        self::assertSame(2, $response['photoCount']);
    }

    #[TestDox('CT-FB-04 · a hidden cover is returned as null in the album collection')]
    public function testHiddenCoverIsNull(): void
    {
        $cover = PhotoFactory::new()->hidden()->create();
        AlbumFactory::createOne(['coverPhoto' => $cover, 'photos' => [$cover]]);

        $response = $this->anonymous()->request('GET', '/api/albums')->toArray();

        self::assertCount(1, $response['member']);
        self::assertNull($response['member'][0]['coverPhoto'] ?? null);
    }

    #[TestDox('CT-FB-05 · the counter of a category ignores its hidden photos')]
    public function testCategoryCounterWithoutHiddenPhotos(): void
    {
        $category = CategoryFactory::new()->named('Astronomie')->create();
        PhotoFactory::new()->hidden()->create(['category' => $category]);

        $response = $this->anonymous()->request('GET', '/api/categories?slug=astronomie')->toArray();

        self::assertSame(0, $response['member'][0]['photoCount']);
    }

    #[TestDox('CT-FB-06 · a hidden album cannot be found, not even through the photo filter')]
    public function testHiddenAlbumNotFound(): void
    {
        $photo = PhotoFactory::createOne();
        $album = AlbumFactory::createOne(['visible' => false, 'photos' => [$photo]]);
        $client = $this->anonymous();

        $client->request('GET', '/api/albums/'.$album->getId());
        self::assertResponseStatusCodeSame(404);

        $response = $client->request('GET', '/api/photos?albums.slug='.$album->getSlug())->toArray();
        self::assertSame(0, $response['totalItems']);
    }

    #[TestDox('CT-FB-07 · the visible=false filter does not allow listing hidden photos')]
    public function testVisibleFilterDoesNotBypassTheRule(): void
    {
        PhotoFactory::createOne();
        PhotoFactory::new()->hidden()->create();

        $response = $this->anonymous()->request('GET', '/api/photos?visible=false')->toArray();

        self::assertSame(0, $response['totalItems']);
    }

    #[TestDox('CT-FB-08 · an administrator sees all hidden content, counters included')]
    public function testAdministratorSeesEverything(): void
    {
        $category = CategoryFactory::new()->named('Astronomie')->create();
        $visible = PhotoFactory::createOne(['category' => $category]);
        $hidden = PhotoFactory::new()->hidden()->create(['category' => $category]);
        $album = AlbumFactory::createOne(['coverPhoto' => $hidden, 'photos' => [$visible, $hidden]]);
        $hiddenAlbum = AlbumFactory::createOne(['visible' => false, 'photos' => [$visible]]);
        $client = $this->loggedIn(UserFactory::new()->admin()->create());

        $client->request('GET', '/api/photos/'.$hidden->getId());
        self::assertResponseStatusCodeSame(200);

        self::assertSame(2, $client->request('GET', '/api/photos')->toArray()['totalItems']);

        $detail = $client->request('GET', '/api/albums/'.$album->getId())->toArray();
        self::assertContains('/api/photos/'.$hidden->getId(), self::iris($detail, 'photos'));
        self::assertSame(2, $detail['photoCount']);
        self::assertSame('/api/photos/'.$hidden->getId(), $detail['coverPhoto']['@id']);

        self::assertSame(2, $client->request('GET', '/api/categories?slug=astronomie')->toArray()['member'][0]['photoCount']);

        $client->request('GET', '/api/albums/'.$hiddenAlbum->getId());
        self::assertResponseStatusCodeSame(200);
        self::assertSame(1, $client->request('GET', '/api/photos?albums.slug='.$hiddenAlbum->getSlug())->toArray()['totalItems']);
    }

    #[TestDox('CT-FB-09 · an account sees its own hidden content, not that of others')]
    public function testOwnerSeesTheirHiddenContent(): void
    {
        $owner = UserFactory::createOne();
        $other = UserFactory::createOne();
        $hidden = PhotoFactory::new()->hidden()->create(['owner' => $owner]);
        $album = AlbumFactory::createOne(['photos' => [$hidden]]);

        $client = $this->loggedIn($owner);
        $client->request('GET', '/api/photos/'.$hidden->getId());
        self::assertResponseStatusCodeSame(200);
        self::assertContains(
            '/api/photos/'.$hidden->getId(),
            self::iris($client->request('GET', '/api/albums/'.$album->getId())->toArray(), 'photos'),
        );

        $this->loggedIn($other)->request('GET', '/api/photos/'.$hidden->getId());
        self::assertResponseStatusCodeSame(404);
    }

    #[TestDox('CT-FB-10 · responses vary on the Authorization header')]
    public function testResponsesVaryOnTheToken(): void
    {
        $response = $this->anonymous()->request('GET', '/api/photos');

        $vary = implode(',', $response->getHeaders()['vary'] ?? []);
        self::assertStringContainsStringIgnoringCase('Authorization', $vary);
    }
}
