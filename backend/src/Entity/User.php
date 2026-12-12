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
use App\Security\Role;
use App\State\CurrentUserProvider;
use App\State\UserPasswordHasherProcessor;
use App\Repository\UserRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Back office user. The portfolio has a single administrator, but the entity
 * stays generic so that more accounts can be added (see issue #12).
 */
#[ApiResource(
    description: 'Back office accounts.',
    operations: [
        new GetCollection(security: "is_granted('ROLE_ADMIN')", openapi: new OpenApiOperation(summary: 'List accounts')),
        new Get(security: "is_granted('ROLE_ADMIN') or object == user", openapi: new OpenApiOperation(summary: 'Get an account')),
        // Account of the token bearer (issue #62). Without
        // item_uri_template, the response would carry /api/me as its @id: an
        // identifier that points to a different account depending on who
        // reads it. The context points to the canonical IRI /api/users/{id}.
        new Get(
            uriTemplate: '/me',
            normalizationContext: ['groups' => ['user:read'], 'item_uri_template' => '/users/{id}{._format}'],
            security: "is_granted('ROLE_USER')",
            provider: CurrentUserProvider::class,
            openapi: new OpenApiOperation(
                summary: 'Get your own account',
                description: 'Returns the account of the access token bearer. The back office uses it to check the '
                    .'session and to display the name of the logged-in person.',
            ),
        ),
        new Post(
            security: "is_granted('ROLE_ADMIN')",
            processor: UserPasswordHasherProcessor::class,
            validationContext: ['groups' => ['Default', 'user:create']],
            openapi: new OpenApiOperation(
                summary: 'Create an account',
                description: 'The password is sent in clear text in `plainPassword`: it is hashed before being '
                    .'stored and is never read back. The `password` column is exposed by no group.',
            ),
        ),
        new Patch(
            security: "is_granted('ROLE_ADMIN') or object == user",
            processor: UserPasswordHasherProcessor::class,
            openapi: new OpenApiOperation(
                summary: 'Update an account',
                description: 'Sending `plainPassword` changes the password; leaving it out keeps it unchanged.',
            ),
        ),
        new Delete(security: "is_granted('ROLE_ADMIN')", openapi: new OpenApiOperation(summary: 'Delete an account')),
    ],
    normalizationContext: ['groups' => ['user:read']],
    denormalizationContext: ['groups' => ['user:write']],
    order: ['lastName' => 'ASC'],
)]
#[ApiFilter(SearchFilter::class, properties: ['email' => 'exact', 'lastName' => 'ipartial'])]
#[ApiFilter(OrderFilter::class, properties: ['lastName', 'createdAt'], arguments: ['orderParameterName' => 'order'])]
#[ORM\Entity(repositoryClass: UserRepository::class)]
#[ORM\Table(name: '`user`')]
#[UniqueEntity(fields: ['email'], message: 'Un compte existe déjà avec cette adresse e-mail.')]
class User implements UserInterface, PasswordAuthenticatedUserInterface
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['user:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 180, unique: true)]
    #[Assert\NotBlank]
    #[Assert\Email]
    #[Assert\Length(max: 180)]
    #[Groups(['user:read', 'user:write'])]
    private string $email = '';

    /**
     * Roles explicitly granted to the account. ROLE_USER is added on the fly
     * by getRoles() and therefore does not need to be stored here.
     *
     * @var list<string>
     */
    #[ApiProperty(
        description: 'Roles granted to the account. ROLE_USER is implicit. Only an administrator can change them.',
        example: ['ROLE_ADMIN'],
        security: "is_granted('ROLE_ADMIN')",
    )]
    #[Assert\All([
        new Assert\Choice(callback: [Role::class, 'values'], message: 'Le rôle « {{ value }} » n’existe pas.'),
    ])]
    #[Assert\Unique(message: 'Ce rôle est présent plusieurs fois.')]
    #[ORM\Column]
    #[Groups(['user:read', 'user:write'])]
    private array $roles = [];

    /**
     * Hashed password, never exposed by the API (see issue #6).
     */
    #[ORM\Column]
    private string $password = '';

    /**
     * Clear-text password received when an account is created or updated.
     * It is not persisted: UserPasswordHasherProcessor hashes it, then
     * clears this property.
     */
    #[ApiProperty(description: 'Clear-text password. Write only: it is hashed, then forgotten.', example: 'ChangeThisPassword!2026')]
    #[Groups(['user:write'])]
    #[Assert\NotBlank(groups: ['user:create'])]
    #[Assert\Length(min: 8, max: 4096)]
    private ?string $plainPassword = null;

    #[ORM\Column(length: 50)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 50)]
    #[Groups(['user:read', 'user:write'])]
    private string $firstName = '';

    #[ORM\Column(length: 50)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 50)]
    #[Groups(['user:read', 'user:write'])]
    private string $lastName = '';

    #[ORM\Column(type: 'datetime_immutable')]
    #[Groups(['user:read'])]
    private \DateTimeImmutable $createdAt;

    /**
     * @var Collection<int, Photo>
     */
    #[ORM\OneToMany(targetEntity: Photo::class, mappedBy: 'owner')]
    private Collection $photos;

    /**
     * @var Collection<int, Album>
     */
    #[ORM\OneToMany(targetEntity: Album::class, mappedBy: 'owner')]
    private Collection $albums;

    /**
     * Stamps the creation date; a new account owns no content yet.
     */
    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->photos = new ArrayCollection();
        $this->albums = new ArrayCollection();
    }

    /**
     * @return int|null database identifier, null until the account is persisted
     */
    public function getId(): ?int
    {
        return $this->id;
    }

    /**
     * Login address, also the identifier returned by getUserIdentifier().
     */
    public function getEmail(): string
    {
        return $this->email;
    }

    /**
     * @param string $email login address, unique among accounts
     */
    public function setEmail(string $email): static
    {
        $this->email = $email;

        return $this;
    }

    /**
     * Unique identifier used by the Security component.
     */
    public function getUserIdentifier(): string
    {
        return $this->email;
    }

    /**
     * @return list<string>
     */
    public function getRoles(): array
    {
        $roles = $this->roles;
        // Every authenticated user has at least ROLE_USER.
        $roles[] = Role::USER->value;

        return array_values(array_unique($roles));
    }

    /**
     * @param list<string> $roles
     */
    public function setRoles(array $roles): static
    {
        $this->roles = $roles;

        return $this;
    }

    /**
     * Hash checked by the password hasher at login.
     */
    public function getPassword(): string
    {
        return $this->password;
    }

    /**
     * @param string $password password hash, never a clear-text password
     */
    public function setPassword(string $password): static
    {
        $this->password = $password;

        return $this;
    }

    /**
     * @return string|null clear-text password received in this request, null once hashed
     */
    public function getPlainPassword(): ?string
    {
        return $this->plainPassword;
    }

    /**
     * @param string|null $plainPassword clear-text password to hash before the next flush
     */
    public function setPlainPassword(?string $plainPassword): static
    {
        $this->plainPassword = $plainPassword;

        return $this;
    }

    /**
     * Clears the clear-text password as soon as it has been hashed.
     */
    public function eraseCredentials(): void
    {
        $this->plainPassword = null;
    }

    /**
     * First name, used in the greeting of the back-office dashboard.
     */
    public function getFirstName(): string
    {
        return $this->firstName;
    }

    /**
     * @param string $firstName first name, 50 characters at most
     */
    public function setFirstName(string $firstName): static
    {
        $this->firstName = $firstName;

        return $this;
    }

    /**
     * Last name, shown next to the first name in the back office.
     */
    public function getLastName(): string
    {
        return $this->lastName;
    }

    /**
     * @param string $lastName last name, 50 characters at most
     */
    public function setLastName(string $lastName): static
    {
        $this->lastName = $lastName;

        return $this;
    }

    /**
     * Shortcut for the checks that only care about the administrator role.
     */
    public function isAdmin(): bool
    {
        return \in_array(Role::ADMIN->value, $this->getRoles(), true);
    }

    /**
     * First and last name joined, exposed to the API for display.
     */
    #[Groups(['user:read'])]
    public function getFullName(): string
    {
        return trim($this->firstName.' '.$this->lastName);
    }

    /**
     * Creation date of the account.
     */
    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    /**
     * @return Collection<int, Photo>
     */
    public function getPhotos(): Collection
    {
        return $this->photos;
    }

    /**
     * Credits a photo to the account and keeps the owning side in sync.
     */
    public function addPhoto(Photo $photo): static
    {
        if (!$this->photos->contains($photo)) {
            $this->photos->add($photo);
            $photo->setOwner($this);
        }

        return $this;
    }

    /**
     * Removes a photo from the account. The photo is kept, without an owner.
     */
    public function removePhoto(Photo $photo): static
    {
        if ($this->photos->removeElement($photo) && $photo->getOwner() === $this) {
            $photo->setOwner(null);
        }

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
     * Credits an album to the account and keeps the owning side in sync.
     */
    public function addAlbum(Album $album): static
    {
        if (!$this->albums->contains($album)) {
            $this->albums->add($album);
            $album->setOwner($this);
        }

        return $this;
    }

    /**
     * Removes an album from the account. The album is kept, without an owner.
     */
    public function removeAlbum(Album $album): static
    {
        if ($this->albums->removeElement($album) && $album->getOwner() === $this) {
            $album->setOwner(null);
        }

        return $this;
    }
}
