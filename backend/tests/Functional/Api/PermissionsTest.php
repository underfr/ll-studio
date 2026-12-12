<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Entity\Album;
use App\Entity\Category;
use App\Entity\ContactMessage;
use App\Entity\Photo;
use App\Entity\User;
use App\Factory\AlbumFactory;
use App\Factory\CategoryFactory;
use App\Factory\ContactMessageFactory;
use App\Factory\PhotoFactory;
use App\Factory\UserFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Access permissions, business rules RG-DRT.
 *
 * The RG-DRT-01 matrix is replayed cell by cell: one resource, one operation,
 * one profile, one expected status. Each cell starts from a fresh database, so
 * a deletion does not distort the next cell.
 */
final class PermissionsTest extends FunctionalTestCase
{
    private const array PROFILES = ['anonymous', 'account', 'owner', 'admin'];

    /**
     * Operation, then the expected status for each profile in the order of
     * PROFILES. Mirrors the RG-DRT-01 table of the business rules.
     */
    private const array MATRIX = [
        'list photos' => ['GET photos', [200, 200, 200, 200]],
        'get a photo' => ['GET photo', [200, 200, 200, 200]],
        'create a photo' => ['POST photo', [401, 403, 403, 201]],
        'update a photo' => ['PATCH photo', [401, 403, 200, 200]],
        'delete a photo' => ['DELETE photo', [401, 403, 204, 204]],
        'list albums' => ['GET albums', [200, 200, 200, 200]],
        'get an album' => ['GET album', [200, 200, 200, 200]],
        'create an album' => ['POST album', [401, 403, 403, 201]],
        'update an album' => ['PATCH album', [401, 403, 200, 200]],
        'delete an album' => ['DELETE album', [401, 403, 204, 204]],
        'list categories' => ['GET categories', [200, 200, 200, 200]],
        'get a category' => ['GET category', [200, 200, 200, 200]],
        'create a category' => ['POST category', [401, 403, 403, 201]],
        'update a category' => ['PATCH category', [401, 403, 403, 200]],
        'delete a category' => ['DELETE category', [401, 403, 403, 204]],
        'send a message' => ['POST message', [201, 201, 201, 201]],
        'list messages' => ['GET messages', [401, 403, 403, 200]],
        'get a message' => ['GET message', [401, 403, 403, 200]],
        'mark a message as read' => ['PATCH message', [401, 403, 403, 200]],
        'delete a message' => ['DELETE message', [401, 403, 403, 204]],
        'list accounts' => ['GET accounts', [401, 403, 403, 200]],
        'get one\'s own account' => ['GET own-account', [401, 200, 200, 200]],
        'get one\'s own account through /api/me' => ['GET me', [401, 200, 200, 200]],
        'get someone else\'s account' => ['GET other-account', [401, 403, 403, 200]],
        'create an account' => ['POST account', [401, 403, 403, 201]],
        'update one\'s own account' => ['PATCH own-account', [401, 200, 200, 200]],
        'update someone else\'s account' => ['PATCH other-account', [401, 403, 403, 200]],
        'delete an account' => ['DELETE other-account', [401, 403, 403, 204]],
    ];

    /**
     * @return iterable<string, array{string, string, int}>
     */
    public static function matrix(): iterable
    {
        foreach (self::MATRIX as $label => [$operation, $expectedStatuses]) {
            foreach (self::PROFILES as $rank => $profile) {
                yield $label.', '.$profile => [$profile, $operation, $expectedStatuses[$rank]];
            }
        }
    }

    #[DataProvider('matrix')]
    #[TestDox('CT-FB-21 · $operation by the $profile profile returns $expected')]
    public function testPermissionMatrix(string $profile, string $operation, int $expected): void
    {
        $world = $this->world();
        $client = 'anonymous' === $profile ? $this->anonymous() : $this->loggedIn($world[$profile]);

        [$method, $target] = explode(' ', $operation);
        $this->performOperation($client, $method, $target, $world, $profile);

        self::assertResponseStatusCodeSame($expected);
    }

    #[TestDox('CT-FB-22 · updating or deleting someone else\'s hidden content returns 404, not 403')]
    public function testSomeoneElsesHiddenContentNotFound(): void
    {
        $hidden = PhotoFactory::new()->hidden()->create(['owner' => UserFactory::createOne()]);
        $client = $this->loggedIn(UserFactory::createOne());

        $this->patch($client, '/api/photos/'.$hidden->getId(), ['title' => 'Hijacked']);
        self::assertResponseStatusCodeSame(404);

        $client->request('DELETE', '/api/photos/'.$hidden->getId());
        self::assertResponseStatusCodeSame(404);
    }

    #[TestDox('CT-FB-23 · an account can neither read nor grant itself a role')]
    public function testAccountCannotGrantItselfARole(): void
    {
        $account = UserFactory::createOne();
        $client = $this->loggedIn($account);

        $this->patch($client, '/api/users/'.$account->getId(), ['roles' => ['ROLE_ADMIN'], 'firstName' => 'Ambitious']);
        self::assertResponseIsSuccessful();

        $ownView = $client->request('GET', '/api/users/'.$account->getId())->toArray();
        self::assertSame('Ambitious', $ownView['firstName']);
        self::assertArrayNotHasKey('roles', $ownView);

        $seenByTheAdmin = $this->loggedIn(UserFactory::new()->admin()->create())
            ->request('GET', '/api/users/'.$account->getId())->toArray();
        self::assertNotContains('ROLE_ADMIN', $seenByTheAdmin['roles']);
    }

