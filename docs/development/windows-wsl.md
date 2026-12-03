# Windows repository with WSL2/Nix development

> **Related documents**
>
> - Repository setup: [`../../README.md`](../../README.md)
> - Deployment profile: [`../../deploy/entry/README.md`](../../deploy/entry/README.md)
> - Documentation ownership: [`../documentation-boundaries.md`](../documentation-boundaries.md)

This is the supported local layout for keeping the Git worktree on Windows while
running the tumaata toolchain inside NixOS on WSL2:

```text
Windows: C:\Users\ricky\Documents\tumaata
WSL:     /mnt/c/Users/ricky/Documents/tumaata
```

The two paths are the same directory. Keep PostgreSQL data and caches under the
WSL home directory, not inside `/mnt/c`; Linux-heavy I/O across the Windows mount
can be slower.

To keep an existing Ubuntu distribution instead of NixOS, see
[Ubuntu on WSL2 with multi-user Nix](#ubuntu-on-wsl2-with-multi-user-nix).

## 1. Clone on Windows

Run this once in PowerShell:

```powershell
Set-Location C:\Users\ricky\Documents
git clone https://github.com/refracts-systems/tumaata.git
Set-Location .\tumaata
```

Open `C:\Users\ricky\Documents\tumaata` in the Windows editor or local coding
client. Do not create a second clone in WSL.

## 2. Enter the Nix shell

```powershell
wsl -d NixOS --cd /mnt/c/Users/ricky/Documents/tumaata nix develop
```

Or from a WSL terminal:

```sh
cd /mnt/c/Users/ricky/Documents/tumaata
nix develop
```

`flake.nix` supplies Node.js 24, pnpm, ast-grep, Git, Go, Zig, `protoc`,
PostgreSQL 19, TigerBeetle, and Playwright's Chromium browsers. The npm
`playwright` and `tigerbeetle-node` pins in `package.json` must match the nixpkgs
releases; the flake fails evaluation with an explicit message when they drift, so
align them in the same change that updates `flake.lock`. CI runs
`nix flake check --all-systems` to catch that drift.
Varlock resolves the local development connection from `.env.schema` (or
`.env.local` overrides). Run database commands through Varlock:

```sh
pnpm exec varlock run -- pnpm run db:migrate
```

The shell still provides the PostgreSQL data directory:

```text
PGDATA=$HOME/.local/share/tumaata/postgresql
```

A cluster initialized under the former name stays in `$HOME/.local/share/ritsei/postgresql`; set
`PGDATA` to that path to keep using it, and `PGDATABASE` to its database name.

The flake is Linux-only because WSL2 is the execution boundary; the source
worktree remains on Windows.

### Prebuilt npm binaries on NixOS

Some npm packages ship prebuilt executables linked against
`/lib64/ld-linux-x86-64.so.2`, which NixOS does not provide by default. Fallow
(`pnpm run fallow:*`, used by `boundary:lint` and `fallow:audit`) is one of
them. Enable `nix-ld` in the NixOS-WSL system configuration:

```nix
programs.nix-ld.enable = true;
```

Playwright does not need `nix-ld`: the shell sets `PLAYWRIGHT_BROWSERS_PATH` to
the nixpkgs Chromium and headless shell and disables browser downloads, so skip
`pnpm --dir apps/web run browser:install` inside `nix develop`.

## 3. Initialize PostgreSQL 19 in WSL

Run inside `nix develop` once:

```sh
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  mkdir -p "$(dirname "$PGDATA")"
  initdb --pgdata="$PGDATA" --username="$PGUSER" --auth=trust
fi

pg_ctl --pgdata="$PGDATA" -o "-p $PGPORT -k $PGDATA" -l "$PGDATA/server.log" start
createdb --host="$PGHOST" --port="$PGPORT" --username="$PGUSER" "$PGDATABASE" 2>/dev/null || true
```

Then install the repository dependencies and apply migrations:

```sh
pnpm install
pnpm exec varlock run -- pnpm run db:migrate
```

Stop the local database when finished:

```sh
pg_ctl --pgdata="$PGDATA" stop
```

## 4. Run commands from Windows

PowerShell can invoke the same WSL shell without changing the repository path:

```powershell
wsl -d NixOS --cd /mnt/c/Users/ricky/Documents/tumaata nix develop --command pnpm run check
wsl -d NixOS --cd /mnt/c/Users/ricky/Documents/tumaata nix develop --command pnpm run test
```

## Ubuntu on WSL2 with multi-user Nix

This alternative keeps an existing Ubuntu distribution and its tools, and adds
Nix alongside them. Clone the repository inside the WSL filesystem, for example
`~/projects/tumaata`, rather than under `/mnt/c`; the whole toolchain then runs on
the Linux filesystem.

The Nix daemon runs as a systemd service, so enable systemd first. Check that
`/etc/wsl.conf` contains:

```ini
[boot]
systemd=true
```

If you add it, run `wsl --shutdown` from PowerShell and reopen the distribution.
Then install Nix in multi-user mode and enable flakes, which `flake.nix`
requires:

```sh
sh <(curl --proto '=https' --tlsv1.2 -L https://nixos.org/nix/install) --daemon
echo 'experimental-features = nix-command flakes' | sudo tee -a /etc/nix/nix.conf
sudo systemctl restart nix-daemon
```

Open a new terminal, then enter the shell from the repository:

```sh
cd ~/projects/tumaata
nix flake check --all-systems
nix develop
```

Ubuntu provides `/lib64/ld-linux-x86-64.so.2`, so prebuilt npm binaries such as
Fallow run without `nix-ld`. If another version manager such as mise also adds
Node.js to `PATH`, confirm that `which node` resolves to `/nix/store`
inside the shell, or run commands through `nix develop --command`. Continue with
[Initialize PostgreSQL 19 in WSL](#3-initialize-postgresql-19-in-wsl).

## PostgreSQL through Compose instead

The existing entry Compose profile also provides PostgreSQL 19. It stores data
in a Docker-managed volume rather than the Windows worktree:

```sh
docker compose -f deploy/entry/compose.yaml up -d postgres
```

Use either the native PostgreSQL server or Compose, not both on port `5433`.
