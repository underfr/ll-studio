# Operations

Tasks to perform on an installation, in development as well as in production. The full production deployment procedure is described in [deployment.md](deployment.md).

## Create the administrator account

The fixtures, which create a demo administrator, are not loaded in production, and the API already requires administrator rights to create an account. The first back office account is therefore created from the command line, inside the PHP container. In development, from the repository root:

```bash
docker compose -f docker/docker-compose.yml exec php php bin/console app:create-admin
```

In production, the same `bin/console app:create-admin` command runs in the PHP container, as described in [deployment.md](deployment.md).

The command asks for the email address, the first name and the last name, then for the password twice. The first three can also be passed as arguments:

```bash
docker compose -f docker/docker-compose.yml exec php php bin/console app:create-admin admin@example.com Jane Doe
```

The password, however, is never an argument: it would stay in the shell history and be visible in the process list. It is typed as hidden input, which requires an interactive session (no `-T` option, no `--no-interaction`).

The rules applied are those of the API:

- the address must be valid and must not belong to an existing account;
- the first name and the last name are required;
- the password is at least 8 characters long.

If a rule is not met, the command stops with a non-zero exit code and the list of errors. Nothing is saved.
