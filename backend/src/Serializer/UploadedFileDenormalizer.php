<?php

declare(strict_types=1);

namespace App\Serializer;

use Symfony\Component\HttpFoundation\File\File;
use Symfony\Component\Serializer\Normalizer\DenormalizerInterface;

/**
 * Lets a file already present in the decoded data pass through unchanged.
 *
 * Without it, the serializer would try to rebuild a File object from its
 * properties and fail: the instance provided by the request is already the
 * one VichUploader expects.
 */
final class UploadedFileDenormalizer implements DenormalizerInterface
{
    /**
     * Returns the uploaded file unchanged: it is already the object the entity expects.
     *
     * @param mixed                $data    uploaded file taken from the multipart request
     * @param string               $type    expected type
     * @param string|null          $format  input format
     * @param array<string, mixed> $context serializer context
     */
    public function denormalize(mixed $data, string $type, ?string $format = null, array $context = []): File
    {
        \assert($data instanceof File);

        return $data;
    }

    /**
     * @param mixed                $data    value read from the request
     * @param string               $type    expected type
     * @param string|null          $format  input format
     * @param array<string, mixed> $context serializer context
     *
     * @return bool true when the value is already a File
     */
    public function supportsDenormalization(mixed $data, string $type, ?string $format = null, array $context = []): bool
    {
        return $data instanceof File;
    }

    /**
     * @return array<class-string|string, bool|null>
     */
    public function getSupportedTypes(?string $format): array
    {
        return [File::class => true];
    }
}
