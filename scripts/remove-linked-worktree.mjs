// Run from the primary checkout. Never let Git traverse a shared dependency junction.
import { execFileSync } from 'node:child_process'
import { lstatSync, realpathSync, unlinkSync, statSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' })
if (process.argv.length !== 3) throw Error('Expected one linked worktree path')
const target = realpathSync(process.argv[2])
const trees = git('worktree','list','--porcelain','-z').split('\0\0')
const matches = row => row.startsWith('worktree ') &&
  path.resolve(row.split('\0')[0].slice(9)) === target
const entry = trees.slice(1).find(matches)
if (path.resolve(trees[0].split('\0')[0].slice(9)) !== root || !entry || target === root ||
    entry.includes('\0locked') || trees.some(row => row.startsWith('worktree ') &&
      path.resolve(row.split('\0')[0].slice(9)).startsWith(target + path.sep))) {
  throw Error('Expected an unlocked, non-nested linked checkout of this repository')
}
if (git('-C',target,'status','--porcelain','-uall')) throw Error('Worktree has local changes')
git('merge-base','--is-ancestor',git('-C',target,'rev-parse','HEAD').trim(),'origin/main')
const modules = path.join(root,'node_modules')
const link = path.join(target,'node_modules')
const stat = lstatSync(link,{throwIfNoEntry:false})
if (stat) {
  if (!stat.isSymbolicLink() || realpathSync(link) !== realpathSync(modules)) {
    throw Error('Expected a junction to the primary node_modules')
  }
  const packages = JSON.parse(readFileSync(path.join(root,'package-lock.json'),'utf8')).packages
  function snapshot() {
    return Object.entries(packages).filter(([key,p]) => key && !p.optional && !p.link).map(([key,p]) => {
      const manifest = path.join(root,key,'package.json')
      const data = readFileSync(manifest,'utf8')
      if (JSON.parse(data).version !== p.version) throw Error('Version mismatch: ' + key)
      return data
    })
  }
  const before = snapshot()
  const identity = statSync(modules,{bigint:true}).ino
  unlinkSync(link)
  if (lstatSync(link,{throwIfNoEntry:false})) throw Error('Dependency link still present')
  try {
    git('worktree','remove','--',target)
  } finally {
    if (identity !== statSync(modules,{bigint:true}).ino || JSON.stringify(before) !== JSON.stringify(snapshot())) {
      throw Error('Shared dependencies changed')
    }
  }
} else {
  git('worktree','remove','--',target)
}
