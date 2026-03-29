import { createAgent } from './agent.js';
import { defaultTools, exportToolsToMarkdown } from './tools.js';
import { tool } from '@openrouter/sdk';
import { z } from 'zod/v4';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
const execAsync = promisify(exec);
async function main() {
    let debugLevel = 0;
    let activeCommand = false;
    let isAgentRunning = false;
    let showReasoning = true;
    let currentReasoning = '';
    const APP_VERSION = process.env.APP_VERSION || '1.0.0';
    const BUILD_VERSION = process.env.BUILD_VERSION || 'debug';
    const ORCA_DIR = path.join(process.cwd(), '.ora'); // Keep directory name for continuity or change if desired
    const args = process.argv.slice(2);
    const isResume = args.includes('--resume');
    try {
        await fs.mkdir(ORCA_DIR, { recursive: true });
    }
    catch (err) {
        console.error('❌ Failed to create .orca directory');
    }
    try {
        const baseSkillsMd = exportToolsToMarkdown(defaultTools);
        await fs.writeFile(path.join(ORCA_DIR, 'SKILLS.md'), baseSkillsMd);
    }
    catch (err) {
        console.error('❌ Failed to dump base skills');
    }
    const customTools = [];
    try {
        const files = await fs.readdir(ORCA_DIR);
        const skillFiles = files.filter(f => f.startsWith('SKILLS-') && f.endsWith('.md'));
        for (const f of skillFiles) {
            const skillName = f.replace('SKILLS-', '').replace('.md', '');
            const content = await fs.readFile(path.join(ORCA_DIR, f), 'utf-8');
            const skillTool = tool({
                name: `skill_${skillName}`,
                description: `Expert assistant for: ${skillName}. Call this to delegate complex tasks.`,
                inputSchema: z.object({
                    task: z.string().describe('The task or question for the expert agent'),
                }),
                execute: async ({ task }) => {
                    console.log(`\n🤖 Invoking Skill Agent: ${skillName}...`);
                    const subAgent = createAgent({
                        apiKey: process.env.OPENROUTER_API_KEY || '',
                        instructions: content,
                        model: 'openrouter/auto',
                    });
                    const result = await subAgent.sendSync(task);
                    console.log(`🤖 Skill Agent ${skillName} finished.\n`);
                    return result;
                }
            });
            customTools.push(skillTool);
            console.log(`⚙️ Loaded skill: ${skillName}`);
        }
    }
    catch (err) {
        console.error('❌ Failed to load custom skills:', err);
    }
    const agent = createAgent({
        apiKey: process.env.OPENROUTER_API_KEY || 'sk-or-v1-placeholder',
        model: 'openrouter/auto',
        instructions: 'You are a helpful assistant with access to tools. If you use a tool, explain what you are doing.',
        tools: [...defaultTools, ...customTools],
        httpReferer: process.env.APP_URL || 'https://github.com/OpenRouterTeam/orca',
        appTitle: process.env.APP_TITLE || 'ORCA - Open Router Compute Agent',
        debugLevel: 0,
        reasoningEffort: 'off',
        freeMode: true,
        appVersion: APP_VERSION,
        buildVersion: BUILD_VERSION,
    });
    let currentHistoryFile = '';
    if (isResume) {
        try {
            const files = await fs.readdir(ORCA_DIR);
            const jsonFiles = files
                .filter(f => f.endsWith('.json') && f !== 'latest.json')
                .sort()
                .reverse();
            if (jsonFiles.length > 0) {
                const latestFile = jsonFiles[0];
                const data = await fs.readFile(path.join(ORCA_DIR, latestFile), 'utf-8');
                const history = JSON.parse(data);
                agent.setHistory(history);
                currentHistoryFile = latestFile;
                console.log(`♻️ Resumed conversation from ${latestFile} (${history.length} messages)`);
            }
            else {
                console.log('ℹ️ No history found to resume. Starting new conversation.');
            }
        }
        catch (err) {
            console.error('❌ Failed to resume history:', err);
        }
    }
    if (!currentHistoryFile) {
        const now = new Date();
        const timestamp = now.toISOString().replace(/[:T-]/g, '').split('.')[0];
        currentHistoryFile = `${timestamp}.json`;
    }
    async function saveHistory() {
        try {
            const history = agent.getHistory();
            const filePath = path.join(ORCA_DIR, currentHistoryFile);
            await fs.writeFile(filePath, JSON.stringify(history, null, 2));
            await fs.writeFile(path.join(ORCA_DIR, 'latest.json'), JSON.stringify(history, null, 2));
        }
        catch (err) { }
    }
    agent.on('thinking:start', () => {
        currentReasoning = '';
        if (debugLevel >= 1)
            console.log(`\n[DEBUG-${debugLevel}] 🧠 Thinking started...`);
        else
            console.log('\n🤔 Thinking...');
    });
    agent.on('reasoning:update', (text) => {
        if (showReasoning) {
            const delta = text.slice(currentReasoning.length);
            if (delta) {
                process.stdout.write(`\x1b[2m${delta}\x1b[0m`);
                currentReasoning = text;
            }
        }
    });
    agent.on('tool:call', (name, args) => {
        if (debugLevel >= 1) {
            console.log(`\n🔧 Tool Call: ${name}`, JSON.stringify(args));
        }
        else {
            console.log(`\n🔧 Tool Call: ${name}`);
        }
    });
    agent.on('tool:result', (callId, result) => {
        if (debugLevel >= 5) {
            console.log(`✅ Tool Result [${callId}]:`, JSON.stringify(result, null, 2));
        }
        else if (debugLevel >= 1) {
            console.log(`✅ Tool Result [${callId}]: Object returned`);
        }
    });
    agent.on('debug:message', (info) => {
        if (debugLevel >= 5)
            console.log(`[DEBUG-INFO] ${info}`);
    });
    agent.on('stream:delta', (delta) => process.stdout.write(delta));
    agent.on('stream:end', () => console.log('\n'));
    agent.on('message:assistant', () => {
        saveHistory();
    });
    agent.on('error', (err) => {
        if (err.message !== 'Agent interrupted by user.') {
            console.error('❌ Error Event:', err.message);
        }
    });
    const readline = await import('readline');
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: true
    });
    console.log(`🐋 ORCA ${APP_VERSION} (${BUILD_VERSION}) ready (${currentHistoryFile}). Level ${debugLevel}.`);
    console.log('Commands: /help, /debug, /reasoning, /free, ! <cmd>, /skill\n');
    const prompt = () => {
        if (rl.closed)
            return;
        rl.question('You: ', async (input) => {
            const trimmed = input.trim();
            if (!trimmed) {
                prompt();
                return;
            }
            if (trimmed === '/help') {
                console.log('\n🐋 O.R.C.A. - Open Router Compute Agent');
                console.log('📖 Local Commands:');
                console.log('  /help                Show this help message');
                console.log('  /debug [0-9|on|off]  Set debug level (9=SDK logs, 0=off)');
                console.log('  /debug (no arg)      Toggle debug between 0 and 9');
                console.log('  /reasoning [lvl]     Set CoT effort: off, low, medium, high');
                console.log('  /reasoning show|hide Toggle streaming of reasoning tokens');
                console.log('  /free [on|off]       Toggle routing to free models only');
                console.log('  /skill <description> Create a new specialized agent tool');
                console.log('  ! <shell command>    Run a local command directly');
                console.log('  Ctrl+C               1st: Stop agent, 2nd: Exit ORCA\n');
                prompt();
                return;
            }
            if (trimmed.startsWith('/free')) {
                const parts = trimmed.split(' ');
                if (parts.length === 1) {
                    const newState = !agent.getFreeMode();
                    agent.setFreeMode(newState);
                    console.log(`🆓 Free mode ${newState ? 'enabled' : 'disabled'}.\n`);
                }
                else {
                    const mode = parts[1];
                    if (mode === 'on') {
                        agent.setFreeMode(true);
                        console.log('🆓 Free mode enabled.\n');
                    }
                    else if (mode === 'off') {
                        agent.setFreeMode(false);
                        console.log('🆓 Free mode disabled.\n');
                    }
                    else {
                        console.log('Usage: /free [on|off]\n');
                    }
                }
                prompt();
                return;
            }
            if (trimmed.startsWith('/debug')) {
                const parts = trimmed.split(' ');
                if (parts.length === 1) {
                    debugLevel = debugLevel === 0 ? 9 : 0;
                }
                else {
                    const arg = parts[1];
                    if (arg === 'on')
                        debugLevel = 9;
                    else if (arg === 'off')
                        debugLevel = 0;
                    else {
                        const level = parseInt(arg);
                        if (!isNaN(level) && level >= 0 && level <= 9)
                            debugLevel = level;
                        else {
                            console.log('Usage: /debug [0-9|on|off]\n');
                            prompt();
                            return;
                        }
                    }
                }
                agent.setDebugLevel(debugLevel);
                console.log(`🐞 Debug level set to ${debugLevel}.\n`);
                prompt();
                return;
            }
            if (trimmed.startsWith('/reasoning')) {
                const parts = trimmed.split(' ');
                if (parts.length > 1) {
                    const arg = parts[1].toLowerCase();
                    if (['off', 'low', 'medium', 'high'].includes(arg)) {
                        agent.setReasoningEffort(arg);
                        console.log(`🧠 Reasoning effort set to ${arg}.\n`);
                    }
                    else if (arg === 'show') {
                        showReasoning = true;
                        console.log('🧠 Reasoning visibility enabled.\n');
                    }
                    else if (arg === 'hide') {
                        showReasoning = false;
                        console.log('🧠 Reasoning visibility disabled.\n');
                    }
                    else if (arg === 'on') {
                        agent.setReasoningEffort('medium');
                        console.log('🧠 Reasoning effort set to medium.\n');
                    }
                    else {
                        console.log('Usage: /reasoning [off|low|medium|high|show|hide]\n');
                    }
                }
                else {
                    const currentEffort = agent.getReasoningEffort();
                    console.log(`🧠 Current reasoning: ${currentEffort}, visibility: ${showReasoning ? 'show' : 'hide'}\n`);
                }
                prompt();
                return;
            }
            if (trimmed.startsWith('/skill ')) {
                const desc = trimmed.slice(7).trim();
                console.log(`\n🛠️  Creating skill: ${desc}...`);
                try {
                    const architectPrompt = `You are a skill architect. Create a detailed system instruction for an AI agent whose purpose is: ${desc}. 
          Return ONLY a JSON object with:
          {
            "name": "short_snake_case_name",
            "instructions": "full system instructions"
          }`;
                    const result = await agent.sendSync(architectPrompt);
                    const jsonMatch = result.match(/\{[\s\S]*\}/);
                    if (jsonMatch) {
                        const data = JSON.parse(jsonMatch[0]);
                        const filePath = path.join(ORCA_DIR, `SKILLS-${data.name}.md`);
                        await fs.writeFile(filePath, data.instructions);
                        console.log(`✅ Skill saved to ${filePath}. Restart to use 'skill_${data.name}'.\n`);
                    }
                    else {
                        console.error('❌ Failed to parse skill JSON.');
                    }
                }
                catch (e) {
                    console.error(`❌ Skill Creation Error: ${e.message}`);
                }
                prompt();
                return;
            }
            if (trimmed.startsWith('!')) {
                const cmd = trimmed.slice(1).trim();
                console.log(`\n💻 Executing: ${cmd}`);
                activeCommand = true;
                try {
                    const { stdout, stderr } = await execAsync(cmd);
                    if (stdout)
                        console.log(stdout.trim());
                    if (stderr)
                        console.error(stderr.trim());
                }
                catch (e) {
                    if (e.signal === 'SIGINT')
                        console.log('\n💻 Command interrupted.');
                    else
                        console.error(`❌ Shell Error: ${e.message}`);
                }
                activeCommand = false;
                console.log('');
                prompt();
                return;
            }
            try {
                isAgentRunning = true;
                await agent.send(trimmed).catch(e => {
                    if (e.name !== 'AbortError')
                        console.error('❌ Agent Send Catch:', e.message);
                });
            }
            catch (e) {
                if (e.name !== 'AbortError')
                    console.error('❌ Agent Send Try-Catch:', e.message);
            }
            finally {
                isAgentRunning = false;
                await saveHistory();
            }
            prompt();
        });
    };
    rl.on('SIGINT', () => {
        if (isAgentRunning) {
            console.log('\n🛑 Interrupting agent...');
            agent.stop();
        }
        else if (activeCommand) {
            console.log('\n🛑 Interrupting command...');
        }
        else {
            console.log('\n👋 Exiting ORCA...');
            rl.close();
            process.exit(0);
        }
    });
    rl.on('close', () => { process.exit(0); });
    prompt();
}
main().catch(console.error);
