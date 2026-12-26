import fs from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

import { fileURLToPath } from 'node:url'
import { x } from 'tinyexec'

import { afterAll, beforeEach, expect, it } from 'vitest'
import { versionsMap } from '../src/cli/constants-generated'
import { getEslintConfigContent, shouldSkipPrompts } from '../src/cli/utils'

const CLI_PATH = fileURLToPath(new URL('../bin/index.mjs', import.meta.url))
const genPath = fileURLToPath(new URL(`../.temp/${randomStr()}`, import.meta.url))

function randomStr() {
  return Math.random().toString(36).slice(2)
}

async function run(params: string[] = []) {
  return x('node', [CLI_PATH, ...params], {
    throwOnError: true,
    nodeOptions: {
      cwd: genPath,
      env: {
        ...process.env,
        NO_COLOR: '1',
        SKIP_PROMPT: params.includes('--yes')
          ? ''
          : '1',
      },
    },
  })
};

async function createMockDir() {
  await fs.rm(genPath, { recursive: true, force: true })
  await fs.mkdir(genPath, { recursive: true })

  await Promise.all([
    fs.writeFile(join(genPath, 'package.json'), JSON.stringify({}, null, 2)),
    fs.writeFile(join(genPath, '.eslintrc.yml'), ''),
    fs.writeFile(join(genPath, '.eslintignore'), 'some-path\nsome-file'),
    fs.writeFile(join(genPath, '.prettierc'), ''),
    fs.writeFile(join(genPath, '.prettierignore'), 'some-path\nsome-file'),
  ])
};

beforeEach(async () => await createMockDir())
afterAll(async () => await fs.rm(genPath, { recursive: true, force: true }))

it.each(['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'])('leaves the project untouched when eslint.config.%s exists', async (ext) => {
  const config = join(genPath, `eslint.config.${ext}`)
  const original = 'export default [{ rules: { "no-alert": "error" } }]\n'
  await fs.writeFile(config, original)
  const files = await fs.readdir(genPath)

  await expect(run(['--yes'])).rejects.toThrow()

  expect(await fs.readFile(config, 'utf8')).toBe(original)
  expect(await fs.readFile(join(genPath, 'package.json'), 'utf8')).toBe('{}')
  expect(await fs.readdir(genPath)).toEqual(files)
})

it.each(['0', 'false', '', undefined])('does not auto-accept upgrades for SKIP_PROMPT=%s without --yes', (value) => {
  expect(shouldSkipPrompts(false, value)).toBe(false)
  expect(shouldSkipPrompts(true, value)).toBe(true)
})

it.each(['1', 'true'])('accepts upgrades for SKIP_PROMPT=%s', (value) => {
  expect(shouldSkipPrompts(false, value)).toBe(true)
})

it.each([
  ['dependencies', '^9.39.0'],
  ['devDependencies', '^9.39.0'],
  ['devDependencies', '10.3.0'],
])('upgrades incompatible ESLint in %s from %s in place with --yes', async (section, eslint) => {
  const manifest = join(genPath, 'package.json')
  await fs.writeFile(manifest, JSON.stringify({
    [section]: { eslint },
  }))

  const { stdout } = await run(['--yes'])
  const pkg = JSON.parse(await fs.readFile(manifest, 'utf8'))
  expect(stdout).toContain(eslint)
  expect(pkg[section].eslint).toBe(versionsMap.eslint)
  if (section === 'dependencies')
    expect(pkg.devDependencies.eslint).toBeUndefined()
})

it.each`
  prod              | dev           | expectedProd          | expectedDev
  ${'^9.0.0'}       | ${'10.3.0'}   | ${versionsMap.eslint} | ${versionsMap.eslint}
  ${'10.4.0'}       | ${'^9.0.0'}   | ${'10.4.0'}           | ${versionsMap.eslint}
  ${'^9.0.0'}       | ${'^10.17.0'} | ${versionsMap.eslint} | ${'^10.17.0'}
  ${'catalog:peer'} | ${'^9.0.0'}   | ${'catalog:peer'}     | ${versionsMap.eslint}
  ${'10.4.0'}       | ${'^10.17.0'} | ${'10.4.0'}           | ${'^10.17.0'}
`('checks both ESLint entries ($prod and $dev) with SKIP_PROMPT=1', async ({ prod, dev, expectedProd, expectedDev }) => {
  const manifest = join(genPath, 'package.json')
  await fs.writeFile(manifest, JSON.stringify({
    dependencies: { eslint: prod },
    devDependencies: { eslint: dev },
  }))
  await run()
  const pkg = JSON.parse(await fs.readFile(manifest, 'utf8'))
  expect(pkg.dependencies.eslint).toBe(expectedProd)
  expect(pkg.devDependencies.eslint).toBe(expectedDev)
})

