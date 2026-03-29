import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useEffect, useCallback } from 'react';
import { render, Box, Text, useInput, useApp } from 'ink';
import { createAgent } from './agent.js';
import { defaultTools } from './tools.js';
// Initialize agent (runs independently of UI)
const agent = createAgent({
    apiKey: process.env.OPENROUTER_API_KEY || 'sk-or-v1-placeholder',
    model: 'openrouter/auto',
    instructions: 'You are a helpful assistant. Be concise.',
    tools: defaultTools,
    httpReferer: process.env.APP_URL || 'https://github.com/OpenRouterTeam/openrouter-agent',
    appTitle: process.env.APP_TITLE || 'OpenRouter Agent Demo',
});
function ChatMessage({ message }) {
    const isUser = message.role === 'user';
    return (_jsxs(Box, { flexDirection: "column", marginBottom: 1, children: [_jsx(Box, { children: _jsx(Text, { bold: true, color: isUser ? 'cyan' : 'green', children: isUser ? '▶ You' : '◀ Assistant' }) }), _jsx(Text, { wrap: "wrap", children: message.content })] }));
}
// Render streaming items by type using the items-based pattern
function ItemRenderer({ item }) {
    switch (item.type) {
        case 'message': {
            const textContent = item.content?.find((c) => c.type === 'output_text');
            const text = textContent && 'text' in textContent ? textContent.text : '';
            return (_jsxs(Box, { flexDirection: "column", marginBottom: 1, children: [_jsx(Box, { children: _jsx(Text, { bold: true, color: "green", children: "\u25C0 Assistant" }) }), _jsx(Text, { wrap: "wrap", children: text }), item.status !== 'completed' && _jsx(Text, { color: "gray", children: "\u258C" })] }));
        }
        case 'function_call':
            return (_jsx(Box, { children: _jsxs(Text, { color: "yellow", children: [item.status === 'completed' ? '  ✓' : '  🔧', " ", item.name, item.status === 'in_progress' && '...'] }) }));
        case 'web_search_call':
            return (_jsx(Box, { children: _jsxs(Text, { color: "blue", children: [item.status === 'completed' ? '  ✓' : '  🌐', " Searching: ", item.query, item.status === 'in_progress' && '...'] }) }));
        case 'reasoning': {
            const reasoningText = item.content?.find((c) => c.type === 'reasoning_text');
            const text = reasoningText && 'text' in reasoningText ? reasoningText.text : '';
            return (_jsxs(Box, { flexDirection: "column", marginBottom: 1, children: [_jsx(Box, { children: _jsx(Text, { bold: true, color: "magenta", children: "\uD83D\uDCAD Thinking" }) }), _jsx(Text, { wrap: "wrap", color: "gray", children: text })] }));
        }
        default:
            return null;
    }
}
function InputField({ value, onChange, onSubmit, disabled, }) {
    useInput((input, key) => {
        if (disabled)
            return;
        if (key.return)
            onSubmit();
        else if (key.backspace || key.delete) {
            onChange(value.slice(0, -1));
        }
        else if (input && !key.ctrl && !key.meta) {
            onChange(value + input);
        }
    });
    return (_jsxs(Box, { children: [_jsx(Text, { color: "yellow", children: '> ' }), _jsx(Text, { children: value }), _jsx(Text, { color: "gray", children: disabled ? ' ···' : '█' })] }));
}
function App() {
    const { exit } = useApp();
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    // Use Map keyed by item ID for efficient React state updates (items-based pattern)
    const [items, setItems] = useState(new Map());
    useInput((_, key) => {
        if (key.escape)
            exit();
    });
    // Subscribe to agent events using items-based streaming
    useEffect(() => {
        const onThinkingStart = () => {
            setIsLoading(true);
            setItems(new Map()); // Clear items for new response
        };
        // Items-based streaming: replace items by ID, don't accumulate
        const onItemUpdate = (item) => {
            setItems((prev) => {
                const next = new Map(prev);
                next.set(item.id, item);
                return next;
            });
        };
        const onMessageAssistant = () => {
            setMessages(agent.getMessages().filter(m => m.role !== 'system'));
            setItems(new Map()); // Clear streaming items
            setIsLoading(false);
        };
        const onError = (err) => {
            setIsLoading(false);
            console.error(err);
        };
        agent.on('thinking:start', onThinkingStart);
        agent.on('item:update', onItemUpdate);
        agent.on('message:assistant', onMessageAssistant);
        agent.on('error', onError);
        return () => {
            agent.off('thinking:start', onThinkingStart);
            agent.off('item:update', onItemUpdate);
            agent.off('message:assistant', onMessageAssistant);
            agent.off('error', onError);
        };
    }, []);
    const sendMessage = useCallback(async () => {
        if (!input.trim() || isLoading)
            return;
        const text = input.trim();
        setInput('');
        setMessages((prev) => [...prev, { role: 'user', content: text }]);
        try {
            await agent.send(text);
        }
        catch (e) {
            // Error handled by listener
        }
    }, [input, isLoading]);
    return (_jsxs(Box, { flexDirection: "column", padding: 1, children: [_jsxs(Box, { marginBottom: 1, children: [_jsx(Text, { bold: true, color: "magenta", children: "\uD83E\uDD16 OpenRouter Agent" }), _jsx(Text, { color: "gray", children: " (Esc to exit)" })] }), _jsxs(Box, { flexDirection: "column", marginBottom: 1, children: [messages.map((msg, i) => (_jsx(ChatMessage, { message: msg }, i))), Array.from(items.values()).map((item) => (_jsx(ItemRenderer, { item: item }, item.id)))] }), _jsx(Box, { borderStyle: "single", borderColor: "gray", paddingX: 1, children: _jsx(InputField, { value: input, onChange: setInput, onSubmit: sendMessage, disabled: isLoading }) })] }));
}
render(_jsx(App, {}));
