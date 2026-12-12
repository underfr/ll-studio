<?php

declare(strict_types=1);

namespace App\Tests\Support;

use Faker\Factory;
use Faker\Generator;

/**
 * Single Faker generator for the whole test process.
 *
 * Without it, every kernel reboot, which any test client triggers, builds a
 * new generator whose uniqueness memory is empty. Two categories created on
 * either side of a reboot could then draw the same name and hit the unique
 * constraint of the database: the test passed alone and sometimes failed in
 * the middle of the suite.
 *
 * FunctionalTestCase resets the uniqueness memory at the start of each test:
 * the database is reset too, so uniqueness only matters within a test.
 */
final class SharedFaker
{
    private static ?Generator $instance = null;

    public static function instance(): Generator
    {
        return self::$instance ??= Factory::create();
    }
}
