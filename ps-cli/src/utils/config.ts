import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export interface Config {
  apiUrl?: string;
  apiKey?: string;
  sessionToken?: string;
  workspaceId?: string;
  workspaceSlug?: string;
  defaultEnvironment?: string;
}

const CONFIG_DIR = join(homedir(), '.prophecystack');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');

export function getConfigDir(): string {
  if (!existsSync(CONFIG_DIR)) {
    mkdirSync(CONFIG_DIR, { recursive: true });
  }
  return CONFIG_DIR;
}

export function loadConfig(): Config {
  if (!existsSync(CONFIG_FILE)) {
    return {};
  }
  
  try {
    const content = readFileSync(CONFIG_FILE, 'utf-8');
    return JSON.parse(content);
  } catch (error) {
    console.error('Failed to load config:', error);
    return {};
  }
}

export function saveConfig(config: Config): void {
  getConfigDir();
  
  const existing = loadConfig();
  const updated = { ...existing, ...config };
  
  writeFileSync(CONFIG_FILE, JSON.stringify(updated, null, 2));
}

export function getApiUrl(): string {
  const config = loadConfig();
  return config.apiUrl || process.env.PROPHECYSTACK_API_URL || 'http://localhost:3000';
}

export function getAuthHeaders(): Record<string, string> {
  const config = loadConfig();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (config.apiKey) {
    headers['Authorization'] = `Bearer ${config.apiKey}`;
  } else if (config.sessionToken) {
    headers['Cookie'] = `next-auth.session-token=${config.sessionToken}`;
  }

  return headers;
}

export function isAuthenticated(): boolean {
  const config = loadConfig();
  return !!(config.apiKey || config.sessionToken);
}

