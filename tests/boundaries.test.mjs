import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { posix } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'

const root = new URL('../src/', import.meta.url)
const files = readdirSync(root, { recursive: true })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.(ts|vue|css)$/.test(file))
const read = (file) => readFileSync(new URL(file, root), 'utf8')
const layers = ['styles', 'shared', 'services', 'stores', 'features', 'app', 'App.vue', 'main.ts']

function layer(file) {
  return layers.indexOf(file.split('/')[0])
}

test('前端依赖只能指向同层或下层，Wails 统一由桌面服务访问', () => {
  for (const file of files) {
    const source = read(file)
    const component = file.endsWith('.vue') ? parse(source, { filename: file }).descriptor : null
    const script = component ? [component.script?.content, component.scriptSetup?.content].join('\n') : source
    const styles = component?.styles ?? (file.endsWith('.css') ? [{ content: source }] : [])
    const imports = file.endsWith('.css') ? [] : ts.preProcessFile(script).importedFiles.map((item) => item.fileName)
    for (const style of styles) {
      if (style.src) imports.push(style.src)
      for (const match of style.content.matchAll(/@import\s+(?:url\()?['"]([^'"]+)/g)) imports.push(match[1])
    }
    if (file !== 'services/desktop.ts') {
      assert.doesNotMatch(source, /\bwindow\s*\??\.\s*wails\b|\/wails\/runtime|main\.(Store|Desktop)\./, file)
    }
    assert.ok(layer(file) >= 0, file)
    if (file.startsWith('styles/')) assert.ok(file.endsWith('.css'), file)
    for (const specifier of imports) {
      if (!specifier.startsWith('.') && !specifier.startsWith('/')) continue
      const target = specifier.startsWith('/src/')
        ? posix.normalize(specifier.slice(5))
        : posix.join(posix.dirname(file), specifier)
      assert.ok(layer(target) >= 0 && layer(target) <= layer(file), file + ' → ' + target)
    }
  }
})

test('入口仅负责挂载和组合，业务逻辑放入功能模块', () => {
  const app = read('App.vue')
  const { script, scriptSetup } = parse(app).descriptor
  assert.ok(!script && scriptSetup)
  for (const [file, code] of [
    ['App.vue', scriptSetup.content],
    ['main.ts', read('main.ts')],
  ]) {
    const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    for (const statement of ast.statements) {
      if (ts.isImportDeclaration(statement)) continue
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          assert.ok(
            ts.isObjectBindingPattern(declaration.name) &&
              declaration.initializer &&
              ts.isIdentifier(declaration.initializer),
            file,
          )
        }
        continue
      }
      assert.ok(
        ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression),
        statement.getText(ast),
      )
      const call = statement.expression
      if (file === 'App.vue') {
        assert.ok(
          ts.isIdentifier(call.expression) && call.expression.text === 'useDesktop' && !call.arguments.length,
          file,
        )
      } else {
        const mount = call.expression
        assert.ok(ts.isPropertyAccessExpression(mount) && mount.name.text === 'mount', file)
        const create = mount.expression
        assert.ok(
          ts.isCallExpression(create) && ts.isIdentifier(create.expression) && create.expression.text === 'createApp',
          file,
        )
        assert.ok(
          create.arguments.length === 1 && ts.isIdentifier(create.arguments[0]) && create.arguments[0].text === 'App',
          file,
        )
        assert.ok(call.arguments.length === 1 && ts.isStringLiteral(call.arguments[0]), file)
      }
    }
  }
})
