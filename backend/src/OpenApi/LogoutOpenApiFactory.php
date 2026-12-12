<?php

declare(strict_types=1);

namespace App\OpenApi;

use ApiPlatform\OpenApi\Factory\OpenApiFactoryInterface;
use ApiPlatform\OpenApi\Model\Operation;
use ApiPlatform\OpenApi\Model\PathItem;
use ApiPlatform\OpenApi\Model\Response;
use ApiPlatform\OpenApi\OpenApi;
use Symfony\Component\DependencyInjection\Attribute\AsDecorator;
use Symfony\Component\DependencyInjection\Attribute\AutowireDecorated;

/**
 * Documents POST /api/token/invalidate in the OpenAPI specification.
 *
 * Lexik documents /api/login and the refresh bundle documents
 * /api/token/refresh, but logout is only a firewall listener: API Platform
 * has no resource or controller to discover. Without this addition, the only
 * route that closes a session would be missing from the documentation.
 */
#[AsDecorator(decorates: 'api_platform.openapi.factory')]
final readonly class LogoutOpenApiFactory implements OpenApiFactoryInterface
{
    /**
     * @param OpenApiFactoryInterface $decorated factory of API Platform, which builds the specification first
     */
    public function __construct(
        #[AutowireDecorated]
        private OpenApiFactoryInterface $decorated,
    ) {
    }

    /**
     * Adds the logout route to the specification built by API Platform.
     *
     * @param array<string, mixed> $context context given by API Platform, passed on unchanged
     *
     * @return OpenApi the specification, with /api/token/invalidate documented
     */
    public function __invoke(array $context = []): OpenApi
    {
        $openApi = ($this->decorated)($context);

        $openApi->getPaths()->addPath('/api/token/invalidate', new PathItem(post: new Operation(
            operationId: 'token_invalidate_post',
            // Same section as login and refresh.
            tags: ['Login Check'],
            responses: [
                '200' => new Response(description: 'Session closed: the token is deleted and the cookie cleared. Same response if the token was already invalid.'),
                '400' => new Response(description: 'No refresh token in the request.'),
            ],
            summary: 'Close the current session',
            description: 'Reads the refresh token from the "refresh_token" cookie, deletes it from the database '
                .'and clears the cookie. No body nor access token is needed: logging out must remain '
                .'possible once the access token has expired.',
        )));

        return $openApi;
    }
}
