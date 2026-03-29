import { OpenRouter, stepCountIs } from '@openrouter/sdk';
import type { Tool } from '@openrouter/sdk';
// @ts-ignore - Import from subpath which is not exported from root in this version
import type { StreamableOutputItem } from '@openrouter/sdk/lib/stream-transformers.js';
import { EventEmitter } from 'eventemitter3';
import { z } from 'zod';

// Message types
export interface Message {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
}

// Agent events for hooks (items-based streaming model)
export interface AgentEvents {
  'message:user': (message: Message) => void;
  'message:assistant': (message: Message) => void;
  'item:update': (item: StreamableOutputItem) => void;
  'stream:start': () => void;
  'stream:delta': (delta: string, accumulated: string) => void;
  'stream:end': (fullText: string) => void;
  'tool:call': (name: string, args: unknown) => void;
  'tool:result': (callId: string, result: unknown) => void;
  'reasoning:update': (text: string) => void;
  'error': (error: Error) => void;
  'thinking:start': () => void;
  'thinking:end': () => void;
  'debug:message': (info: string) => void;
}


// Agent configuration
export interface AgentConfig {
  apiKey: string;
  model?: string;
  models?: string[];
  instructions?: string;
  tools?: Tool[];
  maxSteps?: number;
  httpReferer?: string;
  appTitle?: string;
  debugLevel?: number;
  reasoningEffort?: 'low' | 'medium' | 'high' | 'off';
  freeMode?: boolean;
}

// The Agent class - runs independently of any UI
export class Agent extends EventEmitter<AgentEvents> {
  private client: OpenRouter;
  private messages: Message[] = [];
  private config: Required<Omit<AgentConfig, 'apiKey'>> & { apiKey: string };
  private debugLevel: number = 0;
  private reasoningEffort: 'low' | 'medium' | 'high' | 'off' = 'off';
  private freeMode: boolean = false;

  constructor(config: AgentConfig) {
    super();
    this.debugLevel = config.debugLevel ?? 0;
    this.reasoningEffort = config.reasoningEffort ?? 'off';
    this.freeMode = config.freeMode ?? false;
    
    const dynamicLogger = {
      log: (...args: any[]) => this.debugLevel >= 9 && console.log('[SDK-LOG]', ...args),
      error: (...args: any[]) => this.debugLevel >= 1 && console.error('[SDK-ERR]', ...args),
      warn: (...args: any[]) => this.debugLevel >= 5 && console.warn('[SDK-WARN]', ...args),
      info: (...args: any[]) => this.debugLevel >= 7 && console.info('[SDK-INFO]', ...args),
      group: (...args: any[]) => this.debugLevel >= 9 && console.group(...args),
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
    };
  }

  setFreeMode(enabled: boolean): void {
    this.freeMode = enabled;
    this.config.freeMode = enabled;
  }

  getFreeMode(): boolean {
    return this.freeMode;
  }

  setDebugLevel(level: number): void {
    this.debugLevel = level;
    this.config.debugLevel = level;
  }

  getDebugLevel(): number {
    return this.debugLevel;
  }

  setReasoningEffort(effort: 'low' | 'medium' | 'high' | 'off'): void {
    this.reasoningEffort = effort;
    this.config.reasoningEffort = effort;
  }

  getReasoningEffort(): 'low' | 'medium' | 'high' | 'off' {
    return this.reasoningEffort;
  }

  getMessages(): Message[] {
    return [...this.messages];
  }

  getHistory(): Message[] {
    return [...this.messages];
  }

  setHistory(history: Message[]): void {
    this.messages = [...history];
  }

  clearHistory(): void {
    this.messages = [];
  }

  setInstructions(instructions: string): void {
    this.config.instructions = instructions;
  }

  addTool(newTool: Tool): void {
    this.config.tools.push(newTool);
  }

