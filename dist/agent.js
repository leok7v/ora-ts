import { OpenRouter, stepCountIs } from '@openrouter/sdk';
import { EventEmitter } from 'eventemitter3';
// The Agent class - runs independently of any UI
export class Agent extends EventEmitter {
    client;
    messages = [];
    config;
    debugLevel = 0;
    reasoningEffort = 'off';
    freeMode = false;
    constructor(config) {
        super();
        this.debugLevel = config.debugLevel ?? 0;
        this.reasoningEffort = config.reasoningEffort ?? 'off';
        this.freeMode = config.freeMode ?? false;
        const dynamicLogger = {
            log: (...args) => this.debugLevel >= 9 && console.log('[SDK-LOG]', ...args),
            error: (...args) => this.debugLevel >= 1 && console.error('[SDK-ERR]', ...args),
            warn: (...args) => this.debugLevel >= 5 && console.warn('[SDK-WARN]', ...args),
            info: (...args) => this.debugLevel >= 7 && console.info('[SDK-INFO]', ...args),
            group: (...args) => this.debugLevel >= 9 && console.group(...args),
            groupEnd: () => this.debugLevel >= 9 && console.groupEnd(),
        };
        this.client = new OpenRouter({
            apiKey: config.apiKey,
            httpReferer: config.httpReferer,
            appTitle: config.appTitle,
            debugLogger: dynamicLogger,
        });
        this.config = {
            apiKey: config.apiKey,
            model: config.model ?? 'openrouter/auto',
            models: config.models ?? [],
            instructions: config.instructions ?? 'You are a helpful assistant.',
            tools: config.tools ?? [],
            maxSteps: config.maxSteps ?? 20,
            httpReferer: config.httpReferer ?? '',
            appTitle: config.appTitle ?? '',
            debugLevel: this.debugLevel,
            reasoningEffort: this.reasoningEffort,
            freeMode: this.freeMode,
            appVersion: config.appVersion ?? '1.0.0',
            buildVersion: config.buildVersion ?? 'debug',
        };
    }
    setDebugLevel(level) {
        this.debugLevel = level;
        this.config.debugLevel = level;
    }
    getDebugLevel() {
        return this.debugLevel;
    }
    setReasoningEffort(effort) {
        this.reasoningEffort = effort;
        this.config.reasoningEffort = effort;
    }
    getReasoningEffort() {
        return this.reasoningEffort;
    }
    setFreeMode(enabled) {
        this.freeMode = enabled;
        this.config.freeMode = enabled;
    }
    getFreeMode() {
        return this.freeMode;
    }
    getMessages() {
        return [...this.messages];
    }
    getHistory() {
        return [...this.messages];
    }
    setHistory(history) {
        this.messages = [...history];
    }
    clearHistory() {
        this.messages = [];
    }
    setInstructions(instructions) {
        this.config.instructions = instructions;
    }
    addTool(newTool) {
        this.config.tools.push(newTool);
    }
    stop() {
        if (this.abortController) {
            this.abortController.abort();
            this.abortController = null;
        }
    }
    abortController = null;
    async send(content) {
        this.stop();
        this.abortController = new AbortController();
        const userMessage = { role: 'user', content };
        this.messages.push(userMessage);
        this.emit('message:user', userMessage);
        this.emit('thinking:start');
        if (this.debugLevel >= 5) {
            this.emit('debug:message', `Current History (${this.messages.length} messages)`);
        }
        let targetModel = this.config.models.length > 0 ? undefined : this.config.model;
        let targetModels = this.config.models.length > 0 ? this.config.models : undefined;
        if (this.freeMode) {
            targetModel = undefined;
            targetModels = [
                'google/gemini-2.5-flash:free',
                'meta-llama/llama-3-8b-instruct:free',
                'meta-llama/llama-3.1-8b-instruct:free',
                'mistralai/mistral-7b-instruct:free',
                'openchat/openchat-7b:free'
            ];
        }
        try {
            const result = this.client.callModel({
                model: targetModel,
                models: targetModels,
                instructions: this.config.instructions,
                input: this.messages.map((m) => ({ role: m.role, content: m.content })),
                tools: this.config.tools.length > 0 ? this.config.tools : undefined,
                stopWhen: [stepCountIs(this.config.maxSteps)],
                reasoning: this.reasoningEffort !== 'off' ? {
                    enabled: true,
                    effort: this.reasoningEffort,
                } : undefined,
            }, {
                signal: this.abortController.signal
            });
            this.emit('stream:start');
            let fullText = '';
            const assistantMessages = new Map();
            for await (const item of result.getItemsStream()) {
                try {
                    this.emit('item:update', item);
                    const anyItem = item;
                    if (!anyItem || typeof anyItem !== 'object' || !anyItem.type)
                        continue;
                    switch (anyItem.type) {
                        case 'message':
                            assistantMessages.set(anyItem.id, anyItem);
                            const textContent = anyItem.content?.find((c) => c.type === 'output_text');
                            if (textContent && 'text' in textContent) {
                                const newText = textContent.text;
                                if (newText !== fullText) {
                                    const delta = newText.slice(fullText.length);
                                    fullText = newText;
                                    this.emit('stream:delta', delta, fullText);
                                }
                            }
                            break;
                        case 'function_call':
                            if (anyItem.status === 'completed' && anyItem.name) {
                                this.emit('tool:call', anyItem.name, JSON.parse(anyItem.arguments || '{}'));
                            }
                            break;
                        case 'function_call_output':
                            this.emit('tool:result', anyItem.callId || anyItem.id, anyItem.output);
                            break;
                        case 'web_search_call':
                            if (anyItem.status === 'completed' || anyItem.status === 'searching') {
                                const query = anyItem.action?.query || anyItem.query || 'unknown query';
                                this.emit('tool:call', 'web_search', { query });
                            }
                            break;
                        case 'web_search_call_output':
                            this.emit('tool:result', anyItem.id, anyItem.results || anyItem.output);
                            break;
                        case 'reasoning':
                            const reasoningPart = anyItem.summary?.find((s) => s.type === 'summary_text');
                            if (reasoningPart && reasoningPart.text) {
                                this.emit('reasoning:update', reasoningPart.text);
                            }
                            break;
                    }
                }
                catch (itemErr) {
                    if (this.debugLevel >= 1) {
                        console.error('[DEBUG-ITEM-ERR]', itemErr);
                    }
                }
            }
            for (const msg of assistantMessages.values()) {
                const content = msg.content
                    ?.filter((c) => c.type === 'output_text')
                    ?.map((c) => c.text)
                    ?.join('') || '';
                if (content) {
                    this.messages.push({ role: 'assistant', content });
                }
            }
            if (!fullText) {
                if (this.debugLevel >= 5)
                    console.log('[DEBUG] No assistant text generated. Synthesis turn...');
                const finalResult = this.client.callModel({
                    model: targetModel,
                    models: targetModels,
                    instructions: this.config.instructions + "\n\nProvide a final concise answer based on all previous tool results.",
                    input: this.messages.map((m) => ({ role: m.role, content: m.content })),
                    reasoning: this.reasoningEffort !== 'off' ? {
                        enabled: true,
                        effort: this.reasoningEffort,
                    } : undefined,
                }, {
                    signal: this.abortController.signal
                });
                fullText = await finalResult.getText();
                this.emit('stream:delta', fullText, fullText);
                this.messages.push({ role: 'assistant', content: fullText });
                this.emit('message:assistant', { role: 'assistant', content: fullText });
            }
            else {
                this.emit('stream:end', fullText);
                this.emit('message:assistant', { role: 'assistant', content: fullText });
            }
            return fullText;
        }
        catch (err) {
            if (err.name === 'AbortError') {
                this.emit('error', new Error('Agent interrupted by user.'));
                return 'Interrupted.';
            }
            const error = err instanceof Error ? err : new Error(String(err));
            this.emit('error', error);
            throw error;
        }
        finally {
            this.emit('thinking:end');
            this.abortController = null;
        }
    }
    async sendSync(content) {
        const userMessage = { role: 'user', content };
        this.messages.push(userMessage);
        this.emit('message:user', userMessage);
        let targetModel = this.config.models.length > 0 ? undefined : this.config.model;
        let targetModels = this.config.models.length > 0 ? this.config.models : undefined;
        if (this.freeMode) {
            targetModel = undefined;
            targetModels = [
                'google/gemini-2.5-flash:free',
                'meta-llama/llama-3-8b-instruct:free',
                'meta-llama/llama-3.1-8b-instruct:free',
                'mistralai/mistral-7b-instruct:free',
                'openchat/openchat-7b:free'
            ];
        }
        try {
            const result = this.client.callModel({
                model: targetModel,
                models: targetModels,
                instructions: this.config.instructions,
                input: this.messages.map((m) => ({ role: m.role, content: m.content })),
                tools: this.config.tools.length > 0 ? this.config.tools : undefined,
                stopWhen: [stepCountIs(this.config.maxSteps)],
                reasoning: this.reasoningEffort !== 'off' ? {
                    enabled: true,
                    effort: this.reasoningEffort,
                } : undefined,
            });
            const fullText = await result.getText();
            const assistantMessage = { role: 'assistant', content: fullText };
            this.messages.push(assistantMessage);
            this.emit('message:assistant', assistantMessage);
            return fullText;
        }
        catch (err) {
            const error = err instanceof Error ? err : new Error(String(err));
            this.emit('error', error);
            throw error;
        }
    }
}
export function createAgent(config) {
    return new Agent(config);
}
