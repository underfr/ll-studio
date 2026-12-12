<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use ApiPlatform\Symfony\Bundle\Test\ApiTestCase;
use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Entity\User;
use App\Tests\Support\SharedFaker;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Zenstruck\Foundry\Test\Factories;
use Zenstruck\Foundry\Test\ResetDatabase;

/**
 * Base class of the API functional tests.
 *
 * Each test starts from an empty database (ResetDatabase) and creates its own
 * data with the Foundry factories: no test depends on another one, nor on the
 * development fixtures, so any test can run alone or in any order.
 */
abstract class FunctionalTestCase extends ApiTestCase
{
    use Factories;
    use ResetDatabase;

    /**
     * Set explicitly: left to null, API Platform triggers a deprecation, and
     * phpunit.dist.xml fails the suite on any deprecation.
     */
    protected static ?bool $alwaysBootKernel = true;

    protected const string MERGE_PATCH = 'application/merge-patch+json';

    #[\Override]
    protected function setUp(): void
    {
        parent::setUp();

        // The database has just been reset: the Faker uniqueness memory must
        // be reset too, otherwise it would run dry over the suite.
        SharedFaker::instance()->unique(true);

        // The login rate limiter keeps its state in a cache that survives
        // from one test to the next: a test that causes failures would lock
        // the following ones.
        static::getContainer()->get('cache.rate_limiter')->clear();

        (new Filesystem())->remove(self::uploadDirectory());
    }

    /** Client without a token, like a visitor of the public site. */
    protected function anonymous(): Client
    {
        return static::createClient();
    }

    /** Client authenticated as the given account. */
    protected function loggedIn(User $user): Client
    {
        return static::createClient([], [
            'headers' => ['Authorization' => 'Bearer '.$this->token($user)],
        ]);
    }

    /**
     * Access token issued directly by Lexik. Faster than going through
     * /api/login, and without any effect on the rate limiter: the
     * authentication tests, on the other hand, use the real route.
     */
    protected function token(User $user): string
    {
        return static::getContainer()->get(JWTTokenManagerInterface::class)->create($user);
    }

    /** Partial update, in the only format API Platform accepts. */
    protected function patch(Client $client, string $url, array $data): void
    {
        $client->request('PATCH', $url, [
            'headers' => ['Content-Type' => self::MERGE_PATCH],
            'json' => $data,
        ]);
    }

    /**
     * Uploads a photo as multipart/form-data. Structured values (booleans,
     * IRIs) are JSON encoded, as the back office will do: that is what
     * MultipartDecoder knows how to read back.
     *
     * @param array<string, mixed> $fields
     */
    protected function uploadPhoto(Client $client, array $fields, ?UploadedFile $file = null): void
    {
        $parameters = array_map(
            static fn (mixed $value): string => \is_string($value) ? $value : json_encode($value, \JSON_THROW_ON_ERROR),
            $fields,
        );

        $client->request('POST', '/api/photos', [
            'headers' => ['Content-Type' => 'multipart/form-data'],
            'extra' => [
                'parameters' => $parameters,
                'files' => null === $file ? [] : ['imageFile' => $file],
            ],
        ]);
    }

    /**
     * Copy of a reference image, ready to be uploaded. The original is never
     * sent: VichUploader moves the received file.
     */
    protected function image(string $name): UploadedFile
    {
        $source = __DIR__.'/../fixtures/images/'.$name;
        $copy = sys_get_temp_dir().'/'.uniqid('upload-', true).'-'.$name;
        copy($source, $copy);

        return new UploadedFile($copy, $name, null, null, true);
    }

    /** Folder where uploaded files land in the test environment. */
    protected static function uploadDirectory(): string
    {
        return static::getContainer()->getParameter('kernel.project_dir').'/var/test/uploads/photos';
    }

    /**
     * Validation messages of a 422 response, grouped by field.
     *
     * @param array<string, mixed> $response
     *
     * @return array<string, list<string>>
     */
    protected static function violations(array $response): array
    {
        $byField = [];

        foreach ($response['violations'] ?? [] as $violation) {
            $byField[$violation['propertyPath']][] = $violation['message'];
        }

        return $byField;
    }

    /**
     * Identifiers of the items of a JSON-LD collection.
     *
     * @param array<string, mixed> $collection
     *
     * @return list<string>
     */
    protected static function iris(array $collection, string $key = 'member'): array
    {
        return array_map(static fn (array $item): string => $item['@id'], $collection[$key] ?? []);
    }
}
