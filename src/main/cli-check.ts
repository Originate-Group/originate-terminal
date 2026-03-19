import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

export interface CliCheckResult {
  available: boolean
  path?: string
  error?: 'not_found' | 'unknown'
  message?: string
}

export async function checkClaudeCli(): Promise<CliCheckResult> {
  try {
    // Find claude on PATH (async, does not block main process)
    const { stdout: claudePath } = await execFileAsync('which', ['claude'], {
      timeout: 5000
    })

    // Verify it's actually runnable
    await execFileAsync(claudePath.trim(), ['--version'], {
      timeout: 10000
    })

    return {
      available: true,
      path: claudePath.trim()
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)

    if (message.includes('not found') || message.includes('ENOENT') || message.includes('exit code 1')) {
      return {
        available: false,
        error: 'not_found',
        message: 'Claude Code CLI is not installed or not on your PATH.'
      }
    }

    return {
      available: false,
      error: 'unknown',
      message: `Could not verify Claude Code CLI: ${message}`
    }
  }
}