it.each(['10.4.0', '^10.17.0', 'catalog:peer'])('preserves the ESLint specifier %s', async (eslint) => {
  const manifest = join(genPath, 'package.json')
  await fs.writeFile(manifest, JSON.stringify({
    devDependencies: { eslint },
  }))
  await run(['--yes'])
  const pkg = JSON.parse(await fs.readFile(manifest, 'utf8'))
  expect(pkg.devDependencies.eslint).toBe(eslint)
})

it('package.json updated', async () => {
  const { stdout } = await run()

  const pkgContent: Record<string, any> = JSON.parse(await fs.readFile(join(genPath, 'package.json'), 'utf-8'))

  expect(JSON.stringify(pkgContent.devDependencies)).toContain('@setemiojo/eslint-config')
  expect(pkgContent.devDependencies.eslint).toBe(versionsMap.eslint)
  expect(pkgContent.devDependencies).not.toHaveProperty('@eslint-react/eslint-plugin')
  expect(stdout).toContain('Changes wrote to package.json')
})

it('esm eslint.config.js', async () => {
  const pkgContent = await fs.readFile('package.json', 'utf-8')
  await fs.writeFile(join(genPath, 'package.json'), JSON.stringify({
    ...JSON.parse(pkgContent),
    type: 'module',
  }, null, 2))

  const { stdout } = await run()

  const eslintConfigContent = await fs.readFile(join(genPath, 'eslint.config.js'), 'utf-8')
  expect(eslintConfigContent.includes('export default')).toBeTruthy()
  expect(stdout).toContain('Created eslint.config.js')
})

it('tanstack template uses the public option name', async () => {
  await run(['--yes', '--template', 'tanstack'])

  const eslintConfigContent = await fs.readFile(join(genPath, 'eslint.config.mjs'), 'utf-8')
  const pkgContent = JSON.parse(await fs.readFile(join(genPath, 'package.json'), 'utf-8'))

  expect(eslintConfigContent).toContain('tanstackRouter: true')
  expect(pkgContent.devDependencies).toHaveProperty('@tanstack/eslint-plugin-router')
})

it.each([
  ['react', 'dependencies'],
  ['react-dom', 'devDependencies'],
  ['@tanstack/react-router', 'dependencies'],
  ['@tanstack/react-start', 'dependencies'],
])('installs both React plugins when %s is declared before install', async (name, section) => {
  const manifest = join(genPath, 'package.json')
  await fs.writeFile(manifest, JSON.stringify({
    [section]: { [name]: '*' },
  }))
  const args = name.startsWith('@tanstack/')
    ? ['--template', 'tanstack']
    : []
  await run(['--yes', ...args])

  const pkg = JSON.parse(await fs.readFile(manifest, 'utf8'))
  expect(pkg.devDependencies).toMatchObject({
    '@eslint-react/eslint-plugin': versionsMap['@eslint-react/eslint-plugin'],
    'eslint-plugin-react-refresh': versionsMap['eslint-plugin-react-refresh'],
  })
  if (args.length)
    expect(pkg.devDependencies['@tanstack/eslint-plugin-router']).toBe(versionsMap['@tanstack/eslint-plugin-router'])
})

it('ignores files added in eslint.config.js', async () => {
  const { stdout } = await run()

  const eslintConfigContent = (await fs.readFile(join(genPath, 'eslint.config.mjs'), 'utf-8')).replace(/\\/g, '/')

  expect(stdout).toContain('Created eslint.config.mjs')
  expect(eslintConfigContent)
    .toMatchInlineSnapshot(`
      "import setemiojo from '@setemiojo/eslint-config'

      export default setemiojo({
        ignores: ["some-path","**/some-path/**","some-file","**/some-file/**"],
      })
      "
    `)
})

it('generates setemiojo() without an empty options object', () => {
  expect(getEslintConfigContent('')).toContain('export default setemiojo()\n')
  expect(getEslintConfigContent('  react: true,')).toContain('setemiojo({\n  react: true,\n})')
  expect(getEslintConfigContent('', ['  rules: {},'])).toContain('setemiojo({\n\n}, {\n  rules: {},\n})')
})

it('suggest remove unnecessary files', async () => {
  const { stdout } = await run()

  expect(stdout).toContain('You can now remove those files manually')
  expect(stdout).toContain('.eslintignore, .eslintrc.yml, .prettierc, .prettierignore')
})
