<?php

declare(strict_types=1);

namespace App\Tests\Functional\Api;

use App\Factory\PhotoFactory;
use App\Tests\Functional\FunctionalTestCase;
use PHPUnit\Framework\Attributes\TestDox;

/**
 * Cross-cutting API rules, RG-COL.
 */
final class CrossCuttingTest extends FunctionalTestCase
{
    #[TestDox('CT-FB-90 · a collection over several pages exposes member, totalItems and the next link')]
    public function testJsonLdFormat(): void
    {
        PhotoFactory::createMany(30);

        $response = $this->anonymous()->request('GET', '/api/photos')->toArray();

        self::assertArrayHasKey('member', $response);
        self::assertSame(30, $response['totalItems']);
        self::assertSame('/api/photos?page=2', $response['view']['next']);
    }

    #[TestDox('CT-FB-92 · the OpenAPI documentation describes login, refresh, logout and /api/me')]
    public function testSessionDocumentation(): void
    {
        $paths = $this->anonymous()->request('GET', '/api/docs.jsonopenapi', [
            'headers' => ['Accept' => 'application/vnd.openapi+json'],
        ])->toArray()['paths'];

        self::assertArrayHasKey('post', $paths['/api/login']);
        self::assertArrayHasKey('post', $paths['/api/token/refresh']);
        self::assertArrayNotHasKey('requestBody', $paths['/api/token/refresh']['post'], 'the token comes from the cookie, not the body');

        // Structure rather than wording: the summaries are documentation
        // prose, free to be reworded without breaking the contract.
        $logout = $paths['/api/token/invalidate']['post'];
        self::assertNotEmpty($logout['summary'] ?? null);
        self::assertArrayHasKey('200', $logout['responses']);
        self::assertArrayHasKey('400', $logout['responses']);

        self::assertNotEmpty($paths['/api/me']['get']['summary'] ?? null);
    }

    #[TestDox('CT-FB-91 · plain JSON format (pending, RG-Q-05)')]
    public function testPlainJsonFormat(): void
    {
        $client = $this->anonymous();
        $client->request('GET', '/api/photos', ['headers' => ['Accept' => 'application/json']]);

        self::markTestIncomplete(\sprintf(
            'RG-Q-05 awaiting a decision: the documentation announces the plain JSON format, the request returns %d.',
            $client->getResponse()->getStatusCode(),
        ));
    }
}
