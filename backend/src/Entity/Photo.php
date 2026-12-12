<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\BooleanFilter;
use ApiPlatform\Doctrine\Orm\Filter\DateFilter;
use ApiPlatform\Doctrine\Orm\Filter\OrderFilter;
use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Metadata\ApiFilter;
use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use ApiPlatform\OpenApi\Model\Operation as OpenApiOperation;
use ApiPlatform\OpenApi\Model\RequestBody;
use App\State\PhotoUploadProcessor;
use App\Repository\PhotoRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\HttpFoundation\File\File;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;
use Vich\UploaderBundle\Mapping\Attribute as Vich;

/**
 * A photograph of the gallery. The file itself is stored on disk; the entity
 * only keeps its relative path (see issue #14).
 */
#[ApiResource(
    description: 'Photographs of the gallery.',
    operations: [
        new GetCollection(
            security: "is_granted('PUBLIC_ACCESS')",
            openapi: new OpenApiOperation(
                summary: 'List photos',
                description: "Paginated collection (24 items by default), sorted from newest to oldest.\n\n"
                    ."Available filters: `category.slug`, `albums.slug`, `visible`, `createdAt[after]`/`createdAt[before]`, "
                    ."case-insensitive search on `title` and `description`, sorting with `order[createdAt]` or `order[title]`.",
            ),
        ),
        new Get(
            normalizationContext: ['groups' => ['photo:read', 'photo:item:read']],
            security: "is_granted('PUBLIC_ACCESS')",
            openapi: new OpenApiOperation(
                summary: 'Get a photo',
                description: 'Adds to the list view the last modification date, the owner and the albums the photo appears in.',
            ),
        ),
        new Post(
            inputFormats: ['multipart' => ['multipart/form-data']],
            security: "is_granted('ROLE_ADMIN')",
            validationContext: ['groups' => ['Default', 'photo:create']],
            processor: PhotoUploadProcessor::class,
            openapi: new OpenApiOperation(
                summary: 'Upload a photo',
                description: 'Back office only. The request is multipart/form-data: the file in '
                    .'`imageFile`, the metadata in the other fields. The owner is derived from the token and cannot '
                    .'be sent. File constraints: JPEG, PNG or WebP, 8 MB at most, between 800 × 600 '
                    .'and 8000 × 8000 pixels.',
                requestBody: new RequestBody(
                    content: new \ArrayObject([
                        'multipart/form-data' => [
                            'schema' => [
                                'type' => 'object',
                                'required' => ['imageFile', 'title', 'alt', 'category'],
                                'properties' => [
                                    'imageFile' => ['type' => 'string', 'format' => 'binary'],
                                    'title' => ['type' => 'string', 'example' => 'Légende orange à Nogaro'],
                                    'alt' => ['type' => 'string', 'example' => 'Porsche Jägermeister orange sur le circuit de Nogaro'],
                                    'description' => ['type' => 'string'],
                                    'category' => ['type' => 'string', 'example' => '/api/categories/4'],
                                    'visible' => ['type' => 'boolean', 'example' => true],
                                ],
                            ],
                        ],
                    ]),
                ),
            ),
        ),
        new Patch(
            security: "is_granted('CONTENT_EDIT', object)",
            openapi: new OpenApiOperation(
                summary: 'Update a photo',
                description: 'Partial update: only the fields sent are modified.',
            ),
        ),
        new Delete(
            security: "is_granted('CONTENT_DELETE', object)",
            openapi: new OpenApiOperation(summary: 'Delete a photo'),
        ),
    ],
    normalizationContext: ['groups' => ['photo:read']],
    denormalizationContext: ['groups' => ['photo:write']],
    order: ['createdAt' => 'DESC'],
    paginationItemsPerPage: 24,
)]
#[ApiFilter(SearchFilter::class, properties: [
    'title' => 'ipartial',
    'description' => 'ipartial',
    'category' => 'exact',
    'category.slug' => 'exact',
    'albums' => 'exact',
    'albums.slug' => 'exact',
])]
#[ApiFilter(BooleanFilter::class, properties: ['visible'])]
#[ApiFilter(DateFilter::class, properties: ['createdAt'])]
#[ApiFilter(OrderFilter::class, properties: ['createdAt', 'title'], arguments: ['orderParameterName' => 'order'])]
#[ORM\Entity(repositoryClass: PhotoRepository::class)]
#[ORM\Table(name: 'photo')]
#[ORM\Index(name: 'idx_photo_visible_created', columns: ['visible', 'created_at'])]
#[ORM\HasLifecycleCallbacks]
#[Vich\Uploadable]
class Photo
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['photo:read', 'album:read', 'album:item:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 120)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 120)]
    #[ApiProperty(description: 'Title shown under the photo and in the lightbox.', example: 'Légende orange à Nogaro')]
    #[Groups(['photo:read', 'photo:write', 'album:read', 'album:item:read'])]
    private string $title = '';

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['photo:read', 'photo:write', 'album:item:read'])]
    private ?string $description = null;

    /**
     * Alternative text, mandatory for accessibility (see issue #33).
     */
    #[ORM\Column(type: 'text')]
    #[Assert\NotBlank(message: "Le texte alternatif est obligatoire pour l'accessibilité.")]
    #[ApiProperty(description: 'Alternative text, mandatory: screen readers read it and browsers show it when the image fails to load.', example: 'Porsche Jägermeister orange n°64 sur le circuit de Nogaro')]
    #[Groups(['photo:read', 'photo:write', 'album:read', 'album:item:read'])]
    private string $alt = '';

    /**
     * Name of the file on disk, set by VichUploader.
     */
    // No NotBlank: VichUploader fills this column at flush time, that is
    // after validation. imageFile carries the "required on creation"
    // constraint instead.
    #[ORM\Column(length: 255, unique: true)]
    #[Assert\Length(max: 255)]
    #[ApiProperty(
        description: 'Name of the file stored on disk. Set by VichUploader when the file is uploaded, not writable directly.',
        example: 'legende-orange-a-nogaro-68b3f1c2d4e5a.jpg',
    )]
    #[Groups(['photo:read', 'album:read', 'album:item:read'])]
    private string $filePath = '';

    /**
     * Uploaded file. It is not persisted: VichUploader writes it to disk and
     * fills $filePath.
     *
     * The constraints below are the last barrier before writing to disk:
     * the client-side check is a convenience, not a security measure, and a
     * direct API call bypasses it.
     */
    #[Assert\Image(
        // Deliberately below the PHP (upload_max_filesize 12M) and Nginx
        // (client_max_body_size 16m) limits, so that an oversized file comes
        // back as a readable validation error rather than a 413.
        maxSize: '8M',
        maxSizeMessage: "L'image ne doit pas dépasser {{ limit }} {{ suffix }} (fichier reçu : {{ size }} {{ suffix }}).",
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        mimeTypesMessage: 'Format non accepté ({{ type }}). Formats autorisés : JPEG, PNG et WebP.',
        // Below this, the image does not hold up in the gallery grid nor in
        // the lightbox.
        minWidth: 800,
        minWidthMessage: "L'image fait {{ width }} px de large, le minimum est {{ min_width }} px.",
        minHeight: 600,
        minHeightMessage: "L'image fait {{ height }} px de haut, le minimum est {{ min_height }} px.",
        // Above this, it is an archive file: it has no place on the web.
        maxWidth: 8000,
        maxWidthMessage: "L'image fait {{ width }} px de large, le maximum est {{ max_width }} px.",
        maxHeight: 8000,
        maxHeightMessage: "L'image fait {{ height }} px de haut, le maximum est {{ max_height }} px.",
        // A file whose header claims to be an image but that GD cannot decode
        // is rejected: the extension and the MIME type are easy to forge.
        detectCorrupted: true,
        corruptedMessage: "Le fichier n'est pas une image exploitable ou est endommagé.",
    )]
    #[ApiProperty(
        description: 'Image file. Send it as multipart/form-data on POST /api/photos.',
        readable: false,
    )]
    #[Assert\NotNull(message: 'Une photo doit être accompagnée de son fichier image.', groups: ['photo:create'])]
    #[Groups(['photo:write'])]
    #[Vich\UploadableField(mapping: 'photo_image', fileNameProperty: 'filePath')]
    private ?File $imageFile = null;

    /**
     * Public URL of the image, computed by PhotoContentUrlNormalizer from the
     * VichUploader mapping. Read only.
     */
    #[ApiProperty(
        description: 'Public URL of the image, served by Nginx.',
        example: '/uploads/photos/legende-orange-a-nogaro-68b3f1c2d4e5a.jpg',
        writable: false,
    )]
    #[Groups(['photo:read', 'album:read', 'album:item:read'])]
    private ?string $contentUrl = null;

    /**
     * A hidden photo stays in the database but disappears from the public site.
     */
    #[ORM\Column]
    #[ApiProperty(description: 'A hidden photo stays in the database but disappears from the public site.', example: true)]
    #[Groups(['photo:read', 'photo:write'])]
    private bool $visible = true;

    #[ORM\Column(type: 'datetime_immutable')]
    #[Groups(['photo:read', 'album:item:read'])]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    #[Groups(['photo:item:read'])]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\ManyToOne(targetEntity: Category::class, inversedBy: 'photos')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'RESTRICT')]
    #[Assert\NotNull(message: 'Une photo doit appartenir à une catégorie.')]
    #[Groups(['photo:read', 'photo:write'])]
    private ?Category $category = null;

    #[ORM\ManyToOne(targetEntity: User::class, inversedBy: 'photos')]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['photo:item:read'])]
    private ?User $owner = null;

    /**
     * @var Collection<int, Album>
     */
    #[ORM\ManyToMany(targetEntity: Album::class, mappedBy: 'photos')]
    #[Groups(['photo:item:read'])]
    private Collection $albums;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->albums = new ArrayCollection();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function setTitle(string $title): static
    {
        $this->title = $title;

        return $this;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): static
    {
        $this->description = $description;

        return $this;
    }

    public function getAlt(): string
    {
        return $this->alt;
    }

    public function setAlt(string $alt): static
    {
        $this->alt = $alt;

        return $this;
    }

    public function getFilePath(): string
    {
        return $this->filePath;
    }

    public function setFilePath(string $filePath): static
    {
        $this->filePath = $filePath;

        return $this;
    }

    public function getImageFile(): ?File
    {
        return $this->imageFile;
    }

    /**
     * Doctrine only detects a change on a mapped property: updatedAt is
     * touched so that VichUploader is triggered even when no other field
     * changed.
     */
    public function setImageFile(?File $imageFile): static
    {
        $this->imageFile = $imageFile;

        if (null !== $imageFile) {
            $this->updatedAt = new \DateTimeImmutable();
        }

        return $this;
    }

    public function getContentUrl(): ?string
    {
        return $this->contentUrl;
    }

    public function setContentUrl(?string $contentUrl): static
    {
        $this->contentUrl = $contentUrl;

        return $this;
    }

    public function isVisible(): bool
    {
        return $this->visible;
    }

    public function setVisible(bool $visible): static
    {
        $this->visible = $visible;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function setCreatedAt(\DateTimeImmutable $createdAt): static
    {
        $this->createdAt = $createdAt;

        return $this;
    }

    public function getUpdatedAt(): ?\DateTimeImmutable
    {
        return $this->updatedAt;
    }

    #[ORM\PreUpdate]
    public function touch(): void
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getCategory(): ?Category
    {
        return $this->category;
    }

    public function setCategory(?Category $category): static
    {
        $this->category = $category;

        return $this;
    }

    public function getOwner(): ?User
    {
        return $this->owner;
    }

    public function setOwner(?User $owner): static
    {
        $this->owner = $owner;

        return $this;
    }

    /**
     * @return Collection<int, Album>
     */
    public function getAlbums(): Collection
    {
        return $this->albums;
    }

    public function addAlbum(Album $album): static
    {
        if (!$this->albums->contains($album)) {
            $this->albums->add($album);
            $album->addPhoto($this);
        }

        return $this;
    }

    public function removeAlbum(Album $album): static
    {
        if ($this->albums->removeElement($album)) {
            $album->removePhoto($this);
        }

        return $this;
    }

    public function __toString(): string
    {
        return $this->title;
    }
}
