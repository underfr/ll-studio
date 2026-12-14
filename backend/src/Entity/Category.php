<?php

declare(strict_types=1);

namespace App\Entity;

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
use App\Repository\CategoryRepository;
use App\State\CategoryRemoveProcessor;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Thematic category (Nature, Spectacle, Espace, Voiture, Événements...).
 * A photo and an album each belong to exactly one category.
 */
#[ApiResource(
    description: 'Thematic categories used to classify photos and albums.',
    operations: [
        new GetCollection(
            security: "is_granted('PUBLIC_ACCESS')",
            openapi: new OpenApiOperation(
                summary: 'List categories',
                description: 'Deliberately unpaginated collection: it feeds the gallery filters and the back office '
                    .'drop-down menus. Sorted by name, ascending, with the number of photos attached.',
            ),
        ),
        new Get(security: "is_granted('PUBLIC_ACCESS')", openapi: new OpenApiOperation(summary: 'Get a category')),
        new Post(security: "is_granted('ROLE_ADMIN')", openapi: new OpenApiOperation(summary: 'Create a category')),
        new Patch(security: "is_granted('ROLE_ADMIN')", openapi: new OpenApiOperation(summary: 'Rename a category')),
        new Delete(
            security: "is_granted('ROLE_ADMIN')",
            openapi: new OpenApiOperation(
                summary: 'Delete a category',
                description: 'Refused with a 409 while photos or albums are still attached to it: `detail` says how many, in French.',
            ),
            processor: CategoryRemoveProcessor::class,
        ),
    ],
    normalizationContext: ['groups' => ['category:read']],
    denormalizationContext: ['groups' => ['category:write']],
    order: ['name' => 'ASC'],
    paginationEnabled: false,
)]
#[ApiFilter(SearchFilter::class, properties: ['name' => 'ipartial', 'slug' => 'exact'])]
#[ApiFilter(OrderFilter::class, properties: ['name'], arguments: ['orderParameterName' => 'order'])]
#[ORM\Entity(repositoryClass: CategoryRepository::class)]
#[ORM\Table(name: 'category')]
#[UniqueEntity(fields: ['name'], message: 'Cette catégorie existe déjà.')]
#[UniqueEntity(fields: ['slug'], message: 'Ce slug est déjà utilisé.')]
class Category
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['category:read', 'photo:read', 'album:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 50, unique: true)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 50)]
    #[ApiProperty(description: 'Displayed name of the category.', example: 'Spectacle')]
    #[Groups(['category:read', 'category:write', 'photo:read', 'album:read'])]
    private string $name = '';

    /**
     * Human-readable identifier used in public URLs (/gallery?category=nature).
     */
    #[ORM\Column(length: 60, unique: true)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 60)]
    #[Assert\Regex(pattern: '/^[a-z0-9]+(?:-[a-z0-9]+)*$/', message: 'Le slug ne peut contenir que des minuscules, des chiffres et des tirets.')]
    #[ApiProperty(description: 'Human-readable identifier used as a filter value (?category.slug=).', example: 'spectacle')]
    #[Groups(['category:read', 'category:write', 'photo:read', 'album:read'])]
    private string $slug = '';

    /**
     * @var Collection<int, Photo>
     */
    #[ORM\OneToMany(targetEntity: Photo::class, mappedBy: 'category')]
    private Collection $photos;

    /**
     * @var Collection<int, Album>
     */
    #[ORM\OneToMany(targetEntity: Album::class, mappedBy: 'category')]
    private Collection $albums;

    /**
     * Starts with no photo and no album.
     */
    public function __construct()
    {
        $this->photos = new ArrayCollection();
        $this->albums = new ArrayCollection();
    }

    /**
     * @return int|null database identifier, null until the category is persisted
     */
    public function getId(): ?int
    {
        return $this->id;
    }

    /**
     * Name displayed in the filters and in the home page marquee.
     */
    public function getName(): string
    {
        return $this->name;
    }

    /**
     * @param string $name displayed name, unique, 50 characters at most
     */
    public function setName(string $name): static
    {
        $this->name = $name;

        return $this;
    }

    /**
     * Slug used as the filter value in public URLs (?category=nature).
     */
    public function getSlug(): string
    {
        return $this->slug;
    }

    /**
     * @param string $slug lowercase words separated by hyphens, unique among categories
     */
    public function setSlug(string $slug): static
    {
        $this->slug = $slug;

        return $this;
    }

    /**
     * Counter shown in the back office ("Nature · 51 photos").
     *
     * Like the one on Album, it depends on the caller: the collection is
     * loaded already restricted by VisibleContentFilter. An anonymous visitor
     * therefore no longer sees a category announcing photos they cannot open.
     */
    #[Groups(['category:read'])]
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
     * Attaches a photo to the category and keeps the owning side in sync.
     */
    public function addPhoto(Photo $photo): static
    {
        if (!$this->photos->contains($photo)) {
            $this->photos->add($photo);
            $photo->setCategory($this);
        }

        return $this;
    }

    /**
     * Detaches a photo from the in-memory collection. The photo keeps its own category field.
     */
    public function removePhoto(Photo $photo): static
    {
        $this->photos->removeElement($photo);

        return $this;
    }

    /**
     * @return Collection<int, Album>
     */
    public function getAlbums(): Collection
    {
        return $this->albums;
    }

    /**
     * Attaches an album to the category and keeps the owning side in sync.
     */
    public function addAlbum(Album $album): static
    {
        if (!$this->albums->contains($album)) {
            $this->albums->add($album);
            $album->setCategory($this);
        }

        return $this;
    }

    /**
     * Detaches an album from the in-memory collection. The album keeps its own category field.
     */
    public function removeAlbum(Album $album): static
    {
        $this->albums->removeElement($album);

        return $this;
    }

    /**
     * Label used by Symfony forms and debug output.
     */
    public function __toString(): string
    {
        return $this->name;
    }
}
