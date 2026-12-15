<?php

declare(strict_types=1);

namespace App\Serializer;

use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Serializer\Encoder\DecoderInterface;
use Symfony\Component\Serializer\Exception\NotEncodableValueException;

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
    /**
     * Format name that the POST operation of Photo maps to multipart/form-data.
     */
    public const string FORMAT = 'multipart';

    /**
     * Fields that hold a boolean, sent as "true" or "false". Every other field
     * is text and keeps the exact value sent: a title may be "2024" or "null".
     */
    private const array BOOLEAN_FIELDS = ['visible'];

    /**
     * @param RequestStack $requestStack gives access to the parsed fields and files of the current request
     */
    public function __construct(private RequestStack $requestStack)
    {
    }

    /**
     * @return array<string, mixed>|null
     *
     * @throws NotEncodableValueException when a field is sent as an array, such as title[]=... (API Platform answers 400)
     */
    public function decode(string $data, string $format, array $context = []): ?array
    {
        $request = $this->requestStack->getCurrentRequest();

        if (null === $request) {
            return null;
        }

        $fields = $request->request->all() + $request->files->all();

        foreach ($fields as $name => $value) {
            if (\is_array($value)) {
                throw new NotEncodableValueException(\sprintf('Le champ « %s » doit avoir une seule valeur, pas une liste.', $name));
            }

            if (\in_array($name, self::BOOLEAN_FIELDS, true)) {
                $fields[$name] = match ($value) {
                    'true' => true,
                    'false' => false,
                    // Left as sent: the denormalizer refuses it with a 400.
                    default => $value,
                };
            }
        }

        return $fields;
    }

    /**
     * @param string $format format negotiated by API Platform
     *
     * @return bool true for multipart requests only
     */
    public function supportsDecoding(string $format): bool
    {
        return self::FORMAT === $format;
    }
}
