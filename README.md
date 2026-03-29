# 🐋 ORCA: Open Router Compute Agent

ORCA is a powerful, interactive command-line AI agent built on the OpenRouter SDK. It features a completely modular tool architecture, dynamic memory, deep reasoning (Chain of Thought), and cross-platform capabilities.

## Features
- **File System & Shell Access**: Inspect files, list directories, and run shell commands directly from the agent.
- **Enhanced Web Search**: Fallback-aware DuckDuckGo and Wikipedia search capability for high-fidelity research.
- **Skill Generation**: Tell ORCA to generate a specialized skill (e.g. `/skill "Python script executor"`) and it will create a dedicated sub-agent that becomes available on the next launch.
- **Memory & History**: Remembers your previous conversations in `./.ora/` and can seamlessly pick up where you left off (`--resume`).
- **Free Model Toggle**: Use `/free on` to instantly switch to high-quality free models like Gemini 2.5 Flash and Llama 3.

## Usage

Start the agent:
```bash
./orca
```

Resume the previous session:
```bash
./orca --resume
```

### Versioning Scheme
ORCA uses a dual versioning system:
- **Marketing Version**: `YY.MM.DD` (e.g., `26.03.29`) - used for public releases and Tauri bundles.
- **Build Version**: `YYMMDD.HHMM` (UTC) - used for internal build tracking and displayed in the CLI header.

### In-App Commands
- `/help` - Show all commands
- `/debug [0-9|on|off]` - Set verbosity. `9` shows full SDK network logs.
- `/reasoning [off|low|medium|high|show|hide]` - Toggle Chain of Thought reasoning for supported models.
- `/free [on|off]` - Toggle free model routing.
- `/skill <description>` - Create a sub-agent.
- `! <cmd>` - Run a local shell command manually.

## Packaging for Desktop

### 1. Single-Binary CLI (Node SEA)
Use the included build script to package ORCA into a standalone binary that requires zero dependencies (no Node.js required on the target machine).

```bash
./build-sea.sh
```
This generates an executable (`orca-macos` on Mac) that you can distribute. See the script for Windows (`orca.exe`) and Linux (`orca-linux`) instructions.

### 2. Tauri App (Desktop UI)
A foundational Tauri wrapper is included in the `/tauri-app` directory. It uses React and Vite. You can use this to wrap the ORCA backend and build an embedded terminal experience.

To run the Tauri dev environment (requires Rust):
```bash
cd tauri-app
npm install
npm run tauri dev
```

To build installers (`.dmg`, `.exe`, `.deb`):
```bash
npm run tauri build
```