  stop(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  private abortController: AbortController | null = null;

  async send(content: string): Promise<string> {
    this.stop();
    this.abortController = new AbortController();

    const userMessage: Message = { role: 'user', content };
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
        input: this.messages.map((m) => ({ role: m.role as any, content: m.content })),
        tools: this.config.tools.length > 0 ? this.config.tools : undefined,
        stopWhen: [stepCountIs(this.config.maxSteps)],
        reasoning: this.reasoningEffort !== 'off' ? {
          enabled: true,
          effort: this.reasoningEffort as any,
        } : undefined,
      }, {
        signal: this.abortController.signal
      });

      this.emit('stream:start');
      let fullText = '';
      
      const assistantMessages = new Map<string, any>();

      for await (const item of result.getItemsStream()) {
        try {
          this.emit('item:update', item);

          const anyItem = item as any;
          if (!anyItem || typeof anyItem !== 'object' || !anyItem.type) continue;

          switch (anyItem.type) {
            case 'message':
              assistantMessages.set(anyItem.id, anyItem);
              
              const textContent = anyItem.content?.find((c: any) => c.type === 'output_text');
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
              // Progressively updated reasoning text
              const reasoningPart = anyItem.summary?.find((s: any) => s.type === 'summary_text');
              if (reasoningPart && reasoningPart.text) {
                this.emit('reasoning:update', reasoningPart.text);
              }
              break;
          }
        } catch (itemErr) {
          if (this.debugLevel >= 1) {
            console.error('[DEBUG-ITEM-ERR]', itemErr);
          }
        }
      }

      for (const msg of assistantMessages.values()) {
        const content = msg.content
          ?.filter((c: any) => c.type === 'output_text')
          ?.map((c: any) => c.text)
          ?.join('') || '';
        
        if (content) {
          this.messages.push({ role: 'assistant', content });
        }
      }

      if (!fullText) {
        if (this.debugLevel >= 5) console.log('[DEBUG] No assistant text generated. Synthesis turn...');
        
        const finalResult = this.client.callModel({
          model: this.config.models.length > 0 ? undefined : this.config.model,
          models: this.config.models.length > 0 ? this.config.models : undefined,
          instructions: this.config.instructions + "\n\nProvide a final concise answer based on all previous tool results.",
          input: this.messages.map((m) => ({ role: m.role as any, content: m.content })),
          reasoning: this.reasoningEffort !== 'off' ? {
            enabled: true,
            effort: this.reasoningEffort as any,
          } : undefined,
        }, {
          signal: this.abortController.signal
        });

        fullText = await finalResult.getText();
        this.emit('stream:delta', fullText, fullText);
        
        this.messages.push({ role: 'assistant', content: fullText });
        this.emit('message:assistant', { role: 'assistant', content: fullText } as any);
      } else {
        this.emit('stream:end', fullText);
        this.emit('message:assistant', { role: 'assistant', content: fullText } as any);
      }

      return fullText;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        this.emit('error', new Error('Agent interrupted by user.'));
        return 'Interrupted.';
      }
      const error = err instanceof Error ? err : new Error(String(err));
      this.emit('error', error);
      throw error;
    } finally {
      this.emit('thinking:end');
      this.abortController = null;
    }
  }

  async sendSync(content: string): Promise<string> {
    const userMessage: Message = { role: 'user', content };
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
        input: this.messages.map((m) => ({ role: m.role as any, content: m.content })),
        tools: this.config.tools.length > 0 ? this.config.tools : undefined,
        stopWhen: [stepCountIs(this.config.maxSteps)],
        reasoning: this.reasoningEffort !== 'off' ? {
          enabled: true,
          effort: this.reasoningEffort as any,
        } : undefined,
      });

      const fullText = await result.getText();
      const assistantMessage: Message = { role: 'assistant', content: fullText };
      this.messages.push(assistantMessage);
      this.emit('message:assistant', assistantMessage as any);

      return fullText;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emit('error', error);
      throw error;
    }
  }
}

export function createAgent(config: AgentConfig): Agent {
  return new Agent(config);
}
