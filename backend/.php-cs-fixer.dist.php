<?php

declare(strict_types=1);

/*
 * Coding standard of the back end (issue #48): the Symfony rule set, which the
 * code already followed, plus strict types in every file.
 *
 * Run inside the php container:
 *   composer cs-check   lists the files to fix with their diff, changes nothing
 *   composer cs-fix     fixes them
 */

$finder = (new PhpCsFixer\Finder())
    ->in(__DIR__)
    ->exclude('var')
    ->notPath([
        // Both are written by Symfony (Flex and the config reference generator).
        'config/bundles.php',
        'config/reference.php',
    ])
;

return (new PhpCsFixer\Config())
    // declare_strict_types is a risky rule: it can change how scalar arguments
    // are converted at run time. Every class but the Kernel already declared them.
    ->setRiskyAllowed(true)
    ->setRules([
        '@Symfony' => true,
        'declare_strict_types' => true,
    ])
    ->setFinder($finder)
;
