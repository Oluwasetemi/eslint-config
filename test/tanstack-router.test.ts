import setemiojo, { CONFIG_PRESET_FULL_OFF } from '@setemiojo/eslint-config'
import { ESLint } from 'eslint'
import { expect, it } from 'vitest'

it.each([
  ['/posts/$postId', []],
  [
    '/posts/$post-id',
    ['@tanstack/router/route-param-names'],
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
