<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\BooleanFilter;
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
use App\Repository\AlbumRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Photographic series grouping several photos around a single subject
 * ("Aurores Boréales", "Puy du Fou 2024"...). A photo can appear in several
 * albums.
 */
#[ApiResource(
    description: 'Photographic series grouping several photos.',
    operations: [
        new GetCollection(
            security: "is_granted('PUBLIC_ACCESS')",
            openapi: new OpenApiOperation(
                summary: 'List albums',
                description: "Paginated collection (12 items by default), sorted from newest to oldest.\n\n"
                    .'Each album is returned without its list of photos: only the cover (`coverPhoto`) and the counter '
                    .'(`photoCount`) are exposed, which is all the albums grid needs.',
            ),
        ),
        new Get(
            normalizationContext: ['groups' => ['album:read', 'album:item:read']],
            security: "is_granted('PUBLIC_ACCESS')",
            openapi: new OpenApiOperation(
                summary: 'Get an album',
                description: 'Also embeds the photos of the album that the caller is allowed to see, in the order they were added.',
            ),
        ),
        new Post(
            security: "is_granted('ROLE_ADMIN')",
            openapi: new OpenApiOperation(
                summary: 'Create an album',
                description: 'Back office only. `photos` accepts an array of IRIs of existing photos.',
            ),
        ),
        new Patch(
            security: "is_granted('CONTENT_EDIT', object)",
            openapi: new OpenApiOperation(
                summary: 'Update an album',
                description: 'Partial update. Sending `photos` replaces the whole composition of the album.',
            ),
        ),
        new Delete(
            security: "is_granted('CONTENT_DELETE', object)",
            openapi: new OpenApiOperation(
                summary: 'Delete an album',
                description: 'The photos are not deleted: only their links to the album are.',
            ),
        ),
    ],
    normalizationContext: ['groups' => ['album:read']],
    denormalizationContext: ['groups' => ['album:write']],
    order: ['createdAt' => 'DESC'],
    paginationItemsPerPage: 12,
)]
#[ApiFilter(SearchFilter::class, properties: [
    'title' => 'ipartial',
    'slug' => 'exact',
    'category' => 'exact',
    'category.slug' => 'exact',
])]
#[ApiFilter(BooleanFilter::class, properties: ['visible'])]
#[ApiFilter(OrderFilter::class, properties: ['createdAt', 'title'], arguments: ['orderParameterName' => 'order'])]
#[ORM\Entity(repositoryClass: AlbumRepository::class)]
#[ORM\Table(name: 'album')]
#[ORM\Index(name: 'idx_album_visible_created', columns: ['visible', 'created_at'])]
#[ORM\HasLifecycleCallbacks]
#[UniqueEntity(fields: ['slug'], message: 'Ce slug est déjà utilisé par un autre album.')]
class Album
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['album:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 120)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 120)]
    #[Groups(['album:read', 'album:write'])]
    private string $title = '';

    /**
     * Human-readable identifier used in the public URL (/albums/aurores-boreales).
     */
    #[ORM\Column(length: 140, unique: true)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 140)]
    #[Assert\Regex(pattern: '/^[a-z0-9]+(?:-[a-z0-9]+)*$/', message: 'Le slug ne peut contenir que des minuscules, des chiffres et des tirets.')]
    #[ApiProperty(description: 'Human-readable identifier used in the public URL of the album.', example: 'puy-du-fou-2024')]
    #[Groups(['album:read', 'album:write'])]
    private string $slug = '';

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['album:read', 'album:write'])]
    private ?string $description = null;

    #[ORM\Column]
    #[Groups(['album:read', 'album:write'])]
    private bool $visible = true;

    #[ORM\Column(type: 'datetime_immutable')]
    #[Groups(['album:read'])]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    #[Groups(['album:item:read'])]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\ManyToOne(targetEntity: Category::class, inversedBy: 'albums')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'RESTRICT')]
    #[Assert\NotNull(message: 'Un album doit appartenir à une catégorie.')]
    #[Groups(['album:read', 'album:write'])]
    private ?Category $category = null;

    #[ORM\ManyToOne(targetEntity: User::class, inversedBy: 'albums')]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['album:item:read'])]
    private ?User $owner = null;

    /**
     * Photo used as the banner of the album page. When it is not set, the
     * front end falls back to the first photo of the album.
     */
    #[ORM\ManyToOne(targetEntity: Photo::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[ApiProperty(description: 'Photo shown as the banner. When it is missing, the front end falls back to the first photo of the album.')]
    #[Groups(['album:read', 'album:write'])]
    private ?Photo $coverPhoto = null;

    /**
     * @var Collection<int, Photo>
     */
    #[ORM\ManyToMany(targetEntity: Photo::class, inversedBy: 'albums')]
    #[ORM\JoinTable(name: 'album_photo')]
    #[ORM\JoinColumn(name: 'album_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    #[ORM\InverseJoinColumn(name: 'photo_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    #[ApiProperty(description: 'Photos of the album. On write, send an array of IRIs; it replaces the existing composition.')]
    #[Groups(['album:item:read', 'album:write'])]
    private Collection $photos;

    /**
     * Stamps the creation date and starts with an empty composition.
     */
    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->photos = new ArrayCollection();
    }

    /**
     * @return int|null database identifier, null until the album is persisted
     */
    public function getId(): ?int
    {
        return $this->id;
    }

    /**
     * Title displayed on the album card and as the page heading.
     */
    public function getTitle(): string
    {
        return $this->title;
    }

    /**
     * @param string $title title displayed to visitors, 120 characters at most
     */
    public function setTitle(string $title): static
    {
        $this->title = $title;

        return $this;
    }

    /**
     * Slug of the public URL, /albums/{slug}.
     */
    public function getSlug(): string
    {
        return $this->slug;
    }

    /**
     * @param string $slug lowercase words separated by hyphens, unique among albums
     */
    public function setSlug(string $slug): static
    {
        $this->slug = $slug;

        return $this;
    }

    /**
     * @return string|null introduction shown under the title, null when the album has none
     */
    public function getDescription(): ?string
    {
        return $this->description;
    }

    /**
     * @param string|null $description introduction shown under the title, null to remove it
     */
    public function setDescription(?string $description): static
    {
        $this->description = $description;

        return $this;
    }

    /**
     * Whether visitors can see the album. A hidden album stays readable by the back office only.
     */
    public function isVisible(): bool
    {
        return $this->visible;
    }

    /**
     * @param bool $visible false hides the album from the public site without deleting it
     */
    public function setVisible(bool $visible): static
    {
        $this->visible = $visible;

        return $this;
    }

    /**
     * Creation date, which drives the default sort (newest first).
     */
    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    /**
     * Overrides the creation date. Used by the fixtures to spread albums over time.
     */
    public function setCreatedAt(\DateTimeImmutable $createdAt): static
    {
        $this->createdAt = $createdAt;

        return $this;
    }

    /**
     * @return \DateTimeImmutable|null date of the last update, null if the album was never modified
     */
    public function getUpdatedAt(): ?\DateTimeImmutable
    {
        return $this->updatedAt;
    }

    /**
     * Records the update date. Doctrine calls it before every update of the row.
     */
    #[ORM\PreUpdate]
    public function touch(): void
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    /**
     * @return Category|null category of the album, null only on an album not yet validated
     */
    public function getCategory(): ?Category
    {
        return $this->category;
    }

    /**
     * @param Category|null $category category used to filter the albums page; required by validation
     */
    public function setCategory(?Category $category): static
    {
        $this->category = $category;

        return $this;
    }

    /**
     * @return User|null account that created the album, null once that account is deleted
     */
    public function getOwner(): ?User
    {
        return $this->owner;
    }

    /**
     * @param User|null $owner account credited as the author; the voter lets it edit the album
     */
    public function setOwner(?User $owner): static
    {
        $this->owner = $owner;

        return $this;
    }

    /**
     * @return Photo|null chosen cover, null to fall back on the first photo of the album
     */
    public function getCoverPhoto(): ?Photo
    {
        return $this->coverPhoto;
    }

    /**
     * @param Photo|null $coverPhoto photo shown as the banner, null to use the first photo
     */
    public function setCoverPhoto(?Photo $coverPhoto): static
    {
        $this->coverPhoto = $coverPhoto;

        return $this;
    }

    /**
     * Number of photos shown under the album title ("24 photos").
     *
     * The counter reflects what the caller can actually see. The body does
     * not need to filter: the collection is loaded already restricted by
     * VisibleContentFilter, so count() only counts visible photos. Without
     * this note, a reader who spots `$this->photos->count()` would conclude
     * that the counter still lies, which was the case before issue #45.
     */
    #[Groups(['album:read'])]
    public function getPhotoCount(): int
    {
        return $this->photos->count();
    }

    /**
     * @return Collection<int, Photo>
     */
    public function getPhotos(): Collection
    {
        return $this->photos;
    }

    /**
     * Adds a photo at the end of the album. Adding it twice has no effect.
     */
    public function addPhoto(Photo $photo): static
    {
        if (!$this->photos->contains($photo)) {
            $this->photos->add($photo);
        }

        return $this;
    }

    /**
     * Takes a photo out of the album. The photo itself is not deleted.
     */
    public function removePhoto(Photo $photo): static
    {
        $this->photos->removeElement($photo);

        return $this;
    }

    /**
     * Label used by Symfony forms and debug output.
     */
    public function __toString(): string
    {
        return $this->title;
    }
}
