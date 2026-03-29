import { tool, type Tool } from '@openrouter/sdk';
import { z } from 'zod/v4';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

const DUCK_HEADERS = {
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
  'DNT': '1',
  'Pragma': 'no-cache',
  'Sec-CH-UA': '"Not:A-Brand";v="99", "Google Chrome";v="145", "Chromium";v="145"',
  'Sec-CH-UA-Mobile': '?0',
  'Sec-CH-UA-Platform': '"macOS"',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
  'Content-Type': 'application/x-www-form-urlencoded'
};

async function performDDGSearch(query: string) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`;
  try {
    const response = await fetch(url, { headers: DUCK_HEADERS });
    const data = await response.json();
    return {
      abstract: data.AbstractText || "",
      source: data.AbstractSource || "",
      related_topics: data.RelatedTopics?.slice(0, 3).map((t: any) => t.Text).filter(Boolean) || []
    };
  } catch {
    return { abstract: "", source: "", related_topics: [] };
  }
}

async function performWikiSearch(query: string) {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*`;
  try {
    const searchRes = await fetch(searchUrl);
    const searchData = await searchRes.json();
    const results = searchData.query?.search || [];
    
    if (results.length === 0) return { results: [] };

    const summaries = await Promise.all(results.slice(0, 2).map(async (r: any) => {
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title)}`;
      const summaryRes = await fetch(summaryUrl);
      const summaryData = await summaryRes.json();
      return {
        title: r.title,
        snippet: r.snippet.replace(/<[^>]*>?/gm, ''),
        extract: summaryData.extract || ""
      };
    }));

    return { results: summaries };
  } catch {
    return { results: [] };
  }
}

export const timeTool = tool({
  name: 'get_current_time',
  description: 'Get the current date and time',
  inputSchema: z.object({
    timezone: z.string().optional().describe('Timezone (e.g., "UTC", "America/New_York")'),
  }) as any,
  execute: async ({ timezone }: { timezone?: string }) => {
    console.log(`[EXEC] get_current_time: ${timezone}`);
    return {
      time: new Date().toLocaleString('en-US', { timeZone: timezone || 'UTC' } as any),
      timezone: timezone || 'UTC',
    };
  },
});

export const calculatorTool = tool({
  name: 'calculate',
  description: 'Perform mathematical calculations',
  inputSchema: z.object({
    expression: z.string().describe('Math expression (e.g., "2 + 2", "sqrt(16)")'),
  }) as any,
  execute: async ({ expression }: { expression: string }) => {
    console.log(`[EXEC] calculate: ${expression}`);
    const sanitized = expression.replace(/[^0-9+\-*/().\s]/g, '');
    try {
      const result = Function(`"use strict"; return (${sanitized})`)();
      return { expression, result };
    } catch (e) {
      return { error: 'Invalid expression' };
    }
  },
});

export const listDirectoryTool = tool({
  name: 'list_directory',
  description: 'List files and directories in a given path',
  inputSchema: z.object({
    path: z.string().describe('The directory path to list'),
  }) as any,
  execute: async ({ path: dirPath }: { path: string }) => {
    console.log(`[EXEC] list_directory: ${dirPath}`);
    try {
      const files = await fs.readdir(dirPath, { withFileTypes: true });
      return files.map(f => ({
        name: f.name,
        isDirectory: f.isDirectory(),
        isFile: f.isFile(),
      }));
    } catch (error: any) {
      return { error: error.message };
    }
  },
});

export const readFileTool = tool({
  name: 'read_file',
  description: 'Read the content of a file',
  inputSchema: z.object({
    path: z.string().describe('The path to the file to read'),
  }) as any,
  execute: async ({ path: filePath }: { path: string }) => {
    console.log(`[EXEC] read_file: ${filePath}`);
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      return { content };
    } catch (error: any) {
      return { error: error.message };
    }
  },
});

export const writeFileTool = tool({
  name: 'write_file',
  description: 'Write content to a file',
  inputSchema: z.object({
    path: z.string().describe('The path to the file to write'),
    content: z.string().describe('The content to write to the file'),
  }) as any,
  execute: async ({ path: filePath, content }: { path: string, content: string }) => {
    console.log(`[EXEC] write_file: ${filePath}`);
    try {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, content, 'utf-8');
      return { success: true };
    } catch (error: any) {
      return { error: error.message };
    }
  },
});

export const shellTool = tool({
  name: 'sh',
  description: 'Execute a shell command and return its output',
  inputSchema: z.object({
    command: z.string().describe('The shell command to execute'),
  }) as any,
  execute: async ({ command }: { command: string }) => {
    console.log(`[EXEC] sh: ${command}`);
    try {
      const { stdout, stderr } = await execAsync(command);
      return {
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      };
    } catch (error: any) {
      return {
        error: error.message,
        stdout: error.stdout?.trim(),
        stderr: error.stderr?.trim(),
      };
    }
  },
});

export const webSearchTool = tool({
  name: 'web_search',
  description: 'Search the web for information using DuckDuckGo and Wikipedia',
  inputSchema: z.object({
    query: z.string().describe('The search query'),
  }) as any,
  execute: async ({ query }: { query: string }) => {
    console.log(`[EXEC] web_search: ${query}`);
    try {
      const [ddg, wiki] = await Promise.all([
        performDDGSearch(query),
        performWikiSearch(query)
      ]);

      const results = {
        duckduckgo: ddg,
        wikipedia: wiki
      };

      console.log(`[DEBUG] web_search result keys: ${Object.keys(results)}`);
      return results;
    } catch (error: any) {
      console.error(`[ERROR] web_search failed: ${error.message}`);
      return { error: error.message };
    }
  },
});

export const defaultTools = [
  timeTool,
  calculatorTool,
  listDirectoryTool,
  readFileTool,
  writeFileTool,
  shellTool,
  webSearchTool
];

/**
 * Generate a SKILLS.md representation of the current tools.
 */
export function exportToolsToMarkdown(tools: Tool[]): string {
  let md = "# Agent Skills\n\nThis file describes the base tools available to the OpenRouter Agent.\n\n";
  
  for (const t of tools) {
    const f = (t as any).function;
    md += `## ${f.name}\n`;
    md += `${f.description}\n\n`;
    md += "### Parameters\n";
    md += "```json\n";
    md += JSON.stringify(f.parameters || {}, null, 2);
    md += "\n```\n\n";
  }
  
  return md;
}
