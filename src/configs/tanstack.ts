import type { OptionsFiles, OptionsOverrides, OptionsTypeScriptParserOptions, OptionsTypeScriptWithTypes, TypedFlatConfigItem } from '../types'

import { GLOB_SRC, GLOB_TS, GLOB_TSX } from '../globs'
import { ensurePackages, interopDefault } from '../utils'

export async function tanstackRouter(
  options: OptionsTypeScriptParserOptions & OptionsTypeScriptWithTypes & OptionsOverrides & OptionsFiles = {},
): Promise<TypedFlatConfigItem[]> {
  const {
    files = [GLOB_SRC],
    filesTypeAware = [GLOB_TS, GLOB_TSX],
    ignoresTypeAware = [],
    overrides = {},
    tsconfigPath,
  } = options

  await ensurePackages([
    '@tanstack/eslint-plugin-router',
  ])

  const isTypeAware = !!tsconfigPath

  const typeAwareRules: TypedFlatConfigItem['rules'] = {
    // Handle conflicts with @typescript-eslint/only-throw-error
    // Allow throwing Redirect from @tanstack/router-core
    'ts/only-throw-error': [
      'error',
      {
        allow: [
          {
            from: 'package',
            name: 'Redirect',
            package: '@tanstack/router-core',
          },
        ],
      },
    ],
  }

  const pluginRouter = await interopDefault(import('@tanstack/eslint-plugin-router'))

  return [
    // Keep the existing composer target on the preset that registers the plugin.
    ...pluginRouter.configs['flat/recommended'].map((config, index) => ({
      ...config,
      files,
      name: index === 0
        ? 'setemiojo/tanstack-router/setup'
        : `setemiojo/tanstack-router/recommended/${index + 1}`,
    })),
    {
      files,
      name: 'setemiojo/tanstack-router/rules',
      rules: overrides,
    },
    ...isTypeAware
      ? [
          {
            files: filesTypeAware,
            ignores: ignoresTypeAware,
            name: 'setemiojo/tanstack-router/type-aware-rules',
            rules: {
              ...typeAwareRules,
            },
          },
        ]
      : [],
  ]
}
