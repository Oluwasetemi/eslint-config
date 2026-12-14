import { execSync } from 'node:child_process'

export function shouldSkipPrompts(yes?: boolean, skipPrompt?: string): boolean {
  return yes === true || skipPrompt === '1' || skipPrompt === 'true'
}

export function isGitClean(): boolean {
  try {
    execSync('git diff-index --quiet HEAD --')
    return true
  }
  catch {
    return false
  }
}

export function getEslintConfigContent(
  mainConfig: string,
  additionalConfigs: string[] = [],
): string {
  const options = mainConfig || additionalConfigs.length
    ? `{\n${mainConfig}\n}`
    : ''

  const configs = additionalConfigs
    .map(config => `, {\n${config}\n}`)
    .join('')

  return `
import setemiojo from '@setemiojo/eslint-config'

export default setemiojo(${options}${configs})
`.trimStart()
}
