# ORCA Handover Materials

## Project Overview
ORCA (Open Router Compute Agent) is a modular AI agent built on the OpenRouter SDK. It features persistent memory, dynamic skill creation, and cross-platform binary support.

## Key Components
- **Core Agent (`src/agent.ts`)**: Handles model communication, items-based streaming, and manual history synchronization.
- **Headless CLI (`src/headless.ts`)**: The primary interactive interface with support for local commands and session resumption.
- **Tools System (`src/tools.ts`)**: Extensible tool registry including enhanced web search (DDG + Wikipedia), shell access, and file operations.
- **Tauri App (`tauri-app/`)**: Native desktop application scaffold.

## Local Commands
- `/help`: Show available commands.
- `/debug [0-9|on|off]`: Set debug levels (Level 9 for full SDK logs).
- `/reasoning [off|low|medium|high|show|hide]`: Control CoT effort and streaming visibility.
- `/free [on|off]`: Route to free models via `openrouter/free`.
- `/skill <desc>`: Generate specialized sub-agents.
- `! <cmd>`: Direct shell execution.

## Build & Release
- **`./build-sea.sh`**: Builds standalone cross-platform binaries using Node SEA.
- **`./build-tauri.sh`**: Builds native installers (.dmg, .msi, .deb).
- **CI/CD**: `.github/workflows/release.yml` automates releases on version tags (`vYY.MM.DD.N`).

## Session Context
- All code development has moved to `./github.com/leok7v/orca/`.
- The agent starts in `/free` mode by default.
- History is stored in `.ora/` as timestamped JSON.
- Base tool descriptions are exported to `.ora/SKILLS.md`.
