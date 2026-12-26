# JulieB

JulieB is an interactive CLI for backing up PostgreSQL databases and optionally restoring the backup into a local PostgreSQL instance. It saves PostgreSQL custom-format archives in the `backups/` directory under the directory where you run the command.

## Prerequisites

- Node.js 22.13+ on the 22.x line, or Node.js 24 LTS, and npm. Use one of these versions to satisfy the bundled dependency requirements.
- PostgreSQL client tools on your `PATH`. JulieB uses `pg_dump` to create backups, `pg_restore` to validate and restore them, and `psql` for the restore compatibility fallback. Use a `pg_dump` version at least as new as the source server's major version.
- Access to the source database. For restore, use a destination PostgreSQL account that can create databases.

Check your tools before running the CLI.

```sh
node --version
npm --version
pg_dump --version
pg_restore --version
psql --version
```

## Install and update

### From npm

If your release is available on the npm registry, install it globally and check that the command is available.

```sh
npm install -g julieb
julieb --help
```

Install the latest published release over an existing global installation.

```sh
npm install -g julieb@latest
```

### From a release archive

Run this from the directory containing the archive.

```sh
npm install -g ./julieb-1.0.0.tgz
julieb --help
```

To update, run the install command again with the new archive's path.

### From source

```sh
git clone https://github.com/Arjun34-bit/julieb.git
cd julieb
npm ci
npm run build
npm start -- --help
```

From an existing checkout, update the source and rebuild.

```sh
git pull --ff-only
npm ci
npm run build
```

## Commands

| Command | What it does |
| --- | --- |
| `julieb start` | Prompts for the source connection, creates a `.dump` archive, and validates it. |
| `julieb start --restore` | Backs up the source and restores the archive into a newly created destination database. `-R` is shorthand for `--restore`. |
| `julieb hello` | Prints a welcome message. |
| `julieb --help` | Lists the commands and global options. |
| `julieb start --help` | Shows the backup and restore options. |
| `julieb --version` | Prints the CLI version. |

When running from source, replace `julieb` with `npm start --`. For example, use `npm start -- start --restore` after building.

## Backup and restore prompts

- The CLI asks whether to require SSL separately for the backup source and restore destination. Both prompts default to **No**. Choose **Yes** for connections that require encryption, such as the Aiven source. In this mode, Node.js connection checks use encryption without server certificate verification.
- If an operation fails, you can retry in the same process and reuse its non-secret connection details for up to five minutes. Enter the required passwords again. A restore retry can reuse an archive that JulieB already created.
- If the SQL compatibility fallback needs to drop and recreate the destination database, JulieB asks for confirmation first.

## Development

```sh
npm run dev -- start --help
npm run build
npm test
```
