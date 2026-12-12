<?php

declare(strict_types=1);

namespace App\Tests\Unit\State;

use ApiPlatform\Metadata\Post;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Photo;
use App\Entity\User;
use App\State\PhotoUploadProcessor;
use PHPUnit\Framework\Attributes\TestDox;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class PhotoUploadProcessorTest extends KernelTestCase
{
    #[TestDox('CT-UB-12 · an uploaded photo has the logged-in account as its author')]
    public function testAuthorIsTheLoggedInAccount(): void
    {
        $uploader = (new User())->setRoles(['ROLE_ADMIN']);
        static::getContainer()->get('security.token_storage')
            ->setToken(new UsernamePasswordToken($uploader, 'api', $uploader->getRoles()));

        $persistence = $this->createStub(ProcessorInterface::class);
        $persistence->method('process')->willReturnArgument(0);
        $processor = new PhotoUploadProcessor($persistence, static::getContainer()->get(Security::class));

        $photo = $processor->process(new Photo(), new Post());

        self::assertSame($uploader, $photo->getOwner());
    }
}
