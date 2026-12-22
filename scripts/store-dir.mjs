// The folder Claude Code keeps the plugins' $.store files in. CLAUDE_CONFIG_DIR moves the whole config folder.
import os from 'node:os';
import path from 'node:path';

export function storeDir(env = process.env) {
  return env.TASKPASS_STORE_DIR || path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'plugins', 'store');
}
