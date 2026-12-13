import { ESLint } from 'eslint'
import { expect, it } from 'vitest'
import { CONFIG_PRESET_FULL_OFF, setemiojo, tanstackRouter } from '../src'

const paramRule = '@tanstack/router/route-param-names'

it('names every TanStack block and registers the router plugin once', async () => {
  const configs = await tanstackRouter()
  const names = configs.map(config => config.name)
  expect(names.every(name => name?.startsWith('setemiojo/tanstack-router/'))).toBe(true)
  expect(new Set(names).size).toBe(names.length)
  expect(configs.filter(config => config.plugins?.['@tanstack/router'])).toHaveLength(1)
})

it('only enables the router preset on source files', async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: await setemiojo({
      ...CONFIG_PRESET_FULL_OFF,
      tanstackRouter: true,
      typescript: true,
      jsonc: true,
      yaml: true,
    }),
  })

  for (const file of ['route.js', 'route.ts', 'route.tsx']) {
    const config = await eslint.calculateConfigForFile(file)
    expect(config.rules[paramRule][0]).toBe(2)
  }
  for (const file of ['package.json', 'example.yaml']) {
    const config = await eslint.calculateConfigForFile(file)
    expect(config.rules[paramRule]).toBeUndefined()
    expect(config.plugins['@tanstack/router']).toBeUndefined()
  }
})

it('applies router overrides after the recommended rules', async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: await setemiojo({
      ...CONFIG_PRESET_FULL_OFF,
      tanstackRouter: {
        overrides: { [paramRule]: 'off' },
      },
    }),
  })
  const config = await eslint.calculateConfigForFile('route.js')
  expect(config.rules[paramRule][0]).toBe(0)
})

it.each([
  ['/posts/$postId', []],
  [
    '/posts/$post-id',
    [paramRule],
  ],
])('checks the parameter name in a TanStack route at %s', async (path, ruleIds) => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: await setemiojo({
      ...CONFIG_PRESET_FULL_OFF,
      tanstackRouter: true,
    }),
  })
  const [result] = await eslint.lintText(`
    import { createFileRoute } from '@tanstack/react-router'

    export const Route = createFileRoute(${JSON.stringify(path)})({})
  `, { filePath: 'route.js' })

  expect(result.messages.map(message => message.ruleId)).toEqual(ruleIds)
})
