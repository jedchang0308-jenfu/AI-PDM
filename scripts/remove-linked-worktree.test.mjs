import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

test('refuses dirty checkout and detaches shared dependencies before Git cleanup', () => {
  const temp = realpathSync(mkdtempSync(path.join(tmpdir(), 'pdm-link-test-')))
  const root = path.join(temp, 'primary')
  const target = path.join(temp, 'linked checkout')
  const modules = path.join(root, 'node_modules')
  const link = path.join(target, 'node_modules')
  const manifest = path.join(modules, 'example', 'package.json')
  const script = path.join(root, 'scripts', 'remove-linked-worktree.mjs')
  const options = { cwd: root, stdio: 'pipe' }
  const git = (...args) => execFileSync('git', args, options)
  const remove = () => execFileSync(process.execPath, [script, target], options)
  try {
    mkdirSync(path.dirname(script), {recursive:true})
    copyFileSync(new URL('./remove-linked-worktree.mjs', import.meta.url), script)
    mkdirSync(path.dirname(manifest), {recursive:true})
    writeFileSync(manifest, '{"version":"1.0.0"}')
    writeFileSync(path.join(root,'package-lock.json'), '{"packages":{"node_modules/example":{"version":"1.0.0"}}}')
    writeFileSync(path.join(root,'.gitignore'), 'node_modules\n')
    git('init')
    git('add','.')
    git('-c','user.name=Fixture','-c','user.email=test@example.invalid','commit','-m','fixture')
    git('update-ref','refs/remotes/origin/main','HEAD')
    git('worktree','add','--detach',target)
    symlinkSync(modules, link, 'junction')
    const dirty = path.join(target,'unsaved.txt')
    writeFileSync(dirty, 'keep')
    assert.throws(remove, /local changes/)
    assert.equal(realpathSync(link), modules)
    unlinkSync(dirty)
    remove()
    assert.equal(existsSync(target), false)
    assert.equal(readFileSync(manifest,'utf8'), '{"version":"1.0.0"}')
  } finally {
    if (existsSync(link)) unlinkSync(link)
    if (realpathSync(temp) === temp && path.dirname(temp) === realpathSync(tmpdir())) rmSync(temp,{recursive:true})
  }
})
