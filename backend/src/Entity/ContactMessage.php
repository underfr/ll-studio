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
use App\Repository\ContactMessageRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Message sent from the public contact form, read from the "Messages" screen
 * of the back office.
 *
 * Exposed as the ContactMessage resource, at /api/contact_messages. The
 * class, the table and the route share one name so that the data model, the
 * API and the code read the same way.
 */
#[ApiResource(
    description: 'Messages received through the public contact form.',
    operations: [
        new Post(
            security: "is_granted('PUBLIC_ACCESS')",
            openapi: new OpenApiOperation(
                summary: 'Send a message',
                description: 'Endpoint of the public contact form: the only operation of this resource open to '
                    .'visitors. The message is stored as unread.',
            ),
        ),
        new GetCollection(
            security: "is_granted('ROLE_ADMIN')",
            openapi: new OpenApiOperation(
                summary: 'List received messages',
                description: 'Back office inbox, sorted from newest to oldest. `?read=false` returns the unread '
                    .'messages, which feed the dashboard badge.',
            ),
        ),
        new Get(security: "is_granted('ROLE_ADMIN')", openapi: new OpenApiOperation(summary: 'Get a message')),
        // The back office only changes one field: the "read" flag.
        new Patch(
            denormalizationContext: ['groups' => ['contact_message:update']],
            security: "is_granted('ROLE_ADMIN')",
            openapi: new OpenApiOperation(
                summary: 'Mark a message as read',
                description: 'Only the `read` field can be changed: the content of a received message cannot be rewritten.',
            ),
        ),
        new Delete(security: "is_granted('ROLE_ADMIN')", openapi: new OpenApiOperation(summary: 'Delete a message')),
    ],
    normalizationContext: ['groups' => ['contact_message:read']],
    denormalizationContext: ['groups' => ['contact_message:write']],
    order: ['createdAt' => 'DESC'],
    paginationItemsPerPage: 25,
)]
#[ApiFilter(SearchFilter::class, properties: ['email' => 'exact', 'subject' => 'ipartial', 'name' => 'ipartial'])]
#[ApiFilter(BooleanFilter::class, properties: ['read'])]
#[ApiFilter(DateFilter::class, properties: ['createdAt'])]
#[ApiFilter(OrderFilter::class, properties: ['createdAt'], arguments: ['orderParameterName' => 'order'])]
#[ORM\Entity(repositoryClass: ContactMessageRepository::class)]
#[ORM\Table(name: 'contact_message')]
#[ORM\Index(name: 'idx_message_read_created', columns: ['is_read', 'created_at'])]
class ContactMessage
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['contact_message:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 100)]
    #[Assert\NotBlank(message: 'Merci d’indiquer votre nom.')]
    #[Assert\Length(max: 100)]
    #[Groups(['contact_message:read', 'contact_message:write'])]
    private string $name = '';

    #[ORM\Column(length: 180)]
    #[Assert\NotBlank(message: 'Merci d’indiquer votre adresse e-mail.')]
    #[Assert\Email(message: 'Cette adresse e-mail n’est pas valide.')]
    #[Assert\Length(max: 180)]
    #[Groups(['contact_message:read', 'contact_message:write'])]
    private string $email = '';

    #[ORM\Column(length: 150)]
    #[Assert\NotBlank(message: 'Merci d’indiquer un sujet.')]
    #[Assert\Length(max: 150)]
    #[Groups(['contact_message:read', 'contact_message:write'])]
    private string $subject = '';

    #[ORM\Column(type: 'text')]
    #[Assert\NotBlank(message: 'Le message ne peut pas être vide.')]
    #[Assert\Length(min: 10, max: 5000)]
    #[ApiProperty(description: 'Body of the message, between 10 and 5000 characters.')]
    #[Groups(['contact_message:read', 'contact_message:write'])]
    private string $message = '';

    /**
     * Feeds the "2 non lus" (2 unread) counter of the dashboard.
     */
    #[ORM\Column(name: 'is_read')]
    #[ApiProperty(description: 'Becomes true once the message has been opened in the back office. The only field PATCH can change.', example: false)]
    #[Groups(['contact_message:read', 'contact_message:update'])]
    private bool $read = false;

    #[ORM\Column(type: 'datetime_immutable')]
    #[Groups(['contact_message:read'])]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function setName(string $name): static
    {
        $this->name = $name;

        return $this;
    }

    public function getEmail(): string
    {
        return $this->email;
    }

    public function setEmail(string $email): static
    {
        $this->email = $email;

        return $this;
    }

    public function getSubject(): string
    {
        return $this->subject;
    }

    public function setSubject(string $subject): static
    {
        $this->subject = $subject;

        return $this;
    }

    public function getMessage(): string
    {
        return $this->message;
    }

    public function setMessage(string $message): static
    {
        $this->message = $message;

        return $this;
    }

    public function isRead(): bool
    {
        return $this->read;
    }

    public function setRead(bool $read): static
    {
        $this->read = $read;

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
}