    #[TestDox('CT-FB-24 · an unknown or duplicated role is refused')]
    public function testInvalidRoles(): void
    {
        $client = $this->loggedIn(UserFactory::new()->admin()->create());

        foreach ([['ROLE_SUPER_ADMIN'], ['ROLE_ADMIN', 'ROLE_ADMIN']] as $rank => $roles) {
            $client->request('POST', '/api/users', ['json' => [
                'email' => 'roles-'.$rank.'@ll-studio.test',
                'firstName' => 'Test',
                'lastName' => 'Roles',
                'plainPassword' => 'SomePassword!2026',
                'roles' => $roles,
            ]]);

            self::assertResponseStatusCodeSame(422);
        }
    }

    #[TestDox('CT-FB-25 · the author of a photo is its uploader, whatever the request says')]
    public function testAuthorDeducedFromTheToken(): void
    {
        $admin = UserFactory::new()->admin()->create();
        $impersonated = UserFactory::createOne();
        $client = $this->loggedIn($admin);

        $this->uploadPhoto($client, [
            'title' => 'Upload',
            'alt' => 'Upload',
            'category' => '/api/categories/'.CategoryFactory::createOne()->getId(),
            'owner' => '/api/users/'.$impersonated->getId(),
        ], $this->image('valid.jpg'));
        self::assertResponseStatusCodeSame(201);

        $created = $client->getResponse()->toArray();
        $detail = $client->request('GET', '/api/photos/'.$created['id'])->toArray();

        self::assertSame('/api/users/'.$admin->getId(), $detail['owner']);
    }

    /**
     * Accounts and content of one matrix cell.
     *
     * @return array{account: User, owner: User, admin: User, other: User, photo: Photo, album: Album, category: Category, unusedCategory: Category, message: ContactMessage}
     */
    private function world(): array
    {
        $owner = UserFactory::createOne();
        $category = CategoryFactory::createOne();

        return [
            'account' => UserFactory::createOne(),
            'owner' => $owner,
            'admin' => UserFactory::new()->admin()->create(),
            'other' => UserFactory::createOne(),
            'photo' => PhotoFactory::createOne(['owner' => $owner, 'category' => $category]),
            'album' => AlbumFactory::createOne(['owner' => $owner, 'category' => $category]),
            'category' => $category,
            // With no photo nor album attached: only an unused category can be
            // deleted (RG-CAT-04).
            'unusedCategory' => CategoryFactory::createOne(),
            'message' => ContactMessageFactory::createOne(),
        ];
    }

    /**
     * @param array<string, object> $world
     */
    private function performOperation(Client $client, string $method, string $target, array $world, string $profile): void
    {
        // "Own" account: the one of the logged-in profile. The anonymous
        // profile has none, so the owner's account is targeted instead.
        $ownAccount = $world['anonymous' === $profile ? 'owner' : $profile];
        $categoryIri = '/api/categories/'.$world['category']->getId();

        $url = match ($target) {
            'photos' => '/api/photos',
            'photo' => '/api/photos/'.$world['photo']->getId(),
            'albums' => '/api/albums',
            'album' => 'POST' === $method ? '/api/albums' : '/api/albums/'.$world['album']->getId(),
            'categories' => '/api/categories',
            'category' => match ($method) {
                'POST' => '/api/categories',
                'DELETE' => '/api/categories/'.$world['unusedCategory']->getId(),
                default => '/api/categories/'.$world['category']->getId(),
            },
            'message' => 'POST' === $method ? '/api/contact_messages' : '/api/contact_messages/'.$world['message']->getId(),
            'messages' => '/api/contact_messages',
            'accounts' => '/api/users',
            'account' => '/api/users',
            'own-account' => '/api/users/'.$ownAccount->getId(),
            'other-account' => '/api/users/'.$world['other']->getId(),
            'me' => '/api/me',
        };

        if ('POST' === $method && 'photo' === $target) {
            $this->uploadPhoto($client, ['title' => 'New', 'alt' => 'New', 'category' => $categoryIri], $this->image('valid.jpg'));

            return;
        }

        $body = match ($method.' '.$target) {
            'POST album' => ['title' => 'New album', 'slug' => 'new-album', 'category' => $categoryIri],
            'POST category' => ['name' => 'New', 'slug' => 'new'],
            'POST message' => ['name' => 'Visitor', 'email' => 'visitor@exemple.test', 'subject' => 'Bonjour', 'message' => 'Un message assez long.'],
            'POST account' => ['email' => 'created@ll-studio.test', 'firstName' => 'Created', 'lastName' => 'Account', 'plainPassword' => 'SomePassword!2026'],
            'PATCH photo', 'PATCH album' => ['title' => 'Edited title'],
            'PATCH category' => ['name' => 'Renamed'],
            'PATCH message' => ['read' => true],
            'PATCH own-account', 'PATCH other-account' => ['firstName' => 'Edited'],
            default => null,
        };

        match ($method) {
            'PATCH' => $this->patch($client, $url, $body),
            'POST' => $client->request('POST', $url, ['json' => $body]),
            default => $client->request($method, $url),
        };
    }
}
