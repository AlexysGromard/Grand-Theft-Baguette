// Hook Claude Code (PostToolUse) : formate avec Prettier le fichier que Claude vient de modifier.
// Lit le JSON du hook sur stdin ; ne bloque jamais (un échec de formatage n'empêche pas le travail).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  try {
    const { tool_input: input = {}, tool_response: res = {} } = JSON.parse(raw || '{}');
    const file = res.filePath || input.file_path;
    if (!file || !existsSync(file) || file.includes('node_modules')) return;
    execFileSync(
      'npx',
      ['--no', '--', 'prettier', '--write', '--ignore-unknown', '--log-level', 'warn', file],
      {
        stdio: 'ignore',
      },
    );
  } catch {
    // formatage best effort
  }
});
