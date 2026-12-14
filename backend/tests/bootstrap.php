<?php

declare(strict_types=1);

use Symfony\Component\Dotenv\Dotenv;

require dirname(__DIR__).'/vendor/autoload.php';

if (method_exists(Dotenv::class, 'bootEnv')) {
    (new Dotenv())->bootEnv(dirname(__DIR__).'/.env');
}

/*
 * Safety net. The tests reset the database before each of them: outside the
 * test environment, the development database would be wiped. It happened
 * once, when the container forced APP_ENV=dev through $_ENV (see
 * phpunit.dist.xml). So we refuse to start rather than risk it again.
 */
$environment = $_ENV['APP_ENV'] ?? $_SERVER['APP_ENV'] ?? null;

if ('test' !== $environment) {
    fwrite(STDERR, sprintf(
        "Tests aborted: the resolved environment is \"%s\", not \"test\". The database of that environment would be wiped.\n",
        $environment ?? 'none',
    ));

    exit(1);
}

if ($_SERVER['APP_DEBUG']) {
    umask(0000);
}
