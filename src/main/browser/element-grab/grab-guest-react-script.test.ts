import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import { GRAB_GUEST_FOUNDATION_SCRIPT } from './grab-guest-foundation-script'
import { GRAB_GUEST_REACT_SCRIPT } from './grab-guest-react-script'

type Metadata = { sourceFile: string | null }

const getReactMetadata: (el: unknown) => Metadata = runInNewContext(
  `${GRAB_GUEST_FOUNDATION_SCRIPT}${GRAB_GUEST_REACT_SCRIPT}\n;return getReactMetadata;\n})()`
)

it('reads the source line of a React 19 element from its creation stack, past React frames', () => {
  const sourceOf = (stack: string): string | null =>
    getReactMetadata({ __reactFiber$x: { type: 'div', _debugStack: { stack }, return: null } })
      .sourceFile
  expect(
    sourceOf(
      'Error: react-stack-top-frame\n' +
        '    at exports.jsxDEV (webpack-internal:///(app-pages-browser)/./node_modules/next/dist/compiled/react/cjs/react-jsx-dev-runtime.development.js:346:13)\n' +
        '    at Home (webpack-internal:///(app-pages-browser)/./app/page.tsx:12:94)'
    )
  ).toBe('app/page.tsx:12')
  expect(
    sourceOf(
      'Error: react-stack-top-frame\n' +
        '    at jsxDEV (http://localhost:5173/node_modules/.vite/deps/react_jsx-dev-runtime.js?v=1:2:3)\n' +
        '    at http://localhost:5173/src/List.tsx?t=99:8:11'
    )
  ).toBe('src/List.tsx:8')
})
