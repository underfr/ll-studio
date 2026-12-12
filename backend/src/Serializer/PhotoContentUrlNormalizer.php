<?php

declare(strict_types=1);

namespace App\Serializer;

use App\Entity\Photo;
use ArrayObject;
use Symfony\Component\DependencyInjection\Attribute\AsDecorator;
use Symfony\Component\DependencyInjection\Attribute\AutowireDecorated;
use Symfony\Component\Serializer\Normalizer\NormalizerInterface;
use Symfony\Component\Serializer\SerializerAwareInterface;
use Symfony\Component\Serializer\SerializerInterface;
use Vich\UploaderBundle\Storage\StorageInterface;

/**
 * Fills Photo::$contentUrl right before serialization.
 *
 * The database only stores the file name; the public URL depends on the
 * VichUploader mapping (uri_prefix). Computing it here avoids freezing the
 * prefix in the database and having to migrate if the storage folder
 * changes.
 */
#[AsDecorator('api_platform.jsonld.normalizer.item')]
final readonly class PhotoContentUrlNormalizer implements NormalizerInterface, SerializerAwareInterface
{
    public function __construct(
        #[AutowireDecorated]
        private NormalizerInterface $decorated,
        private StorageInterface $storage,
    ) {
    }

    public function normalize(mixed $data, ?string $format = null, array $context = []): ArrayObject|array|string|int|float|bool|null
    {
        if ($data instanceof Photo) {
            $data->setContentUrl($this->storage->resolveUri($data, 'imageFile'));
        }

        return $this->decorated->normalize($data, $format, $context);
    }

    public function supportsNormalization(mixed $data, ?string $format = null, array $context = []): bool
    {
        return $this->decorated->supportsNormalization($data, $format, $context);
    }

    /**
     * @return array<class-string|string, bool|null>
     */
    public function getSupportedTypes(?string $format): array
    {
        return $this->decorated->getSupportedTypes($format);
    }

    /**
     * The Serializer injects itself into the outermost normalizer, that is
     * this decorator: it must be passed on to the decorated normalizer, which
     * needs it to serialize nested relations.
     */
    public function setSerializer(SerializerInterface $serializer): void
    {
        if ($this->decorated instanceof SerializerAwareInterface) {
            $this->decorated->setSerializer($serializer);
        }
    }
}
