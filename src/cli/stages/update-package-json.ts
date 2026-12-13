import type { PromptResult } from '../types'
import fsp from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import * as p from '@clack/prompts'
import c from 'ansis'
import { isPackageExists } from 'local-pkg'
import semver from 'semver'
import { peerDependencies, version } from '../../../package.json'
import { ReactPackages } from '../../react-packages'
import { dependenciesMap } from '../constants'
import { versionsMap } from '../constants-generated'

type Dependencies = Record<string, string>

async function ensureEslint(dependencies: Dependencies | undefined, devDependencies: Dependencies, skipPrompt: boolean): Promise<void> {
  if (!dependencies?.eslint && !devDependencies.eslint) {
    devDependencies.eslint = versionsMap.eslint
    return
  }

  const required = peerDependencies.eslint
  const incompatible: Dependencies[] = []
  for (const deps of [dependencies, devDependencies]) {
    if (!deps?.eslint)
      continue
    const current = deps.eslint
    if (!semver.validRange(current)) {
      p.log.warn(`Cannot verify ESLint "${current}". Make sure it resolves to ${required}.`)
    }
    else if (!semver.intersects(current, required)) {
      p.log.warn(`ESLint ${current} is incompatible with @setemiojo/eslint-config v${version} (requires ${required}).`)
      incompatible.push(deps)
    }
  }
  if (!incompatible.length)
    return

  if (!skipPrompt) {
    const confirm = await p.confirm({
      initialValue: false,
      message: `Change ESLint to ${versionsMap.eslint}?`,
    })
    if (p.isCancel(confirm) || !confirm) {
      p.cancel('Migration cancelled. No files were changed.')
      process.exit(1)
    }
  }
  for (const deps of incompatible)
    deps.eslint = versionsMap.eslint
}

export async function updatePackageJson(result: PromptResult, skipPrompt: boolean): Promise<void> {
  const pathPackageJSON = path.join(process.cwd(), 'package.json')
  const pkgContent = await fsp.readFile(pathPackageJSON, 'utf-8')
  const pkg: { dependencies?: Dependencies, devDependencies?: Dependencies } = JSON.parse(pkgContent)
  const devDependencies = pkg.devDependencies ??= {}

  await ensureEslint(pkg.dependencies, devDependencies, skipPrompt)
  p.log.step(c.cyan`Bumping @setemiojo/eslint-config to v${version}`)
  devDependencies['@setemiojo/eslint-config'] = `^${version}`

  const features = new Set<keyof typeof dependenciesMap>([
    ...result.frameworks,
    ...result.extra,
  ])
  if (features.has('formatter') && features.has('astro'))
    features.add('formatterAstro')

  // Match the factory's auto-detection even before the first install.
  if (ReactPackages.some(name => pkg.dependencies?.[name] || devDependencies[name] || isPackageExists(name)))
    features.add('react')

  const addedPackages: string[] = []
  for (const feature of features) {
    for (const name of dependenciesMap[feature] ?? []) {
      if (pkg.dependencies?.[name] || devDependencies[name])
        continue
      devDependencies[name] = versionsMap[name]
      addedPackages.push(name)
    }
  }

  if (addedPackages.length)
    p.note(c.dim(addedPackages.join(', ')), 'Added packages')

  await fsp.writeFile(pathPackageJSON, JSON.stringify(pkg, null, 2))
  p.log.success(c.green`Changes wrote to package.json`)
}
