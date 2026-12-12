<?php

declare(strict_types=1);

namespace App\Serializer;

use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Serializer\Encoder\DecoderInterface;

/**
 * Decodes a multipart/form-data request for the serializer.
 *
 * API Platform natively reads only textual request bodies (JSON,
 * JSON-LD...). This decoder rebuilds an associative array from the form
 * fields and files of the request, so that the denormalizer can fill the
 * entity as it would from JSON.
 */
final readonly class MultipartDecoder implements DecoderInterface
{
    public const string FORMAT = 'multipart';

    public function __construct(private RequestStack $requestStack)
    {
    }

    /**
     * @return array<string, mixed>|null
     */
    public function decode(string $data, string $format, array $context = []): ?array
    {
        $request = $this->requestStack->getCurrentRequest();

        if (null === $request) {
            return null;
        }

        return array_map(
            static function (string $element) {
                // A form field only carries text: structured values (arrays
                // of IRIs, booleans) arrive JSON-encoded, so they are decoded
                // when they are.
                $decoded = json_decode($element, true);

                return \JSON_ERROR_NONE === json_last_error() ? $decoded : $element;
            },
            $request->request->all()
        ) + $request->files->all();
    }

    public function supportsDecoding(string $format): bool
    {
        return self::FORMAT === $format;
    }
}
